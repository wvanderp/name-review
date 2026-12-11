import fs from "node:fs/promises";
import path from "node:path";
import { currentBranch, findRepositoryRoot, listBranches } from "./git/git";
import type { BranchInfo, ProjectInfo } from "./types";

export const PROJECT_EXTENSIONS = [".sln", ".slnx", ".csproj"];

export class ProjectError extends Error {}

/** Validates a selected solution/project file and gathers its repository and branches. */
export async function inspectProject(inputPath: string): Promise<ProjectInfo> {
  const trimmed = inputPath.trim().replace(/^"(.*)"$/, "$1");
  if (!trimmed) throw new ProjectError("Select a .sln, .slnx or .csproj file.");
  if (!path.isAbsolute(trimmed)) throw new ProjectError("Enter an absolute path to a .sln, .slnx or .csproj file.");

  const extension = path.extname(trimmed).toLowerCase();
  if (!PROJECT_EXTENSIONS.includes(extension)) {
    throw new ProjectError(`'${path.basename(trimmed)}' is not a .sln, .slnx or .csproj file.`);
  }

  let stat;
  try {
    stat = await fs.stat(trimmed);
  } catch {
    throw new ProjectError(`The file '${trimmed}' does not exist.`);
  }
  if (!stat.isFile()) throw new ProjectError(`'${trimmed}' is not a file.`);

  const projectPath = await fs.realpath(trimmed);
  const repositoryRoot = await findRepositoryRoot(path.dirname(projectPath));
  if (!repositoryRoot) {
    throw new ProjectError(`'${path.basename(projectPath)}' is not inside a Git repository.`);
  }
  const realRoot = await fs.realpath(repositoryRoot);
  const relativeProjectPath = path.relative(realRoot, projectPath).split(path.sep).join("/");
  if (relativeProjectPath.startsWith("..")) {
    throw new ProjectError("The selected file is outside of its Git repository work tree.");
  }

  const branches = await listBranches(realRoot);
  if (branches.length === 0) {
    throw new ProjectError("The repository has no branches yet. Commit something first.");
  }
  const current = await currentBranch(realRoot);
  const { defaultBase, defaultTarget } = chooseDefaults(branches, current);

  return {
    projectPath,
    relativeProjectPath,
    repositoryRoot: realRoot,
    branches,
    currentBranch: current,
    defaultBase,
    defaultTarget,
  };
}

export function chooseDefaults(branches: BranchInfo[], current: string | null) {
  const names = new Set(branches.map((b) => b.name));
  const defaultBase =
    ["main", "master", "origin/main", "origin/master"].find((n) => names.has(n)) ?? branches[0]?.name ?? null;
  let defaultTarget: string | null = current && current !== defaultBase && names.has(current) ? current : null;
  if (!defaultTarget) defaultTarget = branches.find((b) => b.kind === "local" && b.name !== defaultBase)?.name ?? null;
  return { defaultBase, defaultTarget };
}
