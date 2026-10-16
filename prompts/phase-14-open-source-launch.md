# MAAYA — Phase 14: Open-Source Launch Preparation

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 13`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 14` (marks Phase 14 IN_PROGRESS).
> 4. Create/switch to branch `phase/14-open-source-launch` and work **only on Phase 14**.
>    Commit after every logical step (conventional commits). This is the final phase.

## Objective

Prepare MAAYA for a genuinely useful public open-source release: finish first-run UX, define
the plugin ecosystem, split community vs. future-paid scope honestly, and finalize docs.

## First Run (`maaya setup` / `maaya doctor`)

`maaya setup` must configure: database connection, model provider + model, embedding
provider, voice provider + TTS voice, and permission defaults (from Phase 7). After setup,
plain `maaya` should launch successfully.

`maaya doctor` must diagnose: database connectivity, model provider reachability, embedding
provider, microphone availability, TTS availability, filesystem permissions, configuration
validity, and dependency health — reusing the readable-error patterns built in Phase 9.

## Community vs. Future Cloud Split (be honest about this now)

**Community version (this repo, fully functional, no account required):** CLI, memory, RAG,
PostgreSQL + pgvector, configurable models, tools, voice, basic integrations.

**Potential future paid cloud services (not built now, just don't architecturally block
them):** encrypted cloud sync, remote access, managed infrastructure, hosted inference,
backups, managed integrations, team functionality.

Cloud must remain strictly optional — a user must be able to run all community-version
features with zero MAAYA account and zero cloud dependency. Do not intentionally cripple the
community version to create artificial pressure toward a future paid tier.

## Plugin Ecosystem

A plugin should be able to provide: tools, commands, integrations, event handlers, memory
adapters, voice providers, model providers. Each plugin carries: metadata, version,
permissions, dependencies, configuration, lifecycle hooks. Plugins must declare required
permissions up front and can never silently escalate beyond them — this reuses Phase 7's
permission engine as the enforcement point, not a separate trust model.

Third-party developers should be able to add a plugin without modifying MAAYA Core.

## Documentation Finalization

Fill in (don't just stub) everything scaffolded in Phase 0:

```
docs/architecture.md   docs/agent.md      docs/memory.md     docs/rag.md
docs/business.md       docs/tools.md      docs/security.md   docs/voice.md
docs/cli.md            docs/plugins.md    docs/roadmap.md
README.md   CONTRIBUTING.md   SECURITY.md   ARCHITECTURE.md   .env.example
```

Documentation must describe the actual, current implementation — not aspirational future
features. `docs/roadmap.md` is the right place for the cloud/future-features list above.

## Deliverables

- `apps/cli` `maaya setup` and `maaya doctor` fully implemented.
- `packages/config`: unified config schema covering everything setup configures.
- Plugin loader/registry (`plugins/` + a `packages/plugins` or equivalent core hook),
  permission-checked at load and at call time.
- License file, contribution guidelines with a real PR/issue process, security disclosure
  process in `SECURITY.md`.
- Finalized documentation set, cross-checked against the actual codebase (no stale claims
  from Phase 0 stubs).
- A launch checklist: what's in the MVP (the MVP list in the master context — CLI, text,
  voice, configurable LLM, Postgres+pgvector, persistent memory, hybrid retrieval, basic
  reasoning, decision opposition, projects, tasks, clients, commitments, receivables,
  filesystem tool, terminal tool, permissions, audit logging, setup, doctor) vs. explicitly
  deferred (cloud sync, teams, complex desktop app, large plugin marketplace, advanced
  accounting, complex automation builder).

## Constraints

- Don't build any of the deferred/future-cloud items now — this phase is about honest scoping
  and polish, not new product surface area.
- Don't let the plugin system bypass the permission engine "for convenience."
- Every doc claim must be verifiable against the actual repo at time of writing.

## Additional Requirements (build kit v2)

### v2 launch requirements
- `maaya setup` also configures: default mode, Obsidian vault path (optional), backup directory, optional budget alerts, and the local-only profile.
- `maaya doctor` additionally checks: Docker/compose availability (if used), database reachability, `vector` extension, migration status, vault path validity and writability, backup directory, free disk space, and `.env` completeness — without ever printing secrets.
- Documentation covers: modes, quick capture and inbox, memory review and corrections, Obsidian export, study mode, backup/restore/export, cost tracking, local-only profile, Docker vs local PostgreSQL.
- The launch checklist uses the **MVP Scope** section of the master context. The web dashboard is listed under explicitly deferred/out of scope.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- A fresh clone → `maaya setup` → `maaya` works with no manual file editing, on at least one of Windows/Linux/macOS as tested in Phase 0's environment inspection.
- `maaya doctor` correctly diagnoses at least one deliberately broken configuration.
- Docs, README, CONTRIBUTING, and SECURITY are launch-ready and accurate.
- A trivial example plugin can be added and loaded without touching Core.
- `maaya setup` configures mode, vault path, backup dir, budget alerts and local-only profile
- `maaya doctor` v2 checks are implemented and diagnose at least two deliberately broken configurations without printing secrets
- Docs for all v2 features exist and match the codebase
- Launch checklist matches the master-context MVP scope and lists the web dashboard as deferred
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 14 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 14**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what the user should do next to release the project.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 14`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 14"`.
7. Run `node scripts/phase-status.mjs --tag 14` (needs a clean working tree) to create the tag `phase-14-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 14 counts as complete only when `node scripts/phase-status.mjs --require 14` passes.
