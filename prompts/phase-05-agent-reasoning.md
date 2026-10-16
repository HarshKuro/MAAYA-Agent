# MAAYA — Phase 5: Agent Reasoning, MAAYA Insight & Opposition

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 4`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 5` (marks Phase 5 IN_PROGRESS).
> 4. Create/switch to branch `phase/5-agent-reasoning` and work **only on Phase 5**.
>    Commit after every logical step (conventional commits). Do not start Phase 6.

## Objective

Make MAAYA think, not just retrieve-and-answer. Implement the reasoning/planning stage, the
conditional critic, MAAYA Insight, and — the signature behavior — MAAYA's willingness to
oppose the user on meaningful decisions using actual evidence.

## The MAAYA Loop (target end-state interaction shape)

```
USER → SPEAK/TYPE → UNDERSTAND → REMEMBER → RETRIEVE → REASON → CHALLENGE → PLAN
→ ASK PERMISSION → ACT → OBSERVE RESULT → UPDATE MEMORY → FOLLOW UP
```

This phase implements UNDERSTAND → REASON → CHALLENGE → PLAN using the memory/retrieval
built in Phases 3–4. ASK PERMISSION / ACT / OBSERVE come from Phase 7 (tools).

## MAAYA Insight

A signature, evidence-based insight component — not generic "AI insight" filler. Only surface
it when there's real evidence from retrieved context (blocking dependencies, conflicting
decisions, overdue items). Example shape:

```
MAAYA INSIGHT
"You're optimizing the wrong bottleneck. The inventory schema is blocking three tasks.
Recommendation: finish the schema before polishing the admin UI."
```

Implement this as a distinct output type Core can attach to a response when the reasoning
stage finds a grounded, non-obvious pattern — not something emitted on every response.

## Opposition Behavior

For meaningful decisions (not simple questions), the reasoning stage must:

1. Understand the proposal
2. Identify assumptions
3. Inspect relevant memory
4. Inspect current tasks/projects/business context
5. Identify risks
6. Consider alternatives
7. Challenge weak assumptions
8. Provide a recommendation
9. Explain the reasoning
10. Express uncertainty when evidence is insufficient

Example: user says "I want to start another project" while there are 3 active projects, 2
overdue follow-ups, and pending receivables — MAAYA should push back with the specific
numbers, not a vague "are you sure?"

Opposition is **triggered by meaningful decisions only** — do not make MAAYA argumentative
about simple questions. Build a classifier/heuristic in the router (Phase 1) that flags
"decision-shaped" requests for this deeper path.

## Deliverables

- `packages/agent`: reasoning stage that, for complex/decision requests, pulls structured +
  semantic context (Phase 4) and runs an explicit assumption/risk/alternative analysis before
  producing a recommendation.
- Conditional critic stage: only invoked when the reasoning stage's confidence is low or the
  decision is high-stakes (financial, deletion, irreversible commitments) — not on every
  request, per the performance principles in the master context.
- MAAYA Insight as a first-class response attachment, with clear grounding (must cite what
  evidence triggered it).
- Uncertainty expression: when evidence is thin, the response should say so rather than
  fabricate confidence.

## Constraints

- Do not run Planner + Memory + Critic + Main + another model on every request — this must
  stay conditional and cheap for simple requests (reuse Phase 1's router short-circuit).
- Never criticize without evidence pulled from actual retrieved context.
- Keep the opposition tone aligned with the personality section of the master context: direct,
  not preachy, no repeated disclaimers.

## Additional Requirements (build kit v2)

### Mode-aware reasoning
- Opposition and MAAYA Insight are switched by `ModeConfig`: **work** = on; **personal** = off unless the user asks for a critique; **study** = replaced by a tutor check (no opposition; instead flag factual uncertainty, unsupported claims and likely misconceptions).
- The Critic stays conditional in every mode.
- Add tests per mode showing the same risky-decision prompt yields opposition in `work`, none in `personal`, and a tutoring-style response in `study`.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- The "start another project" scenario (3 active projects, 2 overdue follow-ups, pending receivables → MAAYA pushes back with real numbers) works end-to-end.
- A simple factual question does not trigger opposition or an unnecessary critic pass.
- MAAYA Insight only appears when grounded in retrieved evidence, and the evidence is traceable.
- Opposition/Insight are controlled by `ModeConfig`; per-mode tests show work = on, personal = off, study = tutor check
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 5 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 5**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 6 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 5`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 5"`.
7. Run `node scripts/phase-status.mjs --tag 5` (needs a clean working tree) to create the tag `phase-5-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 5 counts as complete only when `node scripts/phase-status.mjs --require 5` passes.
