# MAAYA — Phase 11: Proactive Intelligence

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 10`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 11` (marks Phase 11 IN_PROGRESS).
> 4. Create/switch to branch `phase/11-proactive-intelligence` and work **only on Phase 11**.
>    Commit after every logical step (conventional commits). Do not start Phase 12.

## Objective

Let MAAYA notice meaningful changes on its own and surface them — without becoming a spam
source. This is the first phase where MAAYA acts without being directly prompted in the
moment.

## What to Detect

Overdue payments, missed commitments, approaching deadlines, stalled projects, blocked tasks,
forgotten follow-ups, conflicting priorities, repeated mistakes, important changes, and
decisions that conflict with previous decisions.

Example: *"You changed the inventory schema yesterday, but the API validation still uses the
old structure."*

## Hard Requirements

Proactive monitoring must be:

- **Opt-in** — off by default, enabled explicitly during setup or configuration.
- **Configurable** — user chooses which categories of monitoring are active and how
  aggressively.
- **Permission-aware** — a monitor cannot read or act on data the user hasn't granted access
  to (reuses Phase 7's permission engine).
- **Explainable** — every proactive notification must say *why* it fired, citing the specific
  evidence (overdue commitment ID, conflicting decision, blocking task), reusing the
  provenance pattern from Phase 3's `maaya memory inspect`.
- **Rate-limited** — do not spam the user; batch/deduplicate related notifications and
  respect quiet periods/frequency caps.

## Deliverables

- `packages/agent` (or a new `packages/monitoring` if that's cleaner after inspecting the
  codebase): a background job runner that periodically evaluates detection rules against
  Phase 6's business entities and Phase 3's memory/decisions, using Phase 4's retrieval where
  semantic comparison is needed (e.g. detecting a decision conflict isn't just a date
  comparison).
- Notification delivery mechanism appropriate to whichever interface is active (CLI status
  area from Phase 9, spoken proactive note in a live voice session from Phase 10 — but do not
  interrupt voice mid-turn; queue for a natural pause).
- Configuration surface: which detection categories are on, thresholds (e.g. "overdue by more
  than N days"), and a global rate limit.
- Every firing is logged with its triggering evidence, reusing/extending Phase 7's audit
  pattern.

## Constraints

- Default state is off for all proactive monitoring; nothing fires until the user opts in.
- No notification without a concrete, citable piece of evidence — no vague "you might want to
  check on things."
- Respect the permission engine — a monitor scanning financial data needs the same
  authorization a direct request for that data would need.

## Additional Requirements (build kit v2)

### Mode and opt-in rules
- Proactive monitoring runs in `work` mode by default. `personal` and `study` get proactive messages only when the user opts in per feature (for example "remind me when flashcards are due").
- Weekly memory digest (Phase 8) can be scheduled as an **opt-in** reminder; it obeys the same rate limits, cooldowns and de-duplication as every other notification.
- Digest generation and monitor scans run asynchronously and never delay a reply.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- With monitoring enabled, an intentionally-created scenario (e.g. a commitment made overdue by manipulating its due date in test data) produces exactly one explainable notification, not a flood.
- Disabling a monitoring category stops those notifications without affecting others.
- Every notification is traceable to specific evidence via the audit log.
- Proactive monitoring is limited to `work` by default; other modes need explicit opt-in (test)
- Weekly digest reminder is opt-in and obeys rate limits and cooldowns (test)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 11 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 11**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 12 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 11`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 11"`.
7. Run `node scripts/phase-status.mjs --tag 11` (needs a clean working tree) to create the tag `phase-11-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 11 counts as complete only when `node scripts/phase-status.mjs --require 11` passes.
