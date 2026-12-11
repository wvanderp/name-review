# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [semantic versioning](https://semver.org/).

## [1.0.0] - 2026-12-11

First release.

### Added

- Review new and renamed C# types, enum members and methods between two Git branches, from the merge base to the target tip.
- Select a `.sln`, `.slnx` or `.csproj` file by path or with the built-in file browser.
- Roslyn analyzer with `MSBuildWorkspace` and a syntax-only fallback when restore or build fails.
- Staged matching of renames and moves, so changes to bodies, signatures, namespaces and file locations are not reviewed.
- Swipeable review cards with keyboard shortcuts and expandable context: signature, previous name, documentation, source, Git diff and sibling members.
- A copyable list of rejected, fully qualified names.
- Windows packages with a single `NamingReview.exe`: one that needs Git and the .NET 10 SDK, and a `-full` one that bundles both.

[1.0.0]: https://github.com/wvanderp/name-review/releases/tag/v1.0.0
