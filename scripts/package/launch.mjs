// Launcher of the packaged C# Naming Review (Next.js standalone server + Roslyn analyzer).
// Environment: PORT (default 3000), NO_BROWSER=1 to skip opening a browser.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.NAMING_REVIEW_ANALYZER ??= path.join(root, "analyzer", "NamingReview.Analyzer.dll");
process.env.PORT ??= "3000";
process.env.HOSTNAME = "127.0.0.1"; // localhost only
process.env.NODE_ENV = "production";

const url = `http://127.0.0.1:${process.env.PORT}`;

async function openWhenReady() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(url);
      console.log(`\n  C# Naming Review is running at ${url}\n  Close this window to stop it.\n`);
      if (!process.env.NO_BROWSER) {
        const [command, args] =
          process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
        spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true }).on("error", () => {}).unref();
      }
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

void openWhenReady();
await import(pathToFileURL(path.join(root, "app", "server.js")).href);
