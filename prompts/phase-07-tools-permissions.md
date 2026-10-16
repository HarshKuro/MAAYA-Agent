# MAAYA — Phase 7: Tools & Permissions

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 6`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 7` (marks Phase 7 IN_PROGRESS).
> 4. Create/switch to branch `phase/7-tools-permissions` and work **only on Phase 7**.
>    Commit after every logical step (conventional commits). Do not start Phase 8.

## Objective

Let MAAYA act, safely. Build the extensible tool system and the permission engine that gates
every tool execution. This activates the real `Tool Selection → Permission Check → Tool
Execution → Observation` stages stubbed in Phase 1.

## Tool Interface

```ts
interface MaayaTool {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  permissions: PermissionClass[];
  riskLevel: 'low' | 'medium' | 'high';
  execute(input: unknown, ctx: ExecutionContext): Promise<ToolResult>;
}
```

## Initial Tools

- filesystem (read/write)
- terminal (execute)
- git
- memory (read/write access to Phase 3's memory system, exposed as a tool for agent-driven
  recall/update where useful)

Design the registry so future integrations (GitHub, Gmail, Google Calendar, Notion, Slack,
WhatsApp, Jira, browser/web, community plugins) are new tool implementations, not Core
changes — this also lays groundwork for Phase 14's plugin ecosystem.

## Permission Classes

`READ`, `WRITE`, `EXECUTE`, `NETWORK`, `DELETE`, `FINANCIAL`, `COMMUNICATION`.

## Permission Policy (defaults — must be user-configurable)

```
filesystem.read     AUTO
filesystem.write    ASK
terminal.execute    ASK
git.status          AUTO
git.push            ASK
send_email          ASK
delete_file         ALWAYS ASK
```

Never give the LLM unrestricted system access. The permission engine sits between tool
selection and execution and cannot be bypassed by the model's own output.

## Audit Logging

Every tool execution generates an audit record: timestamp, tool, arguments, permission
class, user approval (granted/denied/auto), result, error if any. Store durably (Postgres),
queryable via a future `maaya` command (Phase 9/14).

## Deliverables

- `packages/tools`: `MaayaTool` interface, tool registry, the four initial tool
  implementations, cross-platform-safe filesystem/terminal execution (no hard-coded paths or
  Linux-only shell assumptions).
- `packages/security`: permission engine (policy resolution: AUTO/ASK/ALWAYS ASK), audit log
  writer, secrets handling (never place API keys/secrets directly into model context).
- Confirmation flow: for `ASK`/`ALWAYS ASK` actions, Core must pause execution and surface a
  clear confirmation prompt to whichever interface is active (CLI now, voice in Phase 10) —
  design this now so Phase 10 doesn't need a new mechanism, just a new adapter.
- Wire real execution into Core's `Tool Selection → Permission Check → Tool Execution →
  Observation` stages.

## Constraints

- No tool executes without passing through the permission engine, no exceptions.
- Destructive operations (`delete_file`, etc.) are `ALWAYS ASK` and cannot be reconfigured to
  `AUTO` by policy — this is a hard floor, not a default.
- Never expose secrets (API keys, tokens) to the model unless the tool call strictly requires
  it, and never log them in plaintext in the audit trail.

## Additional Requirements (build kit v2)

### Mode-aware permissions
- Each mode in `ModeConfig` declares allowed tool groups. Modes can only **narrow** permissions; they never widen the hard floors.
- Defaults: `work` — all tools subject to the normal policy; `personal` — business-entity tools DENIED, everything else per the normal policy; `study` — `terminal.execute` DENIED, filesystem access limited to configured study folders.
- The audit log records the active mode for every tool call. Add tests for each default.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- A request that requires `filesystem.write` pauses for confirmation before writing.
- A request that only needs `filesystem.read`/`git.status` completes without interrupting the user.
- Every tool call, approved or denied, has a corresponding audit record.
- Mode-aware permission defaults implemented and tested (personal denies business tools; study denies terminal execution)
- Audit log entries include the active mode
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 7 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 7**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 8 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 7`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 7"`.
7. Run `node scripts/phase-status.mjs --tag 7` (needs a clean working tree) to create the tag `phase-7-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 7 counts as complete only when `node scripts/phase-status.mjs --require 7` passes.
