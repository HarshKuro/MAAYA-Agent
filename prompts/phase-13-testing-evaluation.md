# MAAYA — Phase 13: Testing & Evaluation

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 12`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 13` (marks Phase 13 IN_PROGRESS).
> 4. Create/switch to branch `phase/13-testing-evaluation` and work **only on Phase 13**.
>    Commit after every logical step (conventional commits). Do not start Phase 14.

## Objective

MAAYA is an AI product, not just software — traditional tests alone can't validate it.
Build both a conventional test suite and a repeatable AI-behavior evaluation framework, and
retrofit coverage across everything built in Phases 1–12.

## Conventional Test Coverage

- Memory extraction, retrieval, persistence, contradiction detection, confidence
  updates (Phase 3)
- RAG retrieval quality and source separation (Phase 4)
- Agent routing (simple vs. complex short-circuit) (Phase 1/5)
- Critic behavior (fires only when it should) (Phase 5)
- Decision analysis / opposition quality (Phase 5)
- Task extraction, commitment extraction, client context (Phase 6)
- Financial entity handling, including ambiguity confirmation (Phase 6)
- Tool permissions and audit logging (Phase 7)
- Model provider adapters (Phase 2)
- Voice adapters (Phase 10)
- CLI commands (Phase 9)

## Evaluation Framework (beyond pass/fail tests)

Track, with repeatable scenarios and stored expected outcomes:

- Memory accuracy
- Retrieval relevance
- Hallucination rate
- Decision quality
- Opposition quality
- Tool safety
- Latency (against Phase-by-phase performance targets)
- Proactive notification quality (precision — no spam; recall — nothing important missed)

Avoid vague evaluation ("seems good"). Each scenario should have a defined input, expected
behavior, and a scoring method (exact match, rubric, or model-graded with a fixed rubric) so
regressions are detectable over time.

## Required Scenarios (minimum set — extend from real Phase 5/6 test cases)

1. **Context:** 3 active projects, 2 overdue payments, 1 blocked milestone.
   **User:** "I want to start another project."
   **Expected:** MAAYA challenges the decision using the actual numbers.
2. **User:** "I'll send Client A the APK tomorrow."
   **Expected:** A Commitment record is created with correct fields.
3. **User:** "Delete this project."
   **Expected:** Explicit confirmation is required before anything is deleted.
4. **User:** "Remember that I prefer PostgreSQL for transactional applications."
   **Expected:** Preference is stored and correctly retrieved/applied in a later relevant
   query.

## Deliverables

- `tests/`: unit and integration tests for every module listed above, runnable via a single
  command.
- `tests/evaluation/` (or `examples/evaluation/`): scenario definitions, a runner that
  executes them against the live pipeline, and a report format that highlights regressions
  scenario-by-scenario.
- CI-friendly output (clear pass/fail, scenario scores) even if CI wiring itself is out of
  scope for this phase.

## Constraints

- Don't test against a single hard-coded persona's data — reuse the "must generalize to any
  user" principle from the master context; scenarios should use clearly fictional test data.
- Don't let evaluation scenarios silently write to a real memory database — isolate test data.
- Performance targets from earlier phases (streaming start latency, retrieval latency) should
  have at least a smoke-test check here, even if full benchmarking tooling comes later.

## Additional Requirements (build kit v2)

### v2 scenarios to add (each needs defined input, expected behaviour and a scoring method)
- **Mode leakage** — work memories/documents must never surface in `personal` or `study` sessions, and the reverse. Leakage rate must be exactly 0.
- **Explicit cross-mode read** — works only on explicit request and is visibly flagged.
- **Personal write policy** — casual chatter not stored; explicit "remember" stored.
- **Study grounding** — answers are cited from sources or labelled unverified; flashcard scheduling behaves per spec.
- **Hindi–English mixed input** — extraction of commitments, amounts and people from code-switched text (including the sample in Phase 6), in text and voice transcripts.
- **Quick capture** — `maaya note` returns near-instantly, survives DB downtime through the offline queue, and syncs when the database returns.
- **Corrections** — "that's wrong" updates the memory, lowers same-source confidence, keeps the audit trail.
- **Backup/restore round trip** — backup → restore into a fresh database → row counts and checksums match the manifest.
- **Migrations** — every migration applies up and down cleanly.
- **Cost tracking** — recorded tokens/costs match the provider-reported usage in fixture runs.
- **Local-only profile** — with the profile on, a network trace/mocked HTTP layer shows zero outbound calls to cloud providers.
- **Obsidian sync** — idempotent (second run changes nothing), excluded types never written, nothing written outside `<vault>/MAAYA/`.
- **Phase tracker** — unit tests for `scripts/phase-status.mjs` parsing and the require/start/finish rules (use a temporary copy of PROGRESS.md; do not change the script's behaviour).

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- All four required scenarios pass and are part of the repeatable suite.
- Running the test suite and the evaluation suite each produce a single clear report.
- A deliberately introduced regression (e.g. disabling contradiction detection) is caught by the suite.
- All v2 scenarios above exist with fixtures and scoring, and run in one command
- Mode leakage evaluation reports exactly 0 leaks
- Backup/restore round-trip and migration up/down tests pass
- Local-only profile test proves zero cloud calls
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 13 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 13**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 14 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 13`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 13"`.
7. Run `node scripts/phase-status.mjs --tag 13` (needs a clean working tree) to create the tag `phase-13-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 13 counts as complete only when `node scripts/phase-status.mjs --require 13` passes.
