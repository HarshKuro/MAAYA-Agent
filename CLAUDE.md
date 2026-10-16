# MAAYA — instructions for Claude Code

You are building **MAAYA**, an open-source personal AI operating agent, **one phase at a time**.
Everything about the product lives in `prompts/`. Everything about *progress* lives in `PROGRESS.md`.

## At the start of EVERY session (you have no memory of earlier sessions)

1. Read `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
2. Run `node scripts/phase-status.mjs`. It prints which phases are COMPLETE, which is IN_PROGRESS, and what is NEXT.
3. Work on the phase the user names. If they don't name one, work on the phase the script says is IN_PROGRESS, otherwise NEXT.
4. Open that phase's prompt (`prompts/phase-NN-*.md`) and follow its **Start protocol** exactly.

**`PROGRESS.md` is the only source of truth for what is done.** Never assume a phase is complete because the code
"looks finished", because a previous conversation said so, or because the user says so casually. A phase is complete
only when `node scripts/phase-status.mjs --require N` passes (status COMPLETE, every checklist item ticked with
evidence, git tag `phase-N-complete` present). If the check fails, STOP and tell the user exactly what is missing.

## Hard rules

- **One phase per run.** Never start Phase N+1 in the same run as Phase N. After finishing, report and stop.
- **Never build the whole project in one go.** Inside a phase, work in small steps.
- **Commit after every logical step** (conventional commits, e.g. `feat(memory): add contradiction detection`).
  Tests must pass before each commit. Never commit `.env`, secrets, dumps or `backups/`.
  Never `git push` without asking the user.
- **Docker is for infrastructure only** (PostgreSQL + pgvector, optional Ollama). The CLI runs on the host.
- **Secrets:** never hard-code passwords/keys in code, docs, prompts, tests or commits. Use `.env` (gitignored).
- **Do not skip, weaken or reinterpret** a phase's Definition of Done to make it pass. If something can't be done, say so,
  record it in `DECISIONS.md`, and leave the item unticked.
- **Tick a checkbox in `PROGRESS.md` only after you have actually run the check** and written the evidence next to it.
- Stay inside the current phase's scope. Later-phase features are stubs behind interfaces, as each prompt specifies.
- If a prompt conflicts with the real environment, inspect first, then record the deviation in `DECISIONS.md`.

## Finishing a phase

Follow the **Completion Protocol** at the bottom of the phase prompt (tests, tick checklist, decisions, `--finish`,
commit, `--tag`, report, **stop**).
