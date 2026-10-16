# Contributing to MAAYA

Thank you for your interest in contributing to MAAYA!

## Development Principles

1. **One Phase at a Time**: Follow the phase roadmap in `prompts/` and `PROGRESS.md`. Do not build forward into unstarted phases.
2. **Empirical Proof**: Every PR and commit must contain verification proof (passing tests, lint output, or execution logs).
3. **Atomic Conventional Commits**: Commit messages must follow conventional commits:
   - `feat(scope): description`
   - `fix(scope): description`
   - `test(scope): description`
   - `docs(scope): description`
   - `chore(scope): description`
4. **Secrets Discipline**: Never commit `.env`, credentials, API keys, or database dumps.
5. **Cross-Platform Compatibility**: Support Windows, macOS, and Linux. Avoid hardcoded POSIX paths or shell-specific quirks.

## Setup Workflow

1. Fork and clone the repository.
2. Install dependencies: `npm install`.
3. Set up environment: `cp .env.example .env` and configure credentials.
4. Launch local infrastructure: `npm run db:up`.
5. Run tests: `npm test`.
6. Run linter and typecheck: `npm run lint && npm run typecheck`.

## Code Guidelines

- TypeScript with strict type checking enabled.
- Clean module boundaries: logic belongs in `packages/*`, user interface in `apps/cli`.
- Every migration must have both an `up` and a `down` path.
