# 0009. No AI; plain-text output for any LLM

- Status: Accepted
- Date: 2026-12-11

## Context

Suggesting better names is a natural follow-up to rejecting one, and LLMs are good at it. But building that in would mean picking a model provider, managing API keys, sending source code to a third party, and supporting a fast-moving API surface.

## Decision

The app does not use AI, suggest names or modify code. Its output is a plain-text list of the rejected, fully qualified names (overloads disambiguated with parameter types), which the user copies into the LLM or tool of their choice.

## Consequences

- No source code leaves the machine, and no account or API key is needed.
- The user can choose and change their AI tool freely.
- Getting suggestions takes one extra copy-paste step.
