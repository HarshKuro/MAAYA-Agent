# MAAYA — Phase 6: Business Operating System

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 5`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 6` (marks Phase 6 IN_PROGRESS).
> 4. Create/switch to branch `phase/6-business-context` and work **only on Phase 6**.
>    Commit after every logical step (conventional commits). Do not start Phase 7.

## Objective

Give MAAYA real business-domain understanding: clients, projects, commitments, and
lightweight finance — feeding the structured-memory side of Phase 3/4 with domain-specific
entities the reasoning stage (Phase 5) can use as evidence.

## Entities

Clients, vendors, companies, projects, tasks, milestones, requirements, commitments,
follow-ups, receivables, payables, invoices, decisions, conversations.

## Natural-Language Extraction

MAAYA must extract structured entities from ordinary (including code-switched/Hindi-English)
speech or text. Example:

> "Rahul ko kal call karna hai aur website ka remaining 15k payment bhi discuss karna hai."

should extract: person=Rahul, action=call, due=tomorrow, topic=website payment,
amount=₹15,000, status=pending, follow-up=required.

**If financial information is ambiguous, ask for confirmation before treating it as
accounting data.** Never silently record a number as a receivable/payable without reasonable
confidence it was meant that way.

## Client Memory

Each client should carry: contact info, company, projects, requirements, preferences,
pending tasks, payments, commitments, follow-ups, conversations, decisions, complaints,
history. MAAYA must be able to answer "what was Client X's last requirement?" from stored
context.

## Commitments (more important than reminders)

"I'll send Client X the APK tomorrow" → create a Commitment record: action, person, due date,
status=pending. Support: creation, status, due dates, completion, overdue detection,
reminders, related person/project linkage. MAAYA should later notice if a commitment remains
unfulfilled (feeds Phase 11's proactive monitoring).

## Financial Context (lightweight — not full accounting)

Entities: receivable, payable, invoice, payment, due date. MAAYA should produce
decision-oriented summaries, e.g. "You have ₹37,000 in overdue receivables. I'd prioritize
collection before taking another low-value freelance task." Do not build double-entry
bookkeeping or tax handling.

## Project Management

Projects contain: overview, tasks, milestones, bugs, requirements, technical decisions,
architecture notes, commitments, deadlines, people, memories, dependencies. MAAYA must
understand task dependencies (e.g. schema → import → adjustment → UI) and recommend finishing
blocking work first — this is exactly the kind of evidence Phase 5's opposition/insight logic
consumes.

## Deliverables

- `packages/business`: entity models (Client, Project, Task, Milestone, Commitment,
  Receivable, Payable, Invoice) with PostgreSQL schema/migrations, relations to Phase 3's
  memory records and Phase 4's retrieval.
- Extraction pipeline: NL text/voice-transcript → structured entity candidates, with a
  confirmation step for ambiguous financial data.
- Dependency graph support for tasks/milestones within a project (used to detect blocking
  work).
- Overdue/blocking detection queries (commitment overdue, receivable overdue, task blocking N
  other tasks) — expose these as functions Phase 5's reasoning stage and Phase 11's proactive
  monitor can both call.
- CLI surface stubs: `maaya clients`, `maaya projects`, `maaya money`, `maaya commitments`
  (polish comes in Phase 9).

## Constraints

- Do not build a full accounting system — no ledgers, tax logic, or multi-currency
  reconciliation.
- Confirm before recording ambiguous financial data; never guess silently.
- Keep business entities queryable independently of the LLM (plain SQL) so reasoning stays
  fast and doesn't require a model call just to check "what's overdue."

## Additional Requirements (build kit v2)

### Mode and history
- Every business entity belongs to the `work` domain. Business tools and queries are unavailable in `personal` and `study` sessions by default (Phase 7 enforces this at the permission layer too).
- Record a **timestamped status-change history** for commitments, receivables, tasks and projects (who/what changed, old → new, when). Phase 12 needs this to compute weekly and monthly reviews ("commitments kept vs missed", "stalled projects").

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- The Rahul/APK-style extraction example works end-to-end, including the confirmation step for ambiguous amounts.
- "What was Client X's last requirement?" is answerable from stored context.
- Overdue receivables and blocking tasks are queryable and correctly feed Phase 5's reasoning/insight.
- All business entities are `work`-domain and not retrievable from `personal`/`study` sessions (test)
- Status-change history is recorded with timestamps for commitments, receivables, tasks and projects (test)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 6 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 6**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 7 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 6`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 6"`.
7. Run `node scripts/phase-status.mjs --tag 6` (needs a clean working tree) to create the tag `phase-6-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 6 counts as complete only when `node scripts/phase-status.mjs --require 6` passes.
