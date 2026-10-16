# MAAYA — Phase 0: Foundation, Architecture & Docker

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs`. This is the first phase, so there is nothing earlier to verify.
>    If Phase 0 is already COMPLETE, STOP and tell the user.
>    If there is no git repository yet: `git init`, then commit the **untouched build kit** (`git add -A && git commit -m "chore: add MAAYA build kit"`)
>    *before* step 3, so the first commit is exactly what the user supplied.
> 3. Run `node scripts/phase-status.mjs --start 0` (marks Phase 0 IN_PROGRESS).
> 4. Create/switch to branch `phase/0-foundation` and work **only on Phase 0**.
>    Commit after every logical step (conventional commits). Do not start Phase 1.

## Objective

Do **not** generate the product yet. Inspect the current repository and environment, then
produce an architecture proposal and the foundational documentation/scaffolding needed for
Phase 1 to begin. No feature code in this phase.

## Step 1 — Inspect Before Proposing

1. Inspect the repository (existing files, if any).
2. Inspect runtime versions (Node.js, package manager).
3. Inspect the package manager in use or to be chosen (npm/pnpm/yarn).
4. Inspect existing dependencies, if any.
5. Inspect the OS/environment MAAYA will primarily be developed and run on.
6. Inspect local database availability (PostgreSQL, pgvector extension).
7. Identify native dependency risks (e.g. audio libraries for voice, node-gyp requirements).
8. Identify architectural conflicts with the reference shape in the master context.

## Step 2 — Produce the Architecture Proposal

Write up (as markdown, saved under `docs/`) the following, adjusting the reference repo
structure only where justified by what you found in Step 1:

1. Architecture proposal (high-level system diagram: interfaces → MAAYA Core → subsystems)
2. Repository structure
3. Core module boundaries (`packages/core`, `agent`, `memory`, `rag`, `models`, `tools`,
   `security`, `business`, `voice`, `config`) and what belongs in each
4. Database schema (initial draft — memory tables, business entities; refine in later phases)
5. Memory architecture (categories, fields — see Phase 3 for full detail, just sketch here)
6. Agent lifecycle (see Phase 1/5 — sketch the pipeline stages here)
7. Voice architecture (VoiceProvider abstraction — sketch, implement in Phase 10)
8. Tool architecture (MaayaTool interface — sketch, implement in Phase 7)
9. Security model (permission classes AUTO/ASK/ALWAYS ASK — sketch, implement in Phase 7)
10. CLI UX plan (commands, command-center visual style — implement in Phase 9)
11. MVP scope (list exactly what phases 1–7 must deliver; explicitly list what is deferred)
12. Development phases (reference the Phase Index table from master context)
13. Major risks (native deps, latency, LLM cost, cross-platform audio, memory correctness)
14. Performance strategy (routing, streaming, caching, async memory extraction)
15. Testing strategy (unit, integration, agent-evaluation scenarios — detail in Phase 13)

## Step 3 — Create Foundational Documentation

Create/update:

- `README.md` — what MAAYA is, why it exists, quickstart (can be a stub referencing `maaya setup`)
- `CONTRIBUTING.md`
- `SECURITY.md` — how to report vulnerabilities, permission model summary
- `ARCHITECTURE.md` — the proposal from Step 2, condensed
- `.env.example` — placeholders for DB connection, model provider keys, voice provider keys
- `docs/architecture.md`, `docs/agent.md`, `docs/memory.md`, `docs/rag.md`,
  `docs/business.md`, `docs/tools.md`, `docs/security.md`, `docs/voice.md`, `docs/cli.md`,
  `docs/plugins.md`, `docs/roadmap.md` — each a stub with a one-paragraph summary of what
  will live there and a note that it will be filled in during the relevant phase. **Do not
  document hypothetical features as if implemented.**

## Step 4 — Minimal Repo Scaffolding

Create the directory structure agreed in Step 2 with placeholder `package.json`(s),
`tsconfig.json`, linting/formatting config, and an empty but runnable `apps/cli` entrypoint
(e.g. `maaya --version` works). No business logic yet.

## Constraints

- Do not implement memory, RAG, tools, voice, or business logic in this phase.
- Do not add dependencies without justification (check maintenance, cross-platform support,
  native build requirements, license).
- Keep the scaffold minimal but real — it must install and run.

## Additional Requirements (build kit v2)

### Docker for infrastructure
- The kit already ships `docker-compose.yml`, `docker/initdb/01-extensions.sql`, `.env.example` and `.gitignore`. Adopt and verify them; change them only with a reason recorded in `DECISIONS.md`.
- Docker runs **infrastructure only**: PostgreSQL 16 + pgvector, and optionally Ollama behind the `local-models` compose profile. The MAAYA CLI runs on the host (filesystem tool, terminal tool and microphone need real host access).
- The compose database binds to `127.0.0.1` on host port `${POSTGRES_PORT:-5433}`, so it never clashes with a PostgreSQL already installed locally on 5432. The user already has a local PostgreSQL working; **both routes must work by changing only `DATABASE_URL`**. Document both in `docs/`.
- Credentials come from `.env` (gitignored). If `.env` is missing, copy `.env.example` and tell the user to fill in `POSTGRES_PASSWORD` and `DATABASE_URL`. Never hard-code, invent, echo or commit a password.
- Add npm scripts: `db:up`, `db:down`, `db:logs`, `db:psql`, and `db:reset` (must ask for confirmation; destroys the volume).
- Verify and record evidence: the container reports healthy; `SELECT extname FROM pg_extension WHERE extname = 'vector';` returns a row; the app-side connection check succeeds with the `.env` values.
- If Docker is not installed, say so, do not fake it: document the local-PostgreSQL route (with the `pgvector` extension installed) and continue.

### The architecture proposal must also cover (v2 scope)
Modes (`work`, `personal`, `study`) and memory **domains**; mode-scoped retrieval; the quick-capture inbox (`maaya note`); the weekly memory review and correction flow; the one-way Obsidian export; backup/restore and full export; per-provider token/cost tracking; a local-only (offline) profile; read-only calendar/email integrations; and migration rollback. Show where each lives in the package structure and which phase delivers it (use the Phase Index in the master context).

### Repository hygiene
- If there is no git repository: `git init`, make the **first commit the untouched build kit**, then create branch `phase/0-foundation`. Scaffolding goes in separate, small commits.
- Keep `prompts/`, `scripts/phase-status.mjs`, `CLAUDE.md`, `PROGRESS.md`, `DECISIONS.md` and `BUILD-KIT.md` in the repo root exactly where they are.
- `README.md` is the **project's** README (the kit's own README is `BUILD-KIT.md`).
- Wire a test runner with at least one smoke test, plus lint and typecheck scripts (`npm test`, `npm run lint`, `npm run typecheck`).

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- Repo builds and installs cleanly on the inspected environment.
- `docs/` contains the stubs listed above, no lies about what's implemented.
- Architecture proposal is committed and legible to a new contributor.
- `docker compose up -d` starts PostgreSQL healthy and the `vector` extension is present (paste the query result as evidence)
- `.env` exists locally, is gitignored, and `git grep` finds no password or key anywhere in tracked files
- npm scripts `db:up`, `db:down`, `db:logs`, `db:psql`, `db:reset` exist and `db:up`/`db:psql` were run successfully
- The same app connection works through both routes by changing only `DATABASE_URL` (or the local route is documented if Docker is unavailable)
- Git repo initialised; first commit is the untouched kit; work is on branch `phase/0-foundation`
- The architecture proposal covers modes/domains, capture inbox, review/corrections, Obsidian export, backup/export, cost tracking, local-only profile, integrations and migration rollback
- A test runner is wired and at least one smoke test passes (`npm test`)
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 0 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 0**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 1 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 0`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 0"`.
7. Run `node scripts/phase-status.mjs --tag 0` (needs a clean working tree) to create the tag `phase-0-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 0 counts as complete only when `node scripts/phase-status.mjs --require 0` passes.
