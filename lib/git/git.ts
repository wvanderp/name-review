import fs from "node:fs/promises";
import path from "node:path";
import { run, type RunResult } from "../process";
import type { BranchInfo } from "../types";

export class GitError extends Error {}

/** Environment for read-only git invocations: no prompts, no pagers, stable output. */
function gitEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_PAGER: "cat",
    GIT_OPTIONAL_LOCKS: "0",
    LC_ALL: "C",
    ...extra,
  };
}

export async function git(
  cwd: string,
  args: string[],
  options: { env?: Record<string, string>; allowFailure?: boolean; signal?: AbortSignal } = {},
): Promise<RunResult> {
  const result = await run("git", ["-c", "core.quotepath=off", ...args], {
    cwd,
    env: gitEnv(options.env),
    signal: options.signal,
  });
  if (result.code !== 0 && !options.allowFailure) {
    const message = result.stderr.trim() || `git ${args[0]} failed with exit code ${result.code}`;
    throw new GitError(message);
  }
  return result;
}

/** Returns the repository root (work tree top level) containing the given directory, or null. */
export async function findRepositoryRoot(directory: string): Promise<string | null> {
  const result = await git(directory, ["rev-parse", "--show-toplevel"], { allowFailure: true });
  if (result.code !== 0) return null;
  const top = result.stdout.trim();
  return top ? path.resolve(top) : null;
}

/** Local branches and locally available remote-tracking branches. */
export async function listBranches(repo: string): Promise<BranchInfo[]> {
  const result = await git(repo, [
    "for-each-ref",
    "--format=%(refname)%00%(refname:short)%00%(objectname)",
    "refs/heads",
    "refs/remotes",
  ]);
  const branches: BranchInfo[] = [];
  for (const line of result.stdout.split("\n")) {
    if (!line.trim()) continue;
    const [refname, short, commit] = line.split("\0");
    if (refname.startsWith("refs/remotes/") && refname.endsWith("/HEAD")) continue;
    branches.push({ name: short, kind: refname.startsWith("refs/heads/") ? "local" : "remote", commit });
  }
  return branches;
}

export async function currentBranch(repo: string): Promise<string | null> {
  const result = await git(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"], { allowFailure: true });
  return result.code === 0 ? result.stdout.trim() || null : null;
}

/** Resolves a branch to a full ref name so that tags or paths with the same name cannot interfere. */
export function fullRef(branch: BranchInfo): string {
  return branch.kind === "local" ? `refs/heads/${branch.name}` : `refs/remotes/${branch.name}`;
}

export async function resolveCommit(repo: string, ref: string): Promise<string> {
  const result = await git(repo, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { allowFailure: true });
  const commit = result.stdout.trim();
  if (result.code !== 0 || !commit) throw new GitError(`Could not resolve '${ref}' to a commit.`);
  return commit;
}

export async function mergeBase(repo: string, a: string, b: string): Promise<string> {
  const result = await git(repo, ["merge-base", a, b], { allowFailure: true });
  const commit = result.stdout.trim();
  if (result.code !== 0 || !commit) {
    throw new GitError("The selected branches have no common history (no merge base was found).");
  }
  return commit;
}

export interface FileChange {
  status: string;
  path: string;
  oldPath?: string;
  similarity?: number;
}

/** Files changed between two commits, with rename detection enabled. */
export async function changedFiles(repo: string, from: string, to: string): Promise<FileChange[]> {
  const result = await git(repo, ["diff", "--name-status", "-z", "-M", "--no-color", "--no-ext-diff", from, to]);
  return parseNameStatus(result.stdout);
}

export function parseNameStatus(output: string): FileChange[] {
  const parts = output.split("\0");
  const changes: FileChange[] = [];
  for (let i = 0; i < parts.length; ) {
    const status = parts[i++];
    if (!status) continue;
    const letter = status[0];
    if (letter === "R" || letter === "C") {
      const oldPath = parts[i++];
      const newPath = parts[i++];
      const similarity = Number.parseInt(status.slice(1), 10);
      changes.push({ status: letter, path: newPath, oldPath, similarity: Number.isNaN(similarity) ? undefined : similarity });
    } else {
      changes.push({ status: letter, path: parts[i++] });
    }
  }
  return changes;
}

/**
 * Writes the full tree of a commit into `destination` without touching the user's
 * working tree, index or refs: a throw-away index file is used with checkout-index.
 */
export async function materializeCommit(repo: string, commit: string, destination: string, scratchDir: string) {
  await fs.mkdir(destination, { recursive: true });
  const indexFile = path.join(scratchDir, `index-${commit.slice(0, 12)}-${Math.random().toString(36).slice(2)}`);
  const env = { GIT_INDEX_FILE: indexFile };
  try {
    await git(repo, ["read-tree", commit], { env });
    const prefix = destination.replace(/\\/g, "/").replace(/\/?$/, "/");
    await git(repo, ["checkout-index", "--all", "--force", `--prefix=${prefix}`], { env });
  } finally {
    await fs.rm(indexFile, { force: true });
  }
}

/** Unified diff of one file (following a rename when oldPath is given). */
export async function fileDiff(repo: string, from: string, to: string, filePath: string, oldPath?: string) {
  const paths = oldPath && oldPath !== filePath ? [oldPath, filePath] : [filePath];
  const result = await git(repo, ["diff", "-M", "--no-color", "--no-ext-diff", "-U3", from, to, "--", ...paths], {
    allowFailure: true,
  });
  return result.code === 0 ? result.stdout : "";
}
