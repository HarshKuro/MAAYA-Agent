# MAAYA — Phase 2: Model Provider Abstraction

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 1`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 2` (marks Phase 2 IN_PROGRESS).
> 4. Create/switch to branch `phase/2-model-provider` and work **only on Phase 2**.
>    Commit after every logical step (conventional commits). Do not start Phase 3.

## Objective

Replace Phase 1's placeholder model call with a real, swappable `ModelProvider` abstraction.
MAAYA Core must never be hard-coded around one LLM provider.

## Interface

```ts
interface ModelProvider {
  chat(request: ChatRequest): Promise<ChatResponse>;
  stream(request: ChatRequest): AsyncIterable<ChatStreamChunk>;
  embed(input: string | string[]): Promise<number[][]>;
}
```

Adapt this shape as needed after inspecting real SDKs, but keep `chat`, `stream`, and `embed`
as the stable contract Core depends on.

## Required Adapters (initial set)

- OpenRouter
- Ollama (local)
- LM Studio (local)
- Generic OpenAI-compatible endpoint

Design so a future provider is a new adapter file, not a Core change.

## Configuration

- Model provider and model selection must be configurable (config file / env vars, wired
  into `maaya setup` in Phase 14, but the config schema should exist now).
- Support per-task model selection where useful (e.g. a cheap/fast model for the router, a
  stronger model for reasoning) — expose this as configuration, not a hard-coded split.
- Never silently send data to an external provider the user hasn't configured. If a
  cloud-based provider is selected, this must be an explicit, visible choice at setup time.

## Deliverables

- `packages/models`: `ModelProvider` interface, adapter implementations for the four
  providers above, a factory/registry that resolves the configured provider at runtime.
- Streaming support wired all the way through to `packages/core`'s existing stream output
  from Phase 1.
- Embedding support (`embed`) even though nothing consumes it yet — Phase 4 (RAG) needs it.
- Config schema + validation (fail with a clear, actionable error if misconfigured — this
  feeds `maaya doctor` in Phase 14).

## Constraints

- Do not couple Core to any single SDK's request/response shape — Core only sees
  `ChatRequest`/`ChatResponse`/`ChatStreamChunk`.
- Handle provider errors gracefully (timeouts, rate limits, malformed responses) — never let
  a provider failure crash the CLI; surface a readable error.
- Local providers (Ollama, LM Studio) must work with zero cloud dependency, satisfying the
  "no cloud required" constraint from the master context.

## Additional Requirements (build kit v2)

### Usage tracking (needed for cost reporting later)
- Every model call (chat **and** embeddings) produces a `UsageRecord`: provider, model, input tokens, output tokens, whether the counts are provider-reported or `estimated`, latency, task type, mode, session id, timestamp, and cost (nullable when the price is unknown).
- Record through a `UsageRecorder` interface. In this phase ship a console/in-memory implementation; the PostgreSQL implementation arrives with the schema in Phase 3 and reporting in Phase 12.
- Local models record token counts with cost 0.
- Prices live in a **user-editable pricing table in config**, never as hard-coded constants in code, because provider prices change. Unknown model → cost is `null`, not a guess.

### Local-only (offline) profile
- Add a config setting such as `network.mode = "local-only"`. When set, chat and embeddings may use only local providers (Ollama, LM Studio, local OpenAI-compatible endpoints). Any attempt to reach a cloud provider fails fast with a clear error that names the setting. Cover this with a test.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- Switching the configured provider (e.g. Ollama → OpenRouter) requires only a config change, no code change.
- `maaya chat`/`maaya ask` work against at least two different adapters in testing.
- Streaming and embedding both function through the abstraction.
- `UsageRecord` is produced for chat and embedding calls through a `UsageRecorder` interface (test shows token counts, latency, provider and mode recorded)
- Pricing is read from user-editable config; an unknown model yields `null` cost (test)
- Local-only profile blocks cloud providers with a clear error (test)
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 2 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 2**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 3 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 2`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 2"`.
7. Run `node scripts/phase-status.mjs --tag 2` (needs a clean working tree) to create the tag `phase-2-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 2 counts as complete only when `node scripts/phase-status.mjs --require 2` passes.
