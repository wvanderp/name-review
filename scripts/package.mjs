// Assembles a self-contained, runnable distribution after `pnpm build`:
//   node scripts/package.mjs [--node <path to node(.exe)>] [--out dist/naming-review]
// Layout: app/ (Next.js standalone server), analyzer/ (Roslyn analyzer), node/ (optional runtime), launchers.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const out = path.resolve(root, arg("--out") ?? "dist/naming-review");
const nodeBinary = arg("--node");

const standalone = path.join(root, ".next", "standalone");
if (!fs.existsSync(path.join(standalone, "server.js"))) {
  console.error("Run `pnpm build` first (.next/standalone/server.js is missing).");
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const copy = (from, to) => fs.cpSync(from, to, { recursive: true, dereference: true });

console.log("[package] Next.js server");
copy(standalone, path.join(out, "app"));
copy(path.join(root, ".next", "static"), path.join(out, "app", ".next", "static"));
if (fs.existsSync(path.join(root, "public"))) copy(path.join(root, "public"), path.join(out, "app", "public"));

console.log("[package] Roslyn analyzer");
const dotnet = process.platform === "win32" ? "dotnet.exe" : "dotnet";
const publish = spawnSync(
  dotnet,
  ["publish", path.join(root, "analyzer", "NamingReview.Analyzer.csproj"), "-c", "Release", "-o", path.join(out, "analyzer"), "-nologo"],
  { stdio: "inherit", env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_NOLOGO: "1" } },
);
if (publish.error) console.error(`[package] could not run dotnet: ${publish.error.message}`);
if (publish.status !== 0) process.exit(publish.status ?? 1);

console.log("[package] launchers");
for (const file of ["launch.mjs", "NamingReview.cmd", "README.txt"]) {
  fs.copyFileSync(path.join(root, "scripts", "package", file), path.join(out, file));
}
if (nodeBinary) {
  fs.mkdirSync(path.join(out, "node"), { recursive: true });
  fs.copyFileSync(nodeBinary, path.join(out, "node", path.basename(nodeBinary)));
}
console.log(`[package] done: ${out}`);
