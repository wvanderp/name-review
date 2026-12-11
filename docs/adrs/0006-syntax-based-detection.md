# 0006. Syntax-based detection with semantic enrichment

- Status: Accepted
- Date: 2026-12-11

## Context

A full semantic model requires a successful `dotnet restore` and design-time build. That fails regularly in practice: private package feeds, missing workloads, SDK versions, or branches that do not compile. A review tool that shows nothing in those cases is not useful.

## Decision

Symbol **detection** and **matching** are based on syntax trees only. The semantic model is used to **enrich** cards with details such as base types, implemented interfaces and resolved type names.

Each snapshot is loaded with `MSBuildWorkspace` after `dotnet restore`. If MSBuild fails, the analyzer falls back to parsing the projects' C# files directly into a best-effort compilation and shows a warning that the results may be incomplete. A target without any C# sources is reported as an error, never as an empty review.

## Consequences

- Reviews work for branches that do not build or restore.
- The set of reviewed names does not depend on the build environment, which makes it deterministic and testable.
- Semantic details on cards may be missing when the build fails.
- Inactive `#if` regions are only seen when some loaded configuration or target framework activates them.
