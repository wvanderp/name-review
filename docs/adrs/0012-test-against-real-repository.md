# 0012. Test against a real generated repository

- Status: Accepted
- Date: 2026-12-11

## Context

The result of an analysis depends on Git (rename detection, merge base, snapshot export), MSBuild (solution and project evaluation, multi-targeting, linked files) and the matching heuristics together. Mocking any of them would test assumptions rather than behavior.

## Decision

Tests generate a real Git repository from `tests/fixtures/sample-repo`, a multi-project .NET solution called *Shop*. `tests/fixtures/scenarios.ts` creates one branch per scenario: renames, moves, signature changes, partial classes, overloads, linked files, unrelated projects and more. The analysis tests run the complete Git → Roslyn pipeline on each branch, with `.csproj`, `.sln` and `.slnx` selection, and assert the **exact** set of reviewed names.

Playwright tests drive the real UI against the same repository. CI runs everything on Linux, the analysis tests on Windows, and the browser tests against the packaged Windows executable.

`pnpm fixture` creates the same repository for manual testing and demos.

## Consequences

- Tests catch regressions in Git handling, MSBuild loading and matching, and they prove the packaged build works.
- Tests need Git and the .NET 10 SDK, and they are slower than unit tests (a restore per snapshot).
- Adding a supported refactoring means adding a scenario branch and its expected names.
