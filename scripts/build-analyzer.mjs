// Builds the Roslyn analyzer into .analyzer-bin/ when its sources changed.
//   node scripts/build-analyzer.mjs            build if stale; warn (but succeed) when .NET is missing
//   node scripts/build-analyzer.mjs --force    always build; fail when .NET is missing
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const analyzerDir = path.join(root, "analyzer");
const outputDir = path.join(root, ".analyzer-bin");
const assembly = path.join(outputDir, "NamingReview.Analyzer.dll");
const force = process.argv.includes("--force");
const strict = force || process.env.CI === "true";

function findDotnet() {
  const exe = process.platform === "win32" ? "dotnet.exe" : "dotnet";
  const candidates = [];
  if (process.env.DOTNET_HOST_PATH) candidates.push(process.env.DOTNET_HOST_PATH);
  if (process.env.DOTNET_ROOT) candidates.push(path.join(process.env.DOTNET_ROOT, exe));
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) if (dir) candidates.push(path.join(dir, exe));
  candidates.push(path.join(os.homedir(), ".dotnet", exe));
  if (process.platform === "win32") candidates.push(path.join(process.env.ProgramFiles ?? "C:\\Program Files", "dotnet", exe));
  else candidates.push("/usr/local/share/dotnet/dotnet", "/usr/share/dotnet/dotnet", "/usr/lib/dotnet/dotnet");
  return candidates.find((c) => {
    try {
      return fs.statSync(c).isFile();
    } catch {
      return false;
    }
  });
}

function newestSourceTime(dir) {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "bin" || entry.name === "obj") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, newestSourceTime(full));
    else if (/\.(cs|csproj|props|targets|json)$/.test(entry.name)) newest = Math.max(newest, fs.statSync(full).mtimeMs);
  }
  return newest;
}

if (!force && fs.existsSync(assembly) && fs.statSync(assembly).mtimeMs >= newestSourceTime(analyzerDir)) {
  console.log("[analyzer] up to date");
  process.exit(0);
}

const dotnet = findDotnet();
if (!dotnet) {
  const message = "[analyzer] The .NET SDK was not found. Install the .NET 10 SDK to enable C# analysis.";
  if (strict) {
    console.error(message);
    process.exit(1);
  }
  console.warn(`${message}\n[analyzer] Starting without the analyzer; analysis will report an error.`);
  process.exit(0);
}

console.log("[analyzer] building Roslyn analyzer…");
const result = spawnSync(
  dotnet,
  ["build", path.join(analyzerDir, "NamingReview.Analyzer.csproj"), "-c", "Release", "-o", outputDir, "-nologo", "-v", "q", "-clp:ErrorsOnly"],
  {
    stdio: "inherit",
    env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_NOLOGO: "1", DOTNET_ROOT: process.env.DOTNET_ROOT ?? path.dirname(dotnet) },
  },
);
if (result.status !== 0) {
  console.error("[analyzer] build failed");
  process.exit(strict || !fs.existsSync(assembly) ? 1 : 0);
}
fs.utimesSync(assembly, new Date(), new Date());
console.log("[analyzer] ready");
