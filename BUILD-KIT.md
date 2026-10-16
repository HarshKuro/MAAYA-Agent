# MAAYA Build Kit — how to use it with Claude Code

This kit lets Claude Code build MAAYA **one phase at a time**, commit as it goes, and know for certain
which phases are finished. Nothing is built "in one go".

## What is in the kit

| Path | Purpose |
|------|---------|
| `CLAUDE.md` | Auto-read by Claude Code every session. Short rules + how to find the current phase. |
| `prompts/00-master-context.md` | Product vision, modes, constraints, Docker/git rules, the completion protocol. |
| `prompts/phase-00 … phase-14` | One prompt per phase (15 phases), each ending with a Definition of Done. |
| `PROGRESS.md` | **Source of truth**: status table + a checklist per phase, ticked with evidence. |
| `DECISIONS.md` | Append-only decision log (D-001… already filled with the kit's decisions). |
| `scripts/phase-status.mjs` | Tells the AI what is COMPLETE / IN_PROGRESS / NEXT and enforces the rules. |
| `docker-compose.yml`, `docker/initdb/` | PostgreSQL 16 + pgvector (and optional Ollama). Infrastructure only. |
| `.env.example`, `.gitignore` | Config template (no secrets) and ignore rules. |

## Setup (once)

1. Create an empty folder for the project and copy **the contents** of this kit into its root (so `CLAUDE.md` and `prompts/` sit at the top level).
2. Requirements: Node.js 20+ (the tracker script uses only Node built-ins), Git, and Docker (or a local PostgreSQL with the `pgvector` extension).
3. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` and the matching password inside `DATABASE_URL`. **Never commit `.env`** (it is gitignored). If you would rather use your local PostgreSQL, set only `DATABASE_URL` to point at it.
4. Open Claude Code in that folder.

## Running a phase

Start each phase in a **fresh Claude Code session** and paste:

```
Run phase N of the MAAYA build. Follow CLAUDE.md: read prompts/00-master-context.md, PROGRESS.md and DECISIONS.md,
run `node scripts/phase-status.mjs`, then open prompts/phase-NN-*.md and execute its START PROTOCOL.
Work only on this phase, commit after every step, and stop when it is complete.
```

Or, to let it pick the right phase itself:

```
Continue the MAAYA build. Follow CLAUDE.md. Do only the phase that phase-status.mjs reports as IN_PROGRESS, otherwise NEXT.
Commit after every step and stop when that phase is complete.
```

## How the AI knows "phase 1 is completed"

- Before phase N starts, the AI runs `node scripts/phase-status.mjs --require N-1`. It succeeds only if every earlier phase has status `COMPLETE`, **every** checklist box in `PROGRESS.md` ticked with evidence, **and** the git tag `phase-N-complete` exists. If not, it must stop and tell you what is missing.
- When a phase ends, the AI ticks its checklist with evidence, runs `--finish N` (refuses if any box is unticked), commits, then `--tag N`. Then it stops.
- You can check yourself any time: `node scripts/phase-status.mjs` (or `--require 1`).

## Useful commands

```
node scripts/phase-status.mjs              # status table, what is next
node scripts/phase-status.mjs --require 3  # are phases 0..3 really complete?
git tag -l "phase-*-complete"              # tags prove completed phases
git log --oneline                          # one commit per logical step
```

## Notes

- **Docker** runs only PostgreSQL (+ optional Ollama: `docker compose --profile local-models up -d`). The MAAYA CLI runs on your machine.
- Postgres is exposed only on `127.0.0.1`, default port **5433**, so it will not clash with a PostgreSQL already running on 5432.
- The AI never pushes to a remote without asking you.
- A web dashboard is deliberately **not** part of this build.
- To change the plan, edit the phase prompt **and** the matching checklist in `PROGRESS.md` before that phase starts, and add an entry to `DECISIONS.md`.
