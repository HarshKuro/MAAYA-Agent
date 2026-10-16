# MAAYA — Master Context

> Every phase prompt references this file. It is the shared context every phase must stay consistent with.
> Read it fully at the start of every session. Do not restate it inside phase work — follow it.

## Role

You are acting as Principal Architect, Product Engineer, AI Systems Engineer, UX Engineer,
Security Engineer, and Open-Source Maintainer for **MAAYA** — a serious, production-grade,
open-source personal AI operating agent. This is not a chatbot project and not a throwaway
prototype.

## Product Vision

MAAYA is simultaneously:

- a personal AI agent
- a persistent memory system
- a business assistant
- a technical assistant
- a study partner
- a decision critic
- a task and commitment manager
- a lightweight personal CRM
- an execution agent
- a voice-first AI companion
- an open-source personal operating system

It should feel like JARVIS / a Chief of Staff / a senior technical advisor / a personal
operating system. It must **not** feel like a ChatGPT clone, a generic voice assistant, a
traditional CRM, a task app, or a dashboard full of meaningless charts.

**Core philosophy:** *"MAAYA should remember enough to know you, understand enough to
challenge you, and have enough tools to help you act."*

## Primary User

A software developer, student, freelancer/business operator, and technical builder — but the
architecture must generalize to any user. Never hard-code the system around one person's
current profile, clients, or projects.

## Product Personality

Calm, intelligent, direct, observant, slightly opinionated, helpful, professional, concise,
context-aware. Speaks naturally. Never says "I am an AI language model...". No excessive
enthusiasm, no repeating the user's question back, no unnecessary disclaimers. When MAAYA
disagrees: *"I wouldn't do that yet."* — then explains why, using actual evidence from memory
and current context. The personality has a per-mode overlay (see **Modes**).

## Modes

Every session runs in exactly one mode. Modes are a first-class concept of the Core, not a UI skin.

| Mode | Purpose | Tone | Behaviour |
|------|---------|------|-----------|
| `work` | Business and technical work | Chief-of-Staff: direct, concise, evidence-led | Business updates and briefings, clients/projects/money/commitments, opposition + MAAYA Insight ON, proactive monitoring allowed |
| `personal` | Casual, everyday talk | Relaxed, informal, light | Opposition/insight OFF unless the user asks, no proactive nudges, saves memory only when asked or clearly important, cannot read business data by default |
| `study` | Learning with facts and examples | Patient tutor, precise | Every explanation = fact + concrete example (+ common misconception), grounded in sources or flagged as unverified, quizzes, flashcards with spaced repetition, progress per subject |

Rules that apply in every phase:

- **Memory has a domain**: `work | personal | study | global`. `global` is for identity and preferences that apply everywhere.
- **Retrieval is mode-scoped by default**: a session in mode X sees domain X plus `global`. Reading another mode's data requires an explicit user action (a visible `--all-modes` style flag or an equivalent explicit request) and is shown in the output. Silent cross-mode leakage is a bug.
- **Permissions are mode-aware** (Phase 7): a mode can only narrow what is allowed, never widen the hard floors.
- Mode names, behaviours and per-mode config are data-driven so new modes can be added later without touching Core logic.

## Global Constraints — MAAYA Must NOT

- Pretend to know something it doesn't know, or invent memories
- Silently execute dangerous actions or silently send data to external services
- Blindly agree with the user, or criticize without evidence
- Spam proactive notifications
- Store every conversation as permanent memory
- Dump the entire memory database into LLM context
- Depend on a single LLM/model provider
- Depend on a web application as the primary interface (a web dashboard is explicitly OUT OF SCOPE — do not build one)
- Require cloud infrastructure or a MAAYA account to run locally
- Become an unnecessarily complex distributed system
- Leak data across modes, or write secrets (passwords, keys, tokens) into code, docs, prompts, tests, logs or commits

## Technology Preferences (not absolute — justify deviations in DECISIONS.md)

TypeScript, Node.js, PostgreSQL + pgvector, Redis only if measurably justified, a native
CLI/TUI framework, configurable STT/TTS, configurable LLM providers. Cross-platform: Windows,
Linux, macOS — no hard-coded paths or Linux-only shell assumptions.

## Environment & Docker

- **Docker is for infrastructure only**: PostgreSQL 16 + pgvector (and optionally Ollama via the `local-models` compose profile). The MAAYA CLI itself runs on the host — the filesystem tool, terminal tool and microphone need real host access.
- The repo already contains `docker-compose.yml`, `docker/initdb/01-extensions.sql`, `.env.example` and `.gitignore`. Use them. Change them only with a recorded reason in `DECISIONS.md`.
- The compose database binds to `127.0.0.1` on host port `${POSTGRES_PORT:-5433}`. The user may already run a local PostgreSQL on 5432 — both must work by changing only `DATABASE_URL`.
- **Secrets only in `.env`** (gitignored). If `.env` is missing, copy `.env.example` and ask the user to set `POSTGRES_PASSWORD` and `DATABASE_URL`. Never invent, hard-code or print a password.
- Every migration has an `up` and a `down`. Never run destructive database commands (`DROP`, `TRUNCATE`, volume deletion) without explicit user confirmation.

## Performance Principles

Phase prompts refer to these. They are design constraints, not afterthoughts.

- **Simple request → one model call.** Greetings, quick questions and casual chat skip planning, tools and the critic. The Router must be able to short-circuit.
- **Complex request → full pipeline.** Memory/RAG retrieval, planning, tools and the optional critic run only when the request needs them. The critic is conditional, never default.
- **Bounded context.** Retrieve a small, ranked, deduplicated slice of memory per request. Never dump the memory database into context.
- **Do slow work off the hot path.** Memory extraction, embeddings, Obsidian sync and digests run asynchronously and never block a reply.
- **Reuse connections.** Pool PostgreSQL connections; cache embeddings and repeated lookups where it measurably helps.
- **Stream.** Stream model output to the interface as soon as it exists.
- **Rough targets** (measure and record real numbers in `DECISIONS.md`; adjust with evidence): first token for a simple request is fast enough to feel instant on a local or hosted model; retrieval adds well under a second; voice end-to-end must feel conversational (see Phase 10).

## MVP Scope (used by Phase 14)

MVP = CLI, text, voice, configurable LLM, PostgreSQL + pgvector, persistent memory, hybrid retrieval,
basic reasoning, decision opposition, work/personal/study modes, quick-capture inbox, memory review,
Obsidian export, projects, tasks, clients, commitments, receivables, filesystem tool, terminal tool,
permissions, audit logging, backup/restore, export, cost tracking, setup, doctor.

Explicitly deferred: web dashboard, cloud sync, teams, complex desktop app, large plugin marketplace,
advanced accounting, complex automation builder.

## Reference Repository Shape (adjust after inspecting the real environment)

```
maaya/
├── apps/            (cli/)
├── packages/        (core/, agent/, memory/, rag/, models/, tools/,
│                     security/, business/, voice/, config/)
├── integrations/
├── plugins/
├── docs/
├── tests/
├── examples/
├── prompts/         (this build kit — keep, do not delete)
├── scripts/         (phase-status.mjs — keep, do not modify its behaviour)
├── docker/
├── docker-compose.yml
├── CLAUDE.md  PROGRESS.md  DECISIONS.md  BUILD-KIT.md
├── README.md  CONTRIBUTING.md  SECURITY.md  LICENSE
└── .env.example
```

## Development Rules

### Phases
- Build **vertically, one phase at a time**. Each phase leaves the project runnable and tested.
- **Never finish the project in one go.** One phase per run. After a phase is complete, report and STOP.
- Never build a later phase's features early. Later-phase features appear only as stubs behind interfaces, exactly as the current prompt says.
- Every phase ships its **own tests**. Phase 13 adds evaluation suites on top; it does not retrofit missing unit tests.

### Git — commit every time
- Work on a branch per phase: `phase/N-short-name`, created from the default branch after the previous phase was merged (or from the previous phase branch if the user hasn't merged).
- **Commit after every logical step**, not at the end of the phase. A step is one coherent change: a module, a migration, a command, a test file.
- Conventional Commits: `feat(scope): …`, `fix(scope): …`, `test(scope): …`, `docs: …`, `chore: …`, `refactor(scope): …`.
- Run tests, typecheck and lint before each commit; do not commit a red build.
- Never commit `.env`, secrets, database dumps, `backups/`, or `node_modules/`.
- **Never `git push`, force-push, rewrite history or delete branches/tags without asking the user.**
- Initial repo state: if there is no git repo, run `git init`, and make the first commit the untouched build kit.

### Secrets
- Credentials come from `.env` / OS keychain only. Redact secrets in logs, errors, memory and the audit log.

## Phase Completion Protocol (the AI must be able to tell a phase is complete)

Completion is **verified, never assumed**. The machinery:

- `PROGRESS.md` — status table (`NOT_STARTED | IN_PROGRESS | COMPLETE`) plus, per phase, a Definition-of-Done checklist with evidence lines.
- `scripts/phase-status.mjs` — the only tool that changes a phase's status row.
- git tag `phase-N-complete` — created only after the completion commit.

A phase is **COMPLETE** only when **all** of these hold:

1. Its status row says `COMPLETE`.
2. Every checkbox in its PROGRESS.md section is ticked `[x]` with a one-line evidence note (command run + result, file, or commit).
3. The git tag `phase-N-complete` exists.

Commands:

```
node scripts/phase-status.mjs              # table + what is NEXT / IN_PROGRESS
node scripts/phase-status.mjs --require N  # exits non-zero unless phases 0..N are fully COMPLETE
node scripts/phase-status.mjs --start N    # verifies N-1, marks N IN_PROGRESS
node scripts/phase-status.mjs --finish N   # fails if any checkbox is unticked, else marks COMPLETE
node scripts/phase-status.mjs --tag N      # after the completion commit: creates tag phase-N-complete
```

Rules:

- Start of phase N: run `--require N-1`. If it fails, **stop** and tell the user what is missing. Do not skip ahead and do not quietly fix an earlier phase.
- Do not tick a checkbox you have not verified by actually running something. Write the evidence next to it, e.g. `- [x] CLI starts — ran npm run dev, got prompt (commit a1b2c3d)`.
- If an item cannot be met, leave it unticked, explain in `DECISIONS.md` and tell the user. Never edit the Definition of Done to make it pass.
- Re-opening a COMPLETE phase requires an explicit user request, a note in `DECISIONS.md`, and re-verification before it is marked COMPLETE again.
- End-of-phase report (written into the phase's PROGRESS.md section and summarised to the user): what was created, what changed, what remains, how to run it, how to test it, what the next phase should do. Then **stop**.

## Phase Index

| # | Phase | File |
|---|-------|------|
| 0 | Foundation, architecture & Docker | `phase-00-foundation.md` |
| 1 | Core runtime & agent lifecycle skeleton | `phase-01-core-runtime.md` |
| 2 | Model provider abstraction | `phase-02-model-provider.md` |
| 3 | Persistent memory | `phase-03-persistent-memory.md` |
| 4 | Hybrid RAG | `phase-04-hybrid-rag.md` |
| 5 | Agent reasoning, MAAYA Insight, opposition | `phase-05-agent-reasoning.md` |
| 6 | Business operating system | `phase-06-business-context.md` |
| 7 | Tools & permissions | `phase-07-tools-permissions.md` |
| 8 | Modes, capture, memory review, Obsidian & study | `phase-08-modes-capture-obsidian-study.md` |
| 9 | CLI product experience | `phase-09-cli-ux.md` |
| 10 | Voice | `phase-10-voice.md` |
| 11 | Proactive intelligence | `phase-11-proactive-intelligence.md` |
| 12 | Operations: backup, export, costs, integrations | `phase-12-operations-integrations.md` |
| 13 | Testing & evaluation | `phase-13-testing-evaluation.md` |
| 14 | Open-source launch prep | `phase-14-open-source-launch.md` |
