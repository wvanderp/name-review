import fs from "node:fs/promises";
import path from "node:path";
import { run } from "../process";
import type { FileChange } from "../git/git";
import type { AnalysisStats, ReviewSymbol } from "../types";
import { analyzerAssemblyPath, dotnetEnv, findDotnet } from "./locate";

export interface AnalyzerInput {
  baseDir: string;
  targetDir: string;
  projectPath: string;
  changes: FileChange[];
  restore: boolean;
}

export interface AnalyzerOutput {
  symbols: ReviewSymbol[];
  warnings: string[];
  stats: AnalysisStats;
}

export class AnalyzerError extends Error {
  constructor(
    message: string,
    public readonly warnings: string[] = [],
  ) {
    super(message);
  }
}

const PROGRESS_PREFIX = "@@progress ";

/** Runs the Roslyn analyzer. JSON is read from stdout; progress lines from stderr. */
export async function runAnalyzer(
  input: AnalyzerInput,
  scratchDir: string,
  onProgress: (message: string) => void,
  signal?: AbortSignal,
): Promise<AnalyzerOutput> {
  const dotnet = findDotnet();
  if (!dotnet) {
    throw new AnalyzerError("The .NET SDK could not be found. Install the .NET 10 SDK and make sure 'dotnet' is on the PATH.");
  }
  const assembly = analyzerAssemblyPath();
  try {
    await fs.access(assembly);
  } catch {
    throw new AnalyzerError(`The Roslyn analyzer has not been built (${assembly} is missing). Run 'pnpm build:analyzer'.`);
  }

  const inputFile = path.join(scratchDir, "analyzer-input.json");
  await fs.writeFile(inputFile, JSON.stringify(input), "utf8");

  const result = await run(dotnet, [assembly, "--input", inputFile], {
    cwd: scratchDir,
    env: dotnetEnv(dotnet),
    timeoutMs: 15 * 60 * 1000,
    signal,
    onStderrLine: (line) => {
      if (line.startsWith(PROGRESS_PREFIX)) onProgress(line.slice(PROGRESS_PREFIX.length).trim());
    },
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    const detail = result.stderr
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith(PROGRESS_PREFIX))
      .slice(-8)
      .join("\n");
    throw new AnalyzerError(`The analyzer failed (exit code ${result.code}) without producing a result.${detail ? `\n${detail}` : ""}`);
  }

  const output = parsed as Partial<AnalyzerOutput> & { error?: string };
  if (result.code !== 0 || output.error) {
    throw new AnalyzerError(output.error ?? `The analyzer failed with exit code ${result.code}.`, output.warnings ?? []);
  }
  return { symbols: output.symbols ?? [], warnings: output.warnings ?? [], stats: output.stats! };
}
