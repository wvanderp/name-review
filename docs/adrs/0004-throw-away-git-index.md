# 0004. Read revisions through a throw-away Git index

- Status: Accepted
- Date: 2026-12-11

## Context

The analyzer needs complete file trees of two revisions, because MSBuild needs project files, `Directory.Build.props`, shared sources and so on. The simplest way to get a revision, `git checkout` or `git worktree add`, changes the user's repository: HEAD, the index, the worktree list or the working tree. Users run this tool while they are in the middle of their own work.

## Decision

Revisions are exported into a temporary directory using a temporary index file: `GIT_INDEX_FILE=<temp> git read-tree <rev>` followed by `git checkout-index --all --prefix=<dir>/`. The repository's own HEAD, index, working tree, stash, refs and worktree list are never written. Git runs with `GIT_OPTIONAL_LOCKS=0` and without prompts. The temporary directory is always removed afterwards.

## Consequences

- The tool is safe to run on a repository with uncommitted work, and uncommitted changes never influence the result.
- Each analysis writes two full copies of the tree to disk, which takes time and space for very large repositories.
- Git LFS pointers, submodules and sparse checkouts are exported as Git stores them, without special handling.
- The analysis tests assert that the working tree, index, HEAD and temporary directory are untouched.
