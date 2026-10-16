# MAAYA — Phase 3: Persistent Memory

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 2`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 3` (marks Phase 3 IN_PROGRESS).
> 4. Create/switch to branch `phase/3-persistent-memory` and work **only on Phase 3**.
>    Commit after every logical step (conventional commits). Do not start Phase 4.

## Objective

Build MAAYA's persistent memory system. This is a core product feature, not "store every
conversation in a vector database." Memory must be structured, inspectable, and owned by the
user.

## Memory Categories

`IDENTITY`, `PREFERENCE`, `FACT`, `DECISION`, `EXPERIENCE`, `FAILURE`, `COMMITMENT`,
`RELATIONSHIP`, `PROJECT`, `FINANCIAL`, `CONVERSATION`.

## Memory Record Shape

```ts
interface Memory {
  id: string;
  type: MemoryType;
  content: string;
  importance: number;
  confidence: number;
  source: string;
  createdAt: Date;
  updatedAt: Date;
  lastAccessedAt: Date;
  expiresAt?: Date;
  relatedEntities: EntityRef[];
  projectRelation?: string;
  personRelation?: string;
  embedding: number[];
}
```

## Required Operations

Creation, retrieval, semantic search, keyword search, metadata filtering, updating,
reinforcement, contradiction detection, confidence updates, decay, expiration, deletion,
inspection, export.

## Memory Ownership (non-negotiable)

*"Your memory belongs to you."* Implement CLI commands now (even if `apps/cli` polish comes
later in Phase 9):

```
maaya memory list
maaya memory search "..."
maaya memory inspect <id>
maaya memory forget <id>
maaya memory export
```

`maaya memory inspect <id>` must answer "why do you remember this?": show what was
remembered, where it came from, when it was created, its confidence, and related context.

Personal data stays local by default. Never silently upload memory to a third-party service —
any external model/provider usage on memory content must be explicit (this connects to the
provider-configuration transparency requirement from Phase 2).

## Deliverables

- `packages/memory`: memory model, PostgreSQL schema + migrations, CRUD + search operations,
  contradiction-detection logic (flag when a new memory conflicts with an existing one of
  equal-or-higher confidence rather than silently overwriting), confidence-decay logic.
- Async extraction hook: when Core produces a response, memory-worthy content should be
  extracted and persisted **asynchronously**, not blocking the response (ties into the
  performance principles in the master context).
- Wire memory retrieval into Phase 1's Core pipeline stub (`Memory Retrieval` and
  `Memory Update` stages become real).
- Basic `maaya memory *` CLI commands.

## Constraints

- Do not implement this as "everything goes in a vector store." Structured fields (type,
  importance, relations) are first-class, not metadata bolted onto embeddings.
- Never dump the full memory table into LLM context — retrieval must be selective (full
  hybrid retrieval logic is Phase 4; for now, basic filtered/top-k retrieval is sufficient).
- Preserve user data — no destructive operations without explicit confirmation
  (`maaya memory forget` should confirm before deleting).

## Additional Requirements (build kit v2)

### Domains (mode isolation)
- Every memory has a `domain`: `work | personal | study | global`. On write, the domain comes from the session mode. `global` is used only for identity and preferences that apply everywhere, or when the user explicitly asks. Domain is part of the schema, indexes and every search filter.
- Personal-mode write policy: store only when the user explicitly asks ("remember this") or the extracted importance exceeds a configurable threshold. Do not store casual chatter. The policy is read from `ModeConfig`.

### Corrections ("that's wrong")
- Add `maaya memory correct <id> "<new text>"` and a conversational equivalent. A correction updates the memory, records a **correction event** (old value, new value, time, reason), lowers the confidence of other memories that came from the same `source` (bounded and configurable), and shows the user what changed. It never silently deletes anything, and the audit trail keeps the original.

### Migrations and usage storage
- Every migration has an `up` **and** a `down`. Provide `maaya db migrate`, `maaya db rollback` and `maaya db status` (or equivalent npm scripts at minimum).
- Add the `usage_records` table and the PostgreSQL `UsageRecorder` implementation promised in Phase 2.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- A fact stated in conversation (e.g. "I prefer PostgreSQL for transactional applications") is stored, retrievable via `maaya memory search`, and influences a later relevant response.
- `maaya memory inspect <id>` gives a complete, honest provenance answer.
- `maaya memory export` produces a portable file the user could take elsewhere.
- Memories carry `domain` (`work|personal|study|global`), set from the session mode, with an index and filter support (test)
- Personal-mode write policy is enforced: casual chatter is not stored, explicit "remember" is (test)
- Correction flow works: updates the memory, writes a correction event, lowers same-source confidence, never deletes silently (test)
- Every migration has a working `down`; migrate → rollback → migrate was run successfully on the Docker database
- `usage_records` table exists and the PostgreSQL `UsageRecorder` persists records (test)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 3 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 3**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 4 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 3`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 3"`.
7. Run `node scripts/phase-status.mjs --tag 3` (needs a clean working tree) to create the tag `phase-3-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 3 counts as complete only when `node scripts/phase-status.mjs --require 3` passes.
