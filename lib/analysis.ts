import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runAnalyzer } from "./analyzer/run";
import { sliceDiff } from "./git/diff";
import { changedFiles, fileDiff, fullRef, listBranches, materializeCommit, mergeBase, resolveCommit } from "./git/git";
import { inspectProject } from "./project";
import type { AnalysisResult } from "./types";

export interface AnalysisRequest {
  projectPath: string;
  baseBranch: string;
  targetBranch: string;
  /** Run "dotnet restore" on the snapshots (default true). */
  restore?: boolean;
}

export const TEMP_PREFIX = "naming-review-";

/**
 * Full pipeline: resolve revisions, materialise snapshots in a temporary directory,
 * run the Roslyn analyzer and attach per-symbol git diffs. Temporary files are always removed.
 */
export async function analyze(
  request: AnalysisRequest,
  onStatus: (message: string) => void = () => {},
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  onStatus("Reading Git revisions");
  const project = await inspectProject(request.projectPath);
  const repo = project.repositoryRoot;

  const branches = await listBranches(repo);
  const base = branches.find((b) => b.name === request.baseBranch);
  const target = branches.find((b) => b.name === request.targetBranch);
  if (!base) throw new Error(`Branch '${request.baseBranch}' was not found.`);
  if (!target) throw new Error(`Branch '${request.targetBranch}' was not found.`);

  const baseCommit = await resolveCommit(repo, fullRef(base));
  const targetCommit = await resolveCommit(repo, fullRef(target));
  const mergeBaseCommit = await mergeBase(repo, baseCommit, targetCommit);
  const changes = await changedFiles(repo, mergeBaseCommit, targetCommit);

  // realpath: on Windows the temp directory may be an 8.3 short path, while MSBuild reports long paths.
  const scratch = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX)));
  try {
    const baseDir = path.join(scratch, "original");
    const targetDir = path.join(scratch, "target");
    await materializeCommit(repo, mergeBaseCommit, baseDir, scratch);
    await materializeCommit(repo, targetCommit, targetDir, scratch);
    signal?.throwIfAborted();

    const output = await runAnalyzer(
      {
        baseDir,
        targetDir,
        projectPath: project.relativeProjectPath,
        changes,
        restore: request.restore ?? true,
      },
      scratch,
      onStatus,
      signal,
    );

    onStatus("Preparing review");
    const diffCache = new Map<string, Promise<string>>();
    const renamedFrom = new Map(changes.filter((c) => c.oldPath).map((c) => [c.path, c.oldPath!]));
    for (const symbol of output.symbols) {
      let diff = diffCache.get(symbol.filePath);
      if (!diff) {
        diff = fileDiff(repo, mergeBaseCommit, targetCommit, symbol.filePath, renamedFrom.get(symbol.filePath));
        diffCache.set(symbol.filePath, diff);
      }
      symbol.gitDiff = sliceDiff(await diff, symbol.startLine, symbol.endLine);
    }

    return {
      repositoryRoot: repo,
      projectPath: project.relativeProjectPath,
      baseBranch: base.name,
      targetBranch: target.name,
      baseCommit,
      mergeBaseCommit,
      targetCommit,
      symbols: output.symbols,
      warnings: output.warnings,
      stats: output.stats,
    };
  } finally {
    await fs.rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }).catch(() => {});
  }
}
