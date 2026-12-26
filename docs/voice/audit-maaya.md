# MAAYA Codebase Audit (Step 01)

Audited at commit `1535205` on branch `phase/11-proactive-intelligence` (177 commits).

## 1. Package & Entry Point Map

| Package | Path | Responsibility | Status |
|---------|------|----------------|--------|
| `@maaya/config` | `packages/config` | `.env` loading, default mode config | Working |
| `@maaya/core` | `packages/core` | `MaayaCore`, `SessionManager`, `ModeRegistry`, 11-stage pipeline | Working |
| `@maaya/models` | `packages/models` | `ModelProviderRegistry` (`ollama`, `groq`, `openrouter`, `lmstudio`, `sarvam`, `mock`) | Working |
| `@maaya/memory` | `packages/memory` | PostgreSQL + pgvector `MemoryRepository`, migrations, corrections, digest | Working (requires Postgres on `:5434`) |
| `@maaya/rag` | `packages/rag` | `DocumentIngestionPipeline`, `HybridRetriever` | Working |
| `@maaya/agent` | `packages/agent` | `AgentRouter`, `AgentReasoningStage`, opposition & tutor check | Working |
| `@maaya/business` | `packages/business` | `BusinessContextService`, clients, projects, commitments, finances | Working |
| `@maaya/security` | `packages/security` | `PermissionEngine`, hard floors (`delete_file`), mode narrowing, `ToolAuditLogger` | Working |
| `@maaya/tools` | `packages/tools` | `createDefaultToolRegistry` (filesystem, terminal, git, memory) | Working |
| `@maaya/capture` | `packages/capture` | `InboxRepository`, `InboxTriageEngine`, `InboxFiler` | Working |
| `@maaya/study` | `packages/study` | `StudySubjectRepository`, `StudyCardRepository`, `StudyTutor`, `StudyQuizEngine` | Working |
| `@maaya/obsidian` | `packages/obsidian` | `ObsidianSyncManager`, `ObsidianExporter` | Working |
| `@maaya/monitoring` | `packages/monitoring` | `ProactiveEngine`, 5 detection rules, `NotificationDispatcher`, `WeeklyDigestScheduler` | Working |
| `@maaya/voice` | `packages/voice` | `VoiceSessionAdapter`, `NativeAudioRecorder`, `Sarvam`, `Kokoro`, `FasterWhisper`, `NativeOs`, VAD, chunker, interruption | Working |
| `apps/cli` | `apps/cli/src/index.ts` | Commander CLI (`chat`, `ask`, `today`, `status`, `decisions`, `reason`, `doctor`, `voice`, `memory`, `db`, `proactive`, etc.) | Working |

## 2. Exact Core Entry Points for Voice & Control

Voice and computer-control adapters MUST call `MaayaCore` directly (never spawn a second agent):
- **Single turn:** `core.handleMessage(rawInput, sessionId, requestedMode, operationalMetrics, initialToolCalls)` in `packages/core/src/core.ts`
- **Streaming turn (primary for voice):** `core.handleMessageStream(rawInput, sessionId, requestedMode, operationalMetrics, initialToolCalls)` in `packages/core/src/core.ts`
- **Session management:** `core.createSession(mode, id)`, `core.getSession(sessionId)`, `core.setMode(sessionId, mode)`, `core.recordSessionTurn(...)`
- **Permission gating:** `permissionEngine.evaluate(req)` and `permissionEngine.requestPermission(req)` in `packages/security/src/engine.ts`

## 3. Verification Baseline

- `node scripts/phase-status.mjs`: Phases 0–11 COMPLETE; Phases 12–14 NOT_STARTED.
- `npm run build`: PASS (exit 0, all 15 `tsconfig.json` projects compiled cleanly).
- `npm run typecheck`: PASS (`tsc --noEmit`, exit 0).
- `npm run lint`: PASS (`node scripts/lint.mjs`, 0 issues).
- `npm test`: All non-DB unit suites (Local Voice, Phase 1 Core, Sarvam, Phase 10 non-DB tests) PASS; DB-backed suites (Phases 3, 4, 6, 7, 8, and 2 DB-backed tests in Phase 10) require PostgreSQL running on `127.0.0.1:5434` (`ECONNREFUSED` when Docker Postgres is stopped).

## 4. Stubs & Gaps Identified (Severity-Ranked)

1. **HIGH — Missing Computer Control & Screen Capture:** No `ComputerController`, no line-command grammar, no Windows UIA/SendInput execution, no change-gated screen capture, no Guide overlay.
2. **HIGH — Missing Computer-Use Safety Gate & Global Killswitch:** `PermissionEngine` covers CLI tools but lacks Freefall's computer-action safety gate (send/delete/pay/credentials/terminal/system-items), Esc-twice killswitch, prompt-injection screen-text defense, password-field blocking, and egress consent gate.
3. **HIGH — Missing Fast Decision Model, Streaming Planner Loop & Live Duplex Mode:** No typed `Decider` (`is_for_me`, `is_done`, `is_risky`, `is_stale`), no line-by-line streaming planner loop, no `TaskQueue`/`Routines`, no full-duplex Live mode.
4. **MEDIUM — Missing Providers & Demo Mode:** `packages/models` lacks Anthropic, Gemini, Gemini Computer Use, OpenAI Responses, DeepSeek, Vercel, model catalog/picker, and keyless Demo provider.
5. **MEDIUM — Missing Local Brain WS Server, MCP Server, Telemetry/Replay/Bench & Companion UI:** CLI commands `setup`, `backup`, `restore`, `export`, `costs` are currently stubs in `apps/cli/src/commands/stubs.ts`.
6. **LOW — Voice Enhancements:** Push-to-talk key-hold, ISO 639-1 language selection, loopback-strict Whisper local STT, checksum-verified model download, and echo-suppression hardening need to be added to `packages/voice`.
