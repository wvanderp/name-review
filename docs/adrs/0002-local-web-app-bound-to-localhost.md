# 0002. A local web app, bound to localhost

- Status: Accepted
- Date: 2026-12-11

## Context

The tool needs to read local Git repositories and run the .NET SDK, and it needs a pleasant card-based UI with swipe gestures. Options were an IDE extension (Visual Studio, Rider, VS Code), a native desktop app, or a web UI served by a local process.

An IDE extension would tie the tool to one editor. A native desktop framework (Electron, Tauri, WPF) adds a large runtime or platform lock-in for a simple UI. A server that can read arbitrary files and run processes must not be reachable from other machines or from other websites.

## Decision

The app is a Next.js application that runs on the user's machine. Route handlers (`app/api/*`) do the Git and analyzer work in Node.js; the browser renders the UI.

- The server always binds to `127.0.0.1`, both in development (`next dev --hostname 127.0.0.1`) and in the packaged launcher.
- Every API route checks that the request is same-origin (`lib/http.ts`) to block cross-site requests from other pages open in the browser.
- Git and the analyzer are run with explicit argument arrays, never through a shell.

## Consequences

- Works with any editor and any OS that runs Node.js, Git and .NET.
- The UI can use the web platform (Motion for gestures, highlight.js for code).
- The user needs a browser, and the packaged app opens one automatically.
- The file browser and project picker expose the local file system to the UI. That is acceptable only because of the localhost binding and the same-origin check; neither may be removed.
