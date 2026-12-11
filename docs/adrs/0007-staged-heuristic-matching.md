# 0007. Staged heuristic matching of renames and moves

- Status: Accepted
- Date: 2026-12-11

## Context

Git only knows about files and lines. A plain diff cannot tell a renamed method from a deleted and an added one, or a class moved to another namespace from a new class. Reviewing every symbol in every changed file would bury the few new names among many unchanged ones.

## Decision

Declarations of the merge base and the target are matched in stages, from most to least certain: exact type matches, types with the same name elsewhere, renamed types (scored on member shape, token similarity, Git rename lineage, container and position), then members within each matched type pair (exact signature, same name with a changed signature, probable renames), and finally methods moved between types. [How it works](../how-it-works.md#matching-algorithm) describes each stage.

A symbol is reviewed only if it is new or its identifier changed, and it is declared in a file that Git reports as added or modified.

## Consequences

- Renaming a class reviews only the class, not its unchanged members. Moves, namespace changes and signature changes do not cause reviews.
- Matching is heuristic. Edge cases are documented as [known limitations](../how-it-works.md#known-limitations), such as a type that is renamed and rewritten at the same time.
- Every supported refactoring is covered by a scenario branch in the test fixture ([0012](0012-test-against-real-repository.md)), so tuning the heuristics is safe.
