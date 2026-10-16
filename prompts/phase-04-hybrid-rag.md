# MAAYA — Phase 4: Hybrid RAG

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 3`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 4` (marks Phase 4 IN_PROGRESS).
> 4. Create/switch to branch `phase/4-hybrid-rag` and work **only on Phase 4**.
>    Commit after every logical step (conventional commits). Do not start Phase 5.

## Objective

Build the retrieval layer across MAAYA's distinct knowledge sources. RAG is a retrieval
mechanism — it is **not** the memory system built in Phase 3; it sits alongside/above it.

## Source Separation (keep these distinct, don't collapse into one table)

- **Structured memory** — people, projects, tasks, commitments, payments, decisions,
  preferences (from Phase 3 + Phase 6 business entities)
- **Semantic memory** — experiences, historical context, fuzzy knowledge (Phase 3's
  `EXPERIENCE`/`FAILURE`/etc. memory types)
- **Conversation history** — raw interaction history
- **Knowledge base** — external documents, codebases, PDFs, notes, documentation,
  repositories the user has ingested

## Database

PostgreSQL as primary store, pgvector for semantic retrieval. Redis only if a concrete,
measured need appears (caching hot retrieval results, for example) — do not add it
speculatively. Everything must work against local PostgreSQL with zero cloud dependency.

## Hybrid Retrieval

Combine, per query:

- vector similarity (pgvector)
- keyword search (Postgres full-text search is sufficient — no need for a separate search
  engine)
- metadata filtering (type, project, person, time range)
- temporal relevance (recency weighting)
- entity relevance (is this memory linked to the person/project in the current context?)
- project relevance

**Retrieve only relevant context — never send the entire memory database to the LLM.** Cap
retrieval to a token/result budget and rank by combined relevance score.

## Deliverables

- `packages/rag`: retrieval interface (`retrieve(query, filters) -> RankedContext[]`),
  implementations for each retrieval signal above, a combiner/ranker that merges them.
- Knowledge base ingestion path: a basic pipeline to chunk + embed a document/file into
  pgvector so it's retrievable (full-featured ingestion tooling can come later; the mechanism
  must exist now).
- Wire real retrieval into Core's `Context Builder` stage (replacing Phase 3's basic
  top-k stub with the full hybrid ranker).
- Connection pooling for Postgres access (performance principle from master context).

## Constraints

- Do not build a separate microservice for retrieval — this is a library used in-process by
  Core.
- Do not conflate "knowledge base" documents with personal memory — keep provenance clear so
  `maaya memory inspect` (Phase 3) still gives honest answers.
- Retrieval must be fast enough not to visibly stall a simple-request short-circuit from
  Phase 1 — only invoke full hybrid retrieval on the complex-request path.

## Additional Requirements (build kit v2)

### Mode-scoped retrieval
- Every retrieval API takes an explicit `domains` argument. The default is `[sessionMode, 'global']`. Documents, chunks and conversation history carry a `domain` too; ingested study notes belong to the `study` domain, business documents to `work`.
- Reading across modes needs an explicit user action. The result metadata must record `crossMode: true` plus which domains were read so the UI can display it. Silent cross-mode retrieval is a bug.
- Add tests that seed memories/documents in each domain and prove a `personal` session can never retrieve `work` items (and vice versa), and that the explicit cross-mode path works and is flagged.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- Asking about a previously ingested document or a previously stored memory retrieves the right context via the hybrid ranker, not a full-table scan.
- Retrieval respects a context budget and never exceeds it.
- Structured, semantic, conversation, and knowledge-base sources are each independently queryable and jointly rankable.
- Retrieval filters by domain with default `[mode, global]`; cross-mode reads need an explicit flag and are marked in result metadata
- Leakage tests pass: seeded `work` data never appears in a `personal` or `study` retrieval and vice versa
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 4 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 4**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 5 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 4`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 4"`.
7. Run `node scripts/phase-status.mjs --tag 4` (needs a clean working tree) to create the tag `phase-4-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 4 counts as complete only when `node scripts/phase-status.mjs --require 4` passes.
