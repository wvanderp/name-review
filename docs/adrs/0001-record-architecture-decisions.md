# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-12-11

## Context

The project combines a Next.js web app, Git plumbing and a Roslyn analyzer, and several of its choices are not obvious from the code: why it never touches the working tree, why it does not use AI, and why some symbols are excluded. Contributors need to know which choices are deliberate before they change them.

## Decision

Significant decisions are recorded as architecture decision records (ADRs) in `docs/adrs/`, in the lightweight format described by Michael Nygard: context, decision, consequences. Records are numbered sequentially and are not rewritten after acceptance. A changed decision gets a new record that supersedes the old one.

## Consequences

- The reasoning behind the design is available next to the code and is reviewed in the same pull requests.
- Writing a record takes a few minutes per significant decision.
