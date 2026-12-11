# 0003. Roslyn analyzer as a separate .NET process

- Status: Accepted
- Date: 2026-12-11

## Context

Finding C# declarations reliably needs the real C# compiler: partial types, multi-targeting, linked files, extension blocks and generic arity are hard to get right with a hand-written parser or tree-sitter. Roslyn is only available on .NET. The UI and orchestration are in TypeScript.

## Decision

The analysis is a .NET 10 console application (`analyzer/`) built on Roslyn 5 (`Microsoft.CodeAnalysis.Workspaces.MSBuild`). The web app writes a job file, runs `dotnet NamingReview.Analyzer.dll --input job.json`, reads the result as JSON from stdout, and streams `@@progress` lines from stderr to the browser. The contract is defined on both sides (`analyzer/Models/Contracts.cs` and `lib/types.ts`).

The analyzer is built into `.analyzer-bin/` automatically by `pnpm dev`, `pnpm build` and `pnpm test` when its sources change.

## Consequences

- Detection uses the same parser and project model as the compiler, including MSBuild evaluation of `.sln`, `.slnx` and `.csproj` files.
- The process boundary keeps MSBuild and its assembly loading out of the Node.js server, and a crash or timeout in the analyzer does not take the server down.
- Users need the .NET 10 SDK (or the full package that bundles it, see [0011](0011-single-executable-distribution.md)).
- The JSON contract must be kept in sync by hand in C# and TypeScript; the analysis tests catch mismatches.
