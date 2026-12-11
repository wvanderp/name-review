# Architecture decision records

This folder records the significant decisions behind C# Naming Review: what was decided, why, and what it costs. Each record is short and immutable once accepted. If a decision changes, add a new record that supersedes the old one and update the old one's status.

| #    | Decision                                                                                   | Status   |
| ---- | ------------------------------------------------------------------------------------------ | -------- |
| 0001 | [Record architecture decisions](0001-record-architecture-decisions.md)                     | Accepted |
| 0002 | [A local web app, bound to localhost](0002-local-web-app-bound-to-localhost.md)            | Accepted |
| 0003 | [Roslyn analyzer as a separate .NET process](0003-roslyn-analyzer-as-separate-process.md)  | Accepted |
| 0004 | [Read revisions through a throw-away Git index](0004-throw-away-git-index.md)              | Accepted |
| 0005 | [Compare the merge base with the target tip](0005-compare-merge-base-with-target.md)       | Accepted |
| 0006 | [Syntax-based detection with semantic enrichment](0006-syntax-based-detection.md)          | Accepted |
| 0007 | [Staged heuristic matching of renames and moves](0007-staged-heuristic-matching.md)        | Accepted |
| 0008 | [Review only types, enum members and methods](0008-reviewed-symbol-kinds.md)               | Accepted |
| 0009 | [No AI; plain-text output for any LLM](0009-no-ai-plain-text-output.md)                    | Accepted |
| 0010 | [Review state lives only in browser memory](0010-state-in-browser-memory.md)               | Accepted |
| 0011 | [Distribute as a Node.js single executable](0011-single-executable-distribution.md)        | Accepted |
| 0012 | [Test against a real generated repository](0012-test-against-real-repository.md)           | Accepted |

New records start from [the template](template.md). Number them sequentially and use a short, hyphenated title in the file name.
