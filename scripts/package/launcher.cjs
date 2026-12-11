// Launcher of the packaged C# Naming Review (Next.js standalone server + Roslyn analyzer).
//
// It is built into NamingReview(.exe) as a Node.js single executable application (see scripts/package.mjs),
// and can also be run as `node launcher.cjs` from the package folder.
// Environment: PORT (default 3000), NO_BROWSER=1 to skip opening a browser.
//
// Optional bundled tools next to the executable:
//   dotnet/  a .NET 10 SDK (preferred over the system SDK when present)
//   git/     a portable Git, e.g. MinGit (used only when no Git is on the PATH)
"use strict";

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

let isSea = false;
try {
  isSea = require("node:sea").isSea();
} catch {
  // node:sea is not available in this Node.js version
}
const root = isSea ? path.dirname(process.execPath) : __dirname;
const win = process.platform === "win32";

process.env.NAMING_REVIEW_ANALYZER ??= path.join(root, "analyzer", "NamingReview.Analyzer.dll");
process.env.PORT ??= "3000";
process.env.HOSTNAME = "127.0.0.1"; // localhost only
process.env.NODE_ENV = "production";

// Bundled .NET SDK: takes precedence, so the analyzer always gets the SDK it was built for.
const bundledDotnet = path.join(root, "dotnet", win ? "dotnet.exe" : "dotnet");
if (fs.existsSync(bundledDotnet)) {
  process.env.DOTNET_ROOT = path.dirname(bundledDotnet);
  process.env.DOTNET_HOST_PATH = bundledDotnet;
  process.env.PATH = `${path.dirname(bundledDotnet)}${path.delimiter}${process.env.PATH ?? ""}`;
}

// Bundled Git: appended to the PATH, so an installed Git (and its configuration) wins.
for (const dir of win ? [path.join(root, "git", "cmd"), path.join(root, "git", "mingw64", "bin")] : [path.join(root, "git", "bin")]) {
  if (fs.existsSync(dir)) process.env.PATH = `${process.env.PATH ?? ""}${path.delimiter}${dir}`;
}

function available(command) {
  const result = spawnSync(command, ["--version"], { stdio: "ignore", windowsHide: true, timeout: 30_000 });
  return !result.error && result.status === 0;
}
if (!available("git")) console.warn("WARNING: git was not found. Install Git (https://git-scm.com) or use the package that bundles it.");
if (!available(process.env.DOTNET_HOST_PATH ?? "dotnet")) {
  console.warn("WARNING: dotnet was not found. Install the .NET 10 SDK (https://dot.net) or use the package that bundles it.");
}

const url = `http://127.0.0.1:${process.env.PORT}`;

async function openWhenReady() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(url);
      console.log(`\n  C# Naming Review is running at ${url}\n  Close this window (or press Ctrl+C) to stop it.\n`);
      if (!process.env.NO_BROWSER) {
        const [command, args] = win ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
        spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true }).on("error", () => {}).unref();
      }
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

process.on("uncaughtException", (error) => {
  console.error(error);
  if (win && isSea) {
    // Keep the console window open so the error can be read.
    console.error("\nPress Enter to close.");
    process.stdin.once("data", () => process.exit(1));
  } else {
    process.exit(1);
  }
});

void openWhenReady();
// The Next.js standalone server is an ES module without top-level await, so require() can load it,
// also from inside a single executable application (which only resolves built-in modules by itself).
const serverFile = path.join(root, "app", "server.js");
createRequire(serverFile)(serverFile);
