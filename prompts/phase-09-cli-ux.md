# MAAYA — Phase 9: CLI Product Experience

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 8`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 9` (marks Phase 9 IN_PROGRESS).
> 4. Create/switch to branch `phase/9-cli-ux` and work **only on Phase 9**.
>    Commit after every logical step (conventional commits). Do not start Phase 10.

## Objective

Turn the functional CLI from earlier phases into a premium native command-center experience.
MAAYA is not a web app and not a basic REPL — this phase is where it stops looking like a
prototype.

## Commands (finalize/polish all of these)

```
maaya chat
maaya ask "..."
maaya today
maaya clients
maaya projects
maaya money
maaya memory
maaya decisions
maaya commitments
maaya setup      (stub now, full implementation in Phase 14)
maaya doctor     (stub now, full implementation in Phase 14)
maaya voice      (stub now, full implementation in Phase 10)
```

## Visual Direction

Target something like:

```
╭────────────────────────────────────────────────────────╮
│ MAAYA                                                   │
│ Personal Intelligence System                            │
╰────────────────────────────────────────────────────────╯

  ● ONLINE

  TODAY

  ! Client A payment      ₹25,000     OVERDUE
  ! POS inventory                      BLOCKING
  → Send APK to Client B               DUE TODAY
  → Call Client A                      10:30

────────────────────────────────────────────────────────

  > What should I focus on?
```

Use clean typography, clear hierarchy, restrained color, subtle animation, streaming
responses, keyboard navigation where it makes sense, clear status indicators, readable error
messages, and command completion where appropriate.

**Avoid:** excessive gradients, cyberpunk visuals, giant "AI orb" motifs, unnecessary
animation, overloaded cards, fake futuristic chrome.

## `maaya today`

Should synthesize Phase 5's reasoning + Phase 6's business entities into the prioritized
briefing shown above — pull overdue receivables, blocking tasks, and due-today commitments,
ranked by MAAYA's own judgment, not just a flat list sorted by date.

## Personality in Text

Apply the master context's personality guidance to every response surface: no "I am an AI
language model," no repeating the question back, no filler disclaimers. MAAYA Insight
(Phase 5) should render as a visually distinct block, not blended into normal prose.

## Deliverables

- `apps/cli`: full command set wired to Core/business/memory/tools from prior phases, a
  chosen TUI/CLI rendering approach (evaluate libraries for cross-platform terminal support
  before committing), streaming response rendering, confirmation-prompt rendering for
  Phase 7's `ASK` flows.
- Consistent visual system (colors, spacing, status glyphs) defined once and reused across
  commands, not redefined per command.
- Readable, actionable error states (e.g. DB unreachable, model provider unconfigured) —
  these will be reused by `maaya doctor` in Phase 14.

## Constraints

- Don't introduce a browser-based dashboard — this is the native product.
- Don't let visual polish regress functionality from earlier phases (streaming, confirmation
  flows, memory commands must keep working).
- Keep the rendering layer separate from Core so Phase 10 (voice) and any future desktop app
  can reuse Core without inheriting CLI-specific rendering code.

## Additional Requirements (build kit v2)

### New command surface (register everything now)
Implemented in earlier phases: `maaya mode`, `maaya note`, `maaya inbox`, `maaya review`, `maaya study …`, `maaya obsidian …`, `maaya memory correct`, `maaya db …`. Commands whose features arrive in Phase 12 (`maaya backup`, `maaya restore`, `maaya export`, `maaya costs`, `maaya review week|month`) are registered now with a clear "available after Phase 12" message and replaced when Phase 12 lands.

- Show the **current mode** in the prompt and in `maaya status`. Inside chat, `/mode work|personal|study` switches mode. The indicator is subtle, not decorative.
- `maaya today` is mode-aware (work = business briefing; study = due flashcards and plan; personal = light).
- Help, completion and error styling are consistent across all of the above.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- `maaya today` produces a genuinely prioritized, evidence-backed briefing, not a generic task dump.
- All listed commands run without crashing and follow one consistent visual language.
- A new user can navigate the CLI without a manual, based on clarity of the interface alone.
- Current mode is visible in the prompt and `maaya status`; `/mode` switches mode inside chat
- All v2 commands are registered; Phase-12 commands print a clear placeholder message
- `maaya today` behaves differently per mode (test or recorded manual run)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 9 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 9**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 10 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 9`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 9"`.
7. Run `node scripts/phase-status.mjs --tag 9` (needs a clean working tree) to create the tag `phase-9-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 9 counts as complete only when `node scripts/phase-status.mjs --require 9` passes.
