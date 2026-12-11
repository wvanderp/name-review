# Development

## Prerequisites

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 22.18 or newer, and [pnpm](https://pnpm.io/) 10 (`corepack enable` installs the version pinned in `package.json`)
- [.NET 10 SDK](https://dotnet.microsoft.com/download), because the analyzer is built on Roslyn 5 (`net10.0`)

## Run from source

```bash
pnpm install
pnpm dev
```

`pnpm dev` builds the Roslyn analyzer into `.analyzer-bin/` (only when its sources changed) and starts the app on <http://127.0.0.1:3000>.

To try it on sample data, run `pnpm fixture [directory]`. This creates the *Shop* sample repository, with a real multi-project .NET solution and one branch per test scenario. Select its `Shop.sln` and compare `feature/checkout-improvements` against `main`.

## Scripts

| Command               | What it does                                                        |
| --------------------- | ------------------------------------------------------------------- |
| `pnpm dev`            | Build the analyzer if needed, start the dev server                  |
| `pnpm build`          | Build the analyzer if needed, production build of the app           |
| `pnpm start`          | Start the production build                                          |
| `pnpm build:analyzer` | Always rebuild the analyzer                                         |
| `pnpm fixture [dir]`  | Create the *Shop* sample repository                                 |
| `pnpm test`           | Unit tests and analysis tests (Vitest)                              |
| `pnpm test:e2e`       | Browser tests of the complete flow (Playwright)                     |
| `pnpm lint`           | ESLint                                                              |
| `pnpm typecheck`      | TypeScript type check                                               |

## Tests

```bash
pnpm test        # builds the analyzer, then unit tests + analysis tests (Vitest)
pnpm test:e2e    # Playwright browser tests of the full flow
```

The analysis tests generate a real Git repository from `tests/fixtures/sample-repo` (the *Shop* solution: multi-targeted `Shop.Core`, `Shop.Api`, a file linked into both, and an unrelated `tools/Scratch` project). They create one branch per scenario (`tests/fixtures/scenarios.ts`), run the complete Git → Roslyn pipeline, and assert the **exact** set of reviewed names. The scenarios cover:

- adding or renaming classes, methods, enums and enum members
- body, return type, parameter, accessibility, attribute, whitespace and comment changes
- deleting methods
- moving methods between files and between classes
- renaming files, changing namespaces, renaming outer classes with nested types
- partial classes and partial methods, overloads, every included symbol kind, linked files
- other projects in the solution, unrelated projects, and branches without eligible changes

They run with `.csproj`, `.sln` and `.slnx` selection. They also check that the merge base is used, that the working tree, index, HEAD and temporary directory are left untouched, that the syntax-only fallback is reported, and that a project without sources is reported as an error.

The browser tests drive the real UI against the sample repository. They cover approving and rejecting with buttons, the keyboard and mouse swipes; expanding context; protection against double decisions; shuffling and resetting on refresh; the empty result; error messages; the file browser; and the copied output, which must contain exactly the rejected names.

To run the browser tests against another server, such as a packaged build, set `E2E_SERVER_COMMAND` and `E2E_PORT`.

## Project layout

```
app/                 Next.js app router: page + API routes (fs, project, analyze)
components/          project-selection, branch-selection, analysis, review, results
lib/                 git, analyzer runner, filesystem browser, shared types, client helpers
analyzer/            .NET 10 Roslyn analyzer (Program.cs, Analysis/, Models/)
scripts/             analyzer build, packaging and the packaged launcher
tests/               Vitest analysis/unit tests, Playwright e2e tests, Shop fixture
docs/                how it works, architecture decision records
```

## Packaging

```bash
pnpm install --config.node-linker=hoisted   # a flat node_modules keeps the standalone output free of symlinks
pnpm build
node scripts/package.mjs
```

This assembles `dist/naming-review/`, a folder that runs without Node.js or pnpm:

```
NamingReview(.exe)   the launcher, built into a copy of Node.js (single executable application)
app/                 Next.js standalone server
analyzer/            published Roslyn analyzer
dotnet/, git/        optional: bundled .NET SDK and Git
```

Options:

- `--out <dir>`: output folder (default `dist/naming-review`).
- `--bundle-dotnet <SDK folder>` and `--bundle-git <portable Git folder>`: include a .NET SDK and Git. A bundled SDK always takes precedence; a bundled Git is only used when no Git is installed.
- `--node <node binary>`: build the executable from another Node.js binary of the same platform.

The packaging script works on Windows, Linux and macOS, but only Windows packages are built in CI. See [ADR 0011](adrs/0011-single-executable-distribution.md).

## Continuous integration

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every push to `main` and on pull requests:

1. Lint, typecheck, unit, analysis and browser tests on Linux; unit and analysis tests on Windows.
2. On Windows, build both packages and run the browser tests against the full package's `NamingReview.exe`.
3. Upload `naming-review-windows-x64` and `naming-review-windows-x64-full` as workflow artifacts.

## Releasing

1. Update the version in `package.json` and add a section to [`CHANGELOG.md`](../CHANGELOG.md).
2. Commit, push to `main` and wait for CI to pass.
3. Tag and push: `git tag v1.2.3 && git push origin v1.2.3`.

A `v*` tag runs CI again and, if it passes, creates a GitHub release with both Windows zips attached and generated release notes.
