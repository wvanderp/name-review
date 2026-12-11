# Contributing

Thanks for your interest in improving C# Naming Review.

- **Bugs and ideas:** open an issue. For a wrong review result, describe the refactoring, ideally as a small before/after C# snippet.
- **Pull requests:** see [docs/development.md](docs/development.md) for setup, scripts and tests. Before you open a pull request, run:

  ```bash
  pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
  ```

- **Analysis changes:** every supported refactoring has a scenario branch in [`tests/fixtures/scenarios.ts`](tests/fixtures/scenarios.ts). Add one for the case you fix or add, with the exact names you expect to be reviewed.
- **Design changes:** if you change one of the decisions in [docs/adrs](docs/adrs/README.md), add a new ADR that supersedes it.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
