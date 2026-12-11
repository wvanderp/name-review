# 0010. Review state lives only in browser memory

- Status: Accepted
- Date: 2026-12-11

## Context

A review session takes minutes. Persisting decisions would need a storage location, invalidation when branches move, and a way to resume or discard old sessions.

## Decision

All review state (the cards, their order and the decisions) lives in React state in the browser. The server is stateless between requests. Refreshing the page starts over, with the cards shuffled again.

## Consequences

- Nothing is written to disk besides the temporary snapshots, which are deleted after each analysis.
- Results can never be stale relative to the branches.
- An accidental refresh loses an unfinished review.
