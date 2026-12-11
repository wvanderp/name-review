# 0005. Compare the merge base with the target tip

- Status: Accepted
- Date: 2026-12-11

## Context

Comparing the tips of two branches directly would show names that were added to the base branch after the target branched off, as if the target had removed them, and it would review names that are not part of the change at all.

## Decision

Changes are taken from `git merge-base <base> <target>` to the target tip, the same "three-dot" comparison that pull requests use. Both local and remote-tracking branches can be selected; the default base is `main` or `master` and the default target is the checked-out branch.

## Consequences

- The review contains exactly the names that the branch introduces, matching what a reviewer sees in the pull request.
- Progress on the base branch does not show up in the review.
