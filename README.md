# C# Naming Review

[![CI](https://github.com/wvanderp/name-review/actions/workflows/ci.yml/badge.svg)](https://github.com/wvanderp/name-review/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/wvanderp/name-review)](https://github.com/wvanderp/name-review/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Review the **new and renamed C# names** on a branch, one card at a time.

Naming review is easy to skip in a big pull request: the new names hide between hundreds of changed lines. C# Naming Review uses Git and Roslyn to find just the classes, records, structs, interfaces, enums, enum members and methods that a branch introduces or renames. It shows them as swipeable cards. You approve or reject each name, and at the end you get a plain-text list of the rejected names to fix, or to paste into the LLM of your choice.

- **Focused:** moves, namespace changes, signature changes and body edits are recognized and skipped. Renaming a class reviews the class, not its unchanged methods.
- **Safe:** runs locally on `127.0.0.1`, reads revisions without touching your working tree, index or branches, and never modifies code.
- **Private:** no AI and no accounts. Your code never leaves your machine; the only network traffic is `dotnet restore` fetching your project's NuGet packages.

## Install

### Windows

Download a zip from the [latest release](https://github.com/wvanderp/name-review/releases/latest):

| Package                                | Needs on your machine                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `naming-review-windows-x64-full.zip`   | Only a browser. Bundles the .NET 10 SDK and Git.                                      |
| `naming-review-windows-x64.zip`        | [Git](https://git-scm.com/) and the [.NET 10 SDK](https://dotnet.microsoft.com/download). Much smaller download. |

1. Unzip it anywhere and keep the files together.
2. Double-click `NamingReview.exe`. A console window shows the server log, and the app opens in your browser at <http://127.0.0.1:3000>.
3. To stop it, close the console window.

The executable is not code-signed, so Windows SmartScreen may warn the first time. Choose **More info → Run anyway**. Set the `PORT` environment variable to use another port, or `NO_BROWSER=1` to not open a browser.

### macOS and Linux (from source)

You need [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 22.18 or newer, [pnpm](https://pnpm.io/) and the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```bash
git clone https://github.com/wvanderp/name-review.git
cd name-review
pnpm install
pnpm build
pnpm start
```

Then open <http://127.0.0.1:3000>. You can ignore the warning that `next start` does not work with `output: standalone`; the app runs fine. This also works on Windows. To build a standalone executable for your platform, see [Packaging](docs/development.md#packaging).

## Usage

1. **Project:** type or browse to a `.sln`, `.slnx` or `.csproj` file. The selected file defines the scope; projects outside it are ignored.
2. **Branches:** pick a *base* (default `main` or `master`) and a *target* (default: the checked-out branch). Local and remote-tracking branches are listed. Changes are taken from the merge base to the target tip, just like a pull request.
3. **Review:** swipe right, press **→** or click the green button to approve. Swipe left, press **←** or click the red button to reject. The chevron expands the context: namespace, signature, previous name, documentation, attributes, source, the relevant Git diff and sibling members.
4. **Results:** see the counts and copy the list of rejected names (fully qualified; overloads are disambiguated with parameter types):

   ```text
   Shop.Core.Services.OrderPipeline.HandleStuff
   Shop.Core.Services.OrderService.Process(int)
   Shop.Core.Enums.OrderStatus.SomeOtherState
   ```

All state lives in browser memory. Refreshing the page starts over.

Want to try it without a project of your own? From a source checkout, run `pnpm fixture [directory]` to create a sample repository. Then select its `Shop.sln` and compare `feature/checkout-improvements` against `main`.

## What gets reviewed

Types (class, record, record struct, struct, interface, enum), enum members and methods, including extension methods, C# 14 extension blocks and explicit interface implementations. A symbol is reviewed if it is new, or if its name changed.

Properties, fields, events, constructors, operators, local functions, lambdas and generated code are not reviewed. Matching renames and moves is heuristic. [How it works](docs/how-it-works.md) explains the pipeline, the matching algorithm and the known limitations.

## Documentation

- [How it works](docs/how-it-works.md): Git snapshots, the Roslyn analyzer, the matching algorithm and known limitations
- [Development](docs/development.md): running from source, tests, packaging and releasing
- [Architecture decision records](docs/adrs/README.md): why the app is built the way it is
- [Changelog](CHANGELOG.md)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
