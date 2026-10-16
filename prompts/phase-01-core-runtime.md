# MAAYA — Phase 1: Core Runtime & Agent Lifecycle Skeleton

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 0`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 1` (marks Phase 1 IN_PROGRESS).
> 4. Create/switch to branch `phase/1-core-runtime` and work **only on Phase 1**.
>    Commit after every logical step (conventional commits). Do not start Phase 2.

## Objective

Implement `MAAYA Core` — the single reasoning/response pipeline shared by every interface
(text now, voice later). Never build a separate "voice agent" or a separate "CLI agent"; both
must call into the same Core.

## Shared-Core Requirement

```
Voice:  Microphone → STT → Normalized User Message → MAAYA Core → Response → TTS → Speaker
Text:   CLI/UI      →       Normalized User Message → MAAYA Core → Response →      CLI/UI
```

Both paths must share: session, memory, context, reasoning, tools, permissions, business
entities, conversation history, and agent state. Design the Core's public interface now so
Phase 10 (voice) needs zero changes to Core internals — only a new input/output adapter.

## Agent Lifecycle Skeleton

Implement the full pipeline shape, even if most stages are no-ops or trivial in this phase:

```
User Input
 → Input Normalization
 → Intent / Complexity Router
 → Memory Retrieval        (stub — real impl in Phase 3/4)
 → Context Builder
 → Reasoning                (single model call for now — provider abstraction in Phase 2)
 → Plan
 → Tool Selection            (stub — real impl in Phase 7)
 → Permission Check          (stub — real impl in Phase 7)
 → Tool Execution             (stub)
 → Observation
 → Optional Critic            (stub, conditional — real impl in Phase 5)
 → Final Response
 → Memory Update             (stub — real impl in Phase 3)
```

**Do not blindly execute every stage for every request** — the Router should be able to
short-circuit simple requests straight to a single model call and response, matching the
"Simple request" path in the master context's performance philosophy. Build this
short-circuit now so it's not a later refactor.

## Deliverables

- `packages/core`: session management, normalized message type, pipeline orchestrator with
  the stages above as composable, individually testable functions/classes.
- `packages/agent`: router (simple vs complex classification — can start as a cheap heuristic
  or a fast/cheap model call), pipeline stage interfaces.
- `apps/cli`: wire up `maaya chat` (interactive loop) and `maaya ask "..."` (single-shot) to
  Core. Plain output is fine — polish comes in Phase 9.
- Streaming: Core should support streaming responses token-by-token from the underlying model
  call and expose that stream to the interface layer.

## Constraints

- No memory persistence, no real tools, no real permissions yet — stub these with clear
  extension points (interfaces) so later phases implement without touching Core's shape.
- Do not hard-code a specific LLM SDK call inside Core — call through a placeholder
  `ModelProvider`-shaped interface even before Phase 2 formalizes it, so Phase 2 is a
  drop-in.
- Keep modules focused; avoid circular dependencies between `core`, `agent`, and `apps/cli`.

## Additional Requirements (build kit v2)

### Modes in the Core (foundation only — behaviour comes in Phase 8)
- `Session` carries a `mode`: `work | personal | study`. The default comes from config and can be overridden with `maaya chat --mode <mode>`. Add `Core.setMode(sessionId, mode)` so a mode can change mid-session; changing it emits an event and is recorded in session state.
- The mode flows through the whole pipeline: it is part of the normalized message and of the context passed to every stage (Router, Context Builder, Memory Retrieval, Reasoning, Critic, Permission Check).
- Add a data-driven `ModeConfig` registry (name, tone overlay, feature flags such as `opposition`, `insight`, `proactive`, `memoryWritePolicy`, allowed tool groups). Ship defaults for the three modes exactly as described in the master context. All mode behaviour in this phase is a **stub** driven by this config; Phase 8 makes it real.
- Adding a fourth mode later must require config only, not changes to Core logic.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- `maaya chat` and `maaya ask` work end-to-end against a single hard-coded/test model call, streaming output to the terminal.
- Pipeline stages are visible, separately testable units, not one monolithic function.
- Simple-request short-circuit is demonstrable (skips planning/critic stages).
- Session and pipeline context carry `mode`; a test proves the mode reaches every stage
- Switching mode mid-session works through `Core.setMode` and is covered by a test
- `ModeConfig` registry exists with the three default modes and is data-driven
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 1 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 1**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 2 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 1`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 1"`.
7. Run `node scripts/phase-status.mjs --tag 1` (needs a clean working tree) to create the tag `phase-1-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 1 counts as complete only when `node scripts/phase-status.mjs --require 1` passes.
