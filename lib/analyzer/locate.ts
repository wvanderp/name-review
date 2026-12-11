import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const exe = process.platform === "win32" ? "dotnet.exe" : "dotnet";

/** Finds the dotnet host: DOTNET_HOST_PATH, DOTNET_ROOT, PATH, then common install locations. */
export function findDotnet(): string | null {
  const candidates: string[] = [];
  if (process.env.DOTNET_HOST_PATH) candidates.push(process.env.DOTNET_HOST_PATH);
  if (process.env.DOTNET_ROOT) candidates.push(path.join(process.env.DOTNET_ROOT, exe));
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, exe));
  }
  candidates.push(path.join(os.homedir(), ".dotnet", exe));
  if (process.platform === "win32") {
    candidates.push(path.join(process.env.ProgramFiles ?? "C:\\Program Files", "dotnet", exe));
  } else {
    candidates.push("/usr/local/share/dotnet/dotnet", "/usr/share/dotnet/dotnet", "/usr/lib/dotnet/dotnet", "/opt/dotnet/dotnet");
  }
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return fs.realpathSync(candidate);
    } catch {
      // not here
    }
  }
  return null;
}

/** Path of the compiled analyzer assembly. */
export function analyzerAssemblyPath(): string {
  if (process.env.NAMING_REVIEW_ANALYZER) return path.resolve(process.env.NAMING_REVIEW_ANALYZER);
  return path.join(process.cwd(), ".analyzer-bin", "NamingReview.Analyzer.dll");
}

/** Environment for dotnet child processes so that MSBuild resolves the same SDK. */
export function dotnetEnv(dotnet: string): NodeJS.ProcessEnv {
  const dotnetDir = path.dirname(dotnet);
  return {
    ...process.env,
    PATH: `${dotnetDir}${path.delimiter}${process.env.PATH ?? ""}`,
    DOTNET_ROOT: process.env.DOTNET_ROOT ?? dotnetDir,
    DOTNET_HOST_PATH: dotnet,
    DOTNET_CLI_TELEMETRY_OPTOUT: "1",
    DOTNET_NOLOGO: "1",
    DOTNET_SKIP_FIRST_TIME_EXPERIENCE: "1",
    DOTNET_CLI_UI_LANGUAGE: "en",
    // Do not leave MSBuild worker nodes running (they would keep temporary snapshots locked).
    MSBUILDDISABLENODEREUSE: "1",
    DOTNET_CLI_DO_NOT_USE_MSBUILD_SERVER: "1",
  };
}
