# MAAYA — Phase 10: Voice

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 9`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 10` (marks Phase 10 IN_PROGRESS).
> 4. Create/switch to branch `phase/10-voice` and work **only on Phase 10**.
>    Commit after every logical step (conventional commits). Do not start Phase 11.

## Objective

Add voice as a first-class, equal interface to text — not a bolt-on demo. Voice must reuse
MAAYA Core exactly as built in Phases 1–9, through a new input/output adapter only.

## Architecture

```
Microphone → STT → Normalized User Message → MAAYA Core → Response → TTS → Speaker
```

Voice and text share: session, memory, context, reasoning, tools, permissions, business
entities, conversation history, and agent state. If implementing this requires changing
Core's shape, that's a signal the Phase 1 abstraction wasn't clean enough — fix the
abstraction, don't fork the agent.

## Voice Provider Abstraction

```ts
interface VoiceProvider {
  stt: SpeechToText;
  tts: TextToSpeech;
}
```

Do not hard-code a specific STT/TTS vendor. Provider adapters must be replaceable without
touching Core, mirroring Phase 2's `ModelProvider` pattern. Support streaming TTS where the
provider allows it — MAAYA should begin speaking as soon as practical rather than waiting for
the full response to generate.

## Default Voice

Female voice by default, configurable.

## Conversational Quality

Target interruption-aware interaction where technically feasible — e.g.:

> User: "Maaya, what should I focus on today?"
> MAAYA: "You have three things I'd prioritize. First, call Client A because ₹25,000 is
> overdue..."
> User (interrupting): "Wait, Client B is actually due tomorrow."
> MAAYA should recognize the correction, update the relevant commitment (Phase 6) via memory
> update (Phase 3), and continue naturally.

Prioritize low perceived latency over raw throughput — this is a repeated theme from the
master context's performance principles, and it matters most here.

## Voice Security (hard requirement)

Voice confidence is never authorization. High-risk actions still go through Phase 7's
permission engine exactly as in text mode. Example:

> User: "Maaya, delete that folder."
> MAAYA (voice): "I need your confirmation before deleting the folder."
> (Equivalent CLI-style confirmation must also be representable if the user is in a mixed
> voice+text session.)

## Deliverables

- `packages/voice`: `VoiceProvider` interface, at least one real STT adapter and one real TTS
  adapter (choose based on cross-platform feasibility and licensing — document the choice).
- `apps/cli` `maaya voice` command: starts a voice session against the same Core session as
  `maaya chat`.
- Session continuity: a conversation started via `maaya chat` can continue via `maaya voice`
  and vice versa, sharing session/memory/context per the shared-Core requirement.
- Interruption handling: at minimum, detect a new utterance while TTS is speaking, stop
  playback, and route the new utterance through Core as a correction/continuation.
- Voice-path enforcement of Phase 7's confirmation flow for `ASK`/`ALWAYS ASK` actions.

## Constraints

- Do not build a separate "voice agent" — if you find yourself duplicating reasoning logic
  for the voice path, stop and route through Core instead.
- Microphone access, audio playback, and any native audio dependencies must be handled
  cross-platform (Windows/Linux/macOS) — flag and document any platform-specific limitations.
- Do not let voice bypass permission checks under any framing of "the user said it out loud."

## Additional Requirements (build kit v2)

### Mode awareness and capture by voice
- A voice session carries the mode like any other session. A spoken command such as "Maaya, switch to study mode" changes it, and MAAYA confirms aloud.
- "Maaya, note that …" goes through the **same** quick-capture inbox path as `maaya note` (Phase 8); it must not create a second code path.
- Personal-mode voice is more informal; work-mode voice stays concise and evidence-led.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- A full "what should I focus on today" → prioritized voice briefing → spoken correction → updated commitment loop works end-to-end.
- A destructive voice command still requires explicit confirmation.
- Switching from text to voice mid-conversation preserves context.
- Spoken mode switching works and is confirmed aloud
- Voice note capture reuses the Phase 8 inbox path (test shows one shared code path)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 10 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 10**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 11 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 10`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 10"`.
7. Run `node scripts/phase-status.mjs --tag 10` (needs a clean working tree) to create the tag `phase-10-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 10 counts as complete only when `node scripts/phase-status.mjs --require 10` passes.
