# 0011. Distribute as a Node.js single executable

- Status: Accepted
- Date: 2026-12-11

## Context

The intended users are C# developers, mostly on Windows, who do not necessarily have Node.js or pnpm installed. The first package shipped `node.exe`, a launcher script and a `.cmd` file, which looked unusual and was easy to start the wrong way. Some machines also lack Git or the .NET 10 SDK.

## Decision

`scripts/package.mjs` builds a folder with:

- `NamingReview(.exe)`: a launcher (`scripts/package/launcher.cjs`) injected into a copy of Node.js as a [single executable application](https://nodejs.org/api/single-executable-applications.html) with `postject`. It sets up the environment, starts the Next.js standalone server on `127.0.0.1:3000` and opens the browser.
- `app/`: the Next.js standalone server output.
- `analyzer/`: the published Roslyn analyzer.
- Optionally `dotnet/` and `git/`: a bundled .NET SDK and portable Git (MinGit).

CI builds two Windows x64 packages: a small one that needs Git and the .NET 10 SDK, and a `-full` one that bundles both. A bundled SDK always takes precedence, so the analyzer gets the SDK it was built for. A bundled Git is used only when no Git is installed, so the user's own Git configuration wins.

## Consequences

- Users download a zip, unzip it and double-click one executable.
- The full package needs nothing but a browser, at the cost of a much larger download.
- The executable is unsigned, so Windows SmartScreen may warn on first start.
- Only Windows packages are published. The packaging script also works on Linux and macOS, but there users run from source.
