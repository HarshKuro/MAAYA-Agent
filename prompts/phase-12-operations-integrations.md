# MAAYA — Phase 12: Operations: Backup, Export, Costs & Read-only Integrations

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 11`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 12` (marks Phase 12 IN_PROGRESS).
> 4. Create/switch to branch `phase/12-operations-integrations` and work **only on Phase 12**.
>    Commit after every logical step (conventional commits). Do not start Phase 13.

## Objective

Make MAAYA safe to rely on every day: protect the data (backup/restore/export), make spending visible, add the
read-only integrations that make work mode genuinely informed, add periodic business reviews, and make failures
graceful. Do the parts in the order below and **commit after each part**.

## Part A — Backup & restore

- `maaya backup [--out <dir>]` creates a timestamped, self-describing backup of the PostgreSQL database (use `pg_dump`; detect whether to run it through the Docker container or a local client; works with both routes from Phase 0). It writes a **manifest**: schema/migration version, table row counts, created-at, tool version, SHA-256 checksum of the dump.
- Optional passphrase encryption of the backup file, using a well-known tool or library — justify the choice in `DECISIONS.md`. Never store the passphrase.
- `maaya restore <file>` verifies the checksum and manifest first, **requires explicit confirmation**, and takes an automatic safety backup of the current database before changing anything. Restoring into a fresh database must be supported and is the default recommendation; overwriting needs an explicit `--force`.
- Never log or print credentials. Backups land in `BACKUP_DIR` (default `./backups`, already gitignored).
- Round trip is a required test: backup → restore into a fresh database → row counts and checksums match the manifest.

## Part B — Full export

- `maaya export all [--out <dir>]` writes a portable, human-readable bundle: memories (with domain, confidence, source, correction history), business entities and their status history, notes/inbox, study subjects and cards, config (secrets redacted), and optionally the audit log. Formats: JSON plus markdown; include a `SCHEMA.md` describing every file.
- This is the "your memory belongs to you" feature; it must work without MAAYA running.
- Excluded types from Obsidian settings do **not** apply to export (the user owns all of it) but secrets are always redacted.

## Part C — Cost & usage reporting

- `maaya costs [--period day|week|month] [--by provider|model|mode|day]` reads the `usage_records` table from Phases 2–3 and prints tokens in/out, estimated cost, latency, and counts per group.
- Mark estimated token counts as estimated. Local models show tokens with cost 0. Models missing from the pricing table show "price unknown" instead of a guess.
- Opt-in budget alerts: a configurable monthly (or daily) limit that produces a warning in the CLI and, if the user enabled proactive notifications, a rate-limited alert. It never blocks work unless the user configures a hard cap.

## Part D — Read-only calendar & email integrations

- Implement as tools with `READ` + `NETWORK` permission classes behind the Phase 7 engine: ASK on first connection, scopes **read-only and minimal**, tokens stored through the secrets mechanism (never in the repo, logs, memory or Obsidian).
- Pick providers and justify in `DECISIONS.md` (for example Google Calendar and Gmail, behind a provider interface so others can follow). **No sending, no editing, no deleting** — read-only is a hard constraint of this phase.
- Data is fetched on demand or on a schedule the user enables; only the needed fields enter model context (summaries, not entire mailboxes), and external-provider use of that content must follow the Phase 2 transparency rules. In `local-only` profile mode, integrations that need cloud APIs are unavailable with a clear message.
- Work mode's `maaya today` and briefings include today's calendar and flagged emails when connected. Personal/study modes do not read them unless the user enables it per mode.

## Part E — Business reviews

- `maaya review week` and `maaya review month` (work mode) summarise from the Phase 6 history tables: money received/outstanding, commitments kept vs missed, projects that moved vs stalled, clients not contacted for too long. Each statement must trace to recorded data; if data is missing, say so.

## Part F — Resilience

- **Degraded mode:** if PostgreSQL or the model provider is down, the CLI still starts, shows a clear status (what is broken and how to fix it), and offers what still works (for example `maaya note` through the offline queue from Phase 8).
- **Migrations:** `maaya db rollback` is tested for every migration (up → down → up). `maaya db status` reports pending/applied.
- **Local-only profile:** verify end-to-end that with `network.mode = "local-only"` nothing leaves the machine (mocked HTTP layer in tests).
- Hook backup status and DB health into `maaya status` and the Phase 14 `maaya doctor`.

## Deliverables

- Backup/restore, export, costs, integrations (calendar + email, read-only), business reviews, degraded mode, migration tooling — each with tests and docs.
- Replace the Phase 9 placeholder commands (`backup`, `restore`, `export`, `costs`, `review week|month`) with real implementations.
- `docs/operations.md` covering backup/restore, export format, costs, integrations setup.

## Constraints

- Restore and any destructive action always require explicit confirmation. Never delete a user's data silently.
- Integrations are read-only. No new write capabilities toward third-party services.
- No secrets in backups' filenames, manifests, logs or exports.
- Do not add a web UI.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- `maaya backup` produces a dump plus manifest (migration version, row counts, SHA-256); works through both the Docker and local-PostgreSQL routes (or the unavailable route is documented)
- `maaya restore` verifies checksum/manifest, takes a safety backup, requires explicit confirmation, supports restoring into a fresh database
- Round-trip test passes: backup → restore into a fresh database → row counts and checksums match the manifest
- `maaya export all` writes the portable bundle with `SCHEMA.md`; secrets are redacted (test)
- `maaya costs` reports by provider/model/mode/day, marks estimated counts, shows "price unknown" instead of guessing (test)
- Opt-in budget alert fires at the configured limit and is rate-limited (test)
- Calendar and email integrations are read-only, minimal-scope, permission-gated (ASK on first use, audited), with tokens kept out of repo/logs/memory/vault
- Work-mode `maaya today` includes calendar/email when connected; unavailable in `local-only` profile with a clear message
- `maaya review week|month` summarises from recorded history and says so when data is missing (test)
- Degraded mode: with PostgreSQL stopped the CLI still starts, explains what is broken, and `maaya note` still works via the offline queue
- `maaya db rollback` tested for every migration (up → down → up)
- Phase 9 placeholder commands replaced with real implementations; `docs/operations.md` written
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 12 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 12**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 13 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 12`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 12"`.
7. Run `node scripts/phase-status.mjs --tag 12` (needs a clean working tree) to create the tag `phase-12-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 12 counts as complete only when `node scripts/phase-status.mjs --require 12` passes.
