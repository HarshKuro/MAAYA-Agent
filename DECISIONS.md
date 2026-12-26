# MAAYA — Decision Log

Append-only. Every non-obvious decision gets an entry: what was decided, why, alternatives rejected, and the phase.
Agents must read this file at the start of every session and must not silently reverse a recorded decision —
to change one, add a new entry that supersedes it.

Format:

```
## D-NNN — Title
- Date: YYYY-MM-DD   - Phase: N   - Status: accepted | superseded by D-NNN
- Decision: ...
- Why: ...
- Alternatives considered: ...
```

---

## D-001 — Docker for infrastructure only
- Date: kit creation   - Phase: 0   - Status: accepted
- Decision: PostgreSQL 16 + pgvector (and optionally Ollama) run in Docker via `docker-compose.yml`. The MAAYA CLI runs on the host.
- Why: reproducible setup for contributors; the filesystem tool, terminal tool and microphone need real host access.
- Alternatives considered: fully containerised app (breaks host tools/audio); local-only PostgreSQL (still supported through `DATABASE_URL`).

## D-002 — Database port and credentials
- Date: kit creation   - Phase: 0   - Status: accepted
- Decision: compose Postgres binds to `127.0.0.1:${POSTGRES_PORT:-5433}`; credentials only in `.env`. A locally installed PostgreSQL on 5432 can be used instead by changing only `DATABASE_URL`.
- Why: avoid clashing with an existing local PostgreSQL; never commit secrets.

## D-003 — Three modes: work, personal, study
- Date: kit creation   - Phase: 1, 8   - Status: accepted
- Decision: sessions carry a mode. Memories carry a domain (`work | personal | study | global`). Retrieval is mode-scoped by default; crossing modes requires an explicit, visible flag.
- Why: work data must never leak into personal chat; each mode has different personality, features and permissions.

## D-004 — Obsidian integration is a one-way export
- Date: kit creation   - Phase: 8   - Status: accepted
- Decision: PostgreSQL stays the source of truth. MAAYA writes markdown into `<vault>/MAAYA/` only. Edits made inside the vault are not synced back (drift is detected and reported).
- Why: avoids two-way conflict resolution; keeps memory correctness in one place.

## D-005 — No web dashboard
- Date: kit creation   - Phase: n/a   - Status: accepted
- Decision: the CLI (plus voice) is the product. A web dashboard is explicitly out of scope and is not to be built.
- Why: native-first principle from the master context; scope control.

## D-006 — Phase completion is verified, not assumed
- Date: kit creation   - Phase: all   - Status: accepted
- Decision: `PROGRESS.md` + `scripts/phase-status.mjs` + git tags `phase-N-complete` define completion. See master context.
- Why: every session starts with no memory; the repo must say what is done.

## D-007 — Host PostgreSQL port 5434 selected due to 5433 conflict
- Date: 2026-10-16   - Phase: 0   - Status: accepted
- Decision: compose Postgres binds to host port `5434` (via `.env` `POSTGRES_PORT=5434`) because host port `5433` is already allocated to an existing local container (`yacht-platform-postgres-1`).
- Why: avoids port collision and preserves existing services without disruption.
- Alternatives considered: killing existing container on 5433 (rejected to prevent data loss/disruption on user system).

## D-008 — Composable stage architecture with short-circuit router
- Date: 2026-10-16   - Phase: 1   - Status: accepted
- Decision: Core runtime uses a pipeline context carrying mode and executed stage logs. Simple requests bypass planning and critic stages via the RouterStage heuristic, and streaming yields token chunks asynchronously.
- Why: satisfies fast-path TTFT requirements for simple conversational requests while allowing complex requests to trigger the full reasoning/critic pipeline.
- Alternatives considered: single monolithic handler function (rejected to enable unit-testing individual stages).

## D-009 — Model Provider Abstraction with Unified Streaming, Usage Metering, and Local-Only Enforcement
- Date: 2026-10-18   - Phase: 2   - Status: accepted
- Decision: `packages/models` provides a swappable `ModelProvider` contract (`chat`, `stream`, `embed`) decoupling Core from vendor SDKs. It includes adapters for Ollama, LM Studio, Groq, OpenRouter, OpenAI-compatible APIs, and Mock. Every call produces a `UsageRecord` with token counts, latency, mode, and cost. `CostCalculator` evaluates costs from a user-editable pricing table ($0 for local, `null` for unknown models). A `local-only` network profile strictly blocks cloud endpoints.
- Why: Satisfies the zero-cloud-lock-in constraint while supporting high-speed cloud providers (like Groq) when configured. Ensures cost transparency and local privacy.
## D-010 — Domain-Scoped Persistent Memory with Provenance, Audit Trails, and Non-Destructive Corrections
- Date: 2026-10-18   - Phase: 3   - Status: accepted
- Decision: Implemented structured persistent memory in `packages/memory` atop PostgreSQL 16 + `pgvector` with reversible migrations (`up`/`down`). Memories are isolated across domains (`work | personal | study | global`) where `global` memories are retrievable across all modes, but domain memories never leak across boundaries. Personal mode strictly filters writes (only explicit requests or high-importance items are stored; casual chatter is discarded). Corrections never silently delete: they preserve the original content in `correction_events`, update the memory, and attenuate the confidence of other memories derived from the same source.
- Why: User data ownership is non-negotiable. Silent overwrites and memory leakage across work and personal contexts destroy user trust.
- Alternatives considered: Using a vector database alone without structured SQL relations and audit tables (rejected because structured fields like type, domain, confidence, and provenance are primary user-owned constructs, not mere vector metadata).

## D-011 — Four-Source Hybrid RAG with Reciprocal Rank Fusion, Mode Scoping, and Context Budgeting
- Date: 2026-10-19   - Phase: 4   - Status: accepted
- Decision: Implemented `packages/rag` with four distinct knowledge sources (`structured_memory`, `semantic_memory`, `conversation`, `knowledge_base`). Retrieval combines dense vector similarity (`pgvector` `<=>`), full-text keyword search (`ts_rank` + `pg_trgm` `similarity`), temporal recency decay (exponential half-life), and entity/project relevance scoring via standard Reciprocal Rank Fusion ($k=60$). Mode-scoped domain isolation defaults to `[sessionMode, 'global']` and strictly blocks unauthorized cross-mode reads unless an explicit `allowCrossMode` flag is passed; cross-mode retrievals are recorded in result metadata (`crossMode: true`, `retrievedDomains: [...]`). Context budgeting caps retrieved context to configured limits without cutting mid-chunk. Only complex requests invoke the full hybrid ranker, preserving simple-request short-circuits. Test concurrency is set to 1 (`--test-concurrency=1`) to avoid DDL deadlocks on shared PostgreSQL database migrations.
- Why: Memory and ingested knowledge bases must never be conflated, cross-mode data leakage (e.g. work into personal) is unacceptable, and LLM context windows must be protected against overflow.
- Alternatives considered: Separate microservice for retrieval (rejected to keep runtime local, lightweight, and in-process); single vector-only retrieval (rejected because exact keyword, temporal, and entity signals are critical for precision and provenance).

## D-012 — Multi-Step Agent Reasoning, Grounded MAAYA Insight, Opposition with Concrete Metrics, and Mode-Aware Policies
- Date: 2026-10-20   - Phase: 5   - Status: accepted
- Decision: Implemented `packages/agent` multi-step reasoning protocol adhering to the MAAYA Loop (`UNDERSTAND → REASON → CHALLENGE → PLAN`). The reasoning pipeline decomposes requests into intent classification, assumption extraction, risk analysis, and uncertainty calibration. Key architectural choices include:
  1. Evidence-Based Opposition: For high-stakes or risky decisions in `work` mode (e.g. "start another project"), MAAYA opposes the proposal citing real operational metrics (e.g. "3 active projects, 2 overdue follow-ups, pending receivables") and challenges weak assumptions, rather than offering vague skepticism.
  2. Grounded MAAYA Insight: Non-obvious patterns (dependency bottlenecks, architectural inconsistencies, overdue debt) are surfaced only when strictly grounded in retrieved evidence from persistent memory or knowledge base, and must include traceable evidence citations (`evidenceCitations`). Ungrounded queries emit zero insight filler.
  3. Mode-Aware Policies:
     - `work`: Opposition is ON, MAAYA Insight is ON, Tutor check is OFF.
     - `personal`: Opposition is OFF (unless explicitly forced), MAAYA Insight is OFF, Tutor check is OFF.
     - `study`: Opposition is OFF (collaborative/pedagogical), MAAYA Insight is OFF, Tutor check is ON (Socratic inquiries, flags unsupported assertions and conceptual misconceptions).
  4. Conditional Critic: The critic pass is invoked only when uncertainty is high (confidence < 0.5) or decisions carry high stakes (financial, deletion, irreversible commitments). Simple factual questions fast-path short-circuit and completely bypass the planner, critic, and opposition.
- Why: MAAYA must act as an opinionated, evidence-driven Chief of Staff in work mode, a respectful companion in personal mode, and a Socratic mentor in study mode. Sycophantic "yes-man" behavior or ungrounded criticism degrades user trust.
- Alternatives considered: Running the full Critic and Planner on every interaction (rejected to preserve low latency on simple conversational queries); generic LLM prompt-based opposition without concrete numbers or evidence citations (rejected because criticism without verified facts is annoying and unhelpful).

## D-013 — Business Operating System: Domain Isolation, Confirmation Step for Ambiguous Financials, Task Dependency Graph, and Status History Audit Trail
- Date: 2026-10-24   - Phase: 6   - Status: accepted
- Decision: Implemented `packages/business` as the operational business domain core for MAAYA:
  1. Strict Domain Isolation: Every business entity (clients, projects, milestones, tasks, requirements, commitments, receivables, payables, invoices) belongs strictly to the `work` domain (`domain = 'work'` database check constraints and `BusinessDomainAccessError` enforcement). Queries in `personal` or `study` sessions are blocked by default.
  2. Natural Language Extraction with Financial Confirmation: NL extraction parses English and Hinglish phrases (e.g. "Rahul ko kal call karna hai aur website ka remaining 15k payment bhi discuss karna hai"). If a financial figure is conversational or ambiguous ("discuss karna hai", "quote", "tentative"), it is flagged with `isFinancialAmbiguous: true` and recorded with `is_confirmed = false` alongside a confirmation prompt, rather than silently booking unconfirmed accounting data.
  3. Task Dependency Graph: Tasks support `blocked_by` dependencies. Any task with unfinished dependencies starts or transitions to `blocked`. When a blocking task is marked `done`, dependent tasks automatically unblock to `todo`. `getBlockingTasks()` identifies active bottlenecks across projects.
  4. Timestamped Status Change History: Every status transition across projects, tasks, milestones, requirements, commitments, and receivables is immutably recorded in `entity_status_history` (`entity_id`, `entity_type`, `old_status`, `new_status`, `reason`, `changed_at`, `actor`), providing audit trails for Phase 12 weekly/monthly reviews.
  5. Operational Metrics Bridge: Live operational counts and sums (`activeProjects`, `overdueFollowUps`, `overdueReceivables`, `blockingTasksCount`) are computed via SQL without requiring LLM inference, directly feeding Phase 5's `AssumptionRiskAnalyzer` and `AgentReasoningStage` to drive concrete opposition and insights.
- Why: Operating agents need accurate, queryable business facts. Unconfirmed financial data corrupts financial posture, while unmonitored dependencies and past-due commitments lead to dropped client balls. Keeping business queries fast and plain SQL ensures responsiveness without LLM token waste.
- Alternatives considered: Building a full double-entry ledger (rejected as excessive scope; MAAYA needs decision-oriented operational summaries, not bookkeeping software); storing dependencies in memory graph only (rejected because persistent relations in PostgreSQL survive restarts and are directly indexable).

## D-014 — Host Tools Architecture, Three-Tier Permission Engine with Hard Floors, Interactive Confirmation Hook, and Durable Redacted Audit Logging
- Date: 2026-10-25   - Phase: 7   - Status: accepted
- Decision: Implemented `packages/security` and `packages/tools` as MAAYA's capability execution and security governance system:
  1. Three-Tier Permission Policy with Non-Negotiable Hard Floors:
     - Operations are classified into `AUTO`, `ASK`, `ALWAYS_ASK`, and `DENIED`.
     - Destructive operations (`delete_file`, `filesystem.delete`, or any tool exposing `DELETE` capability) are governed by an unmodifiable hard floor (`ALWAYS_ASK`). Any attempt to reconfigure hard-floor operations to `AUTO` throws a `SecurityViolation`. Hard floors can never be lowered by policy or model output.
  2. Mode-Aware Capabilities (Narrowing-Only):
     - `personal` mode strictly denies business tools (`business.*`, `clients.*`, `projects.*`, `finance.*`, `commitments.*`) and any `FINANCIAL` capability with `ModePolicyViolation`.
     - `study` mode denies `terminal.execute` and restricts filesystem modifications to designated study folders/notes.
     - `work` mode permits all tools subject to standard policy.
     - Modes can only narrow permissions; they never widen hard floors.
  3. Interactive Confirmation Prompt Flow:
     - The PermissionEngine sits strictly between tool selection and execution and cannot be bypassed. When an operation requires confirmation (`ASK` / `ALWAYS_ASK`), execution pauses and surfaces a rich confirmation prompt (including tool name, risk level, permission classes, active mode, and parameters) via an asynchronous `ConfirmationHandler` hook (implemented in CLI, designed to support Voice in Phase 10 without Core modification).
  4. Durable Audit Trail with Secret Redaction:
     - Every tool execution (whether approved, auto, or denied) writes an immutable record to PostgreSQL `tool_audit_log` with `tool_name`, `arguments`, `permission_classes`, `user_approval`, `status`, `active_mode`, `result`, `error`, `execution_time_ms`, and `created_at`.
     - Raw arguments and results pass through `sanitizeSecrets`, which strips API keys (`sk-`, `ghp_`, Bearer tokens) and credential parameters (`password`, `token`, `secret`) to ensure plaintext secrets are never written to disk or database.
  5. Core Runtime Integration:
     - Wired the 4-stage tool lifecycle (`Tool Selection → Permission Check → Tool Execution → Observation`) into `packages/core`. Tool results are converted into structured observations and injected into the prompt context for model awareness.
- Why: Allowing LLMs unrestricted system access is hazardous. Giving MAAYA tools requires deterministic capability sandboxing, human-in-the-loop gates for side-effects, and complete audit provenance.
- Alternatives considered: Letting the model decide whether to confirm actions (rejected because prompt injection or model hallucination could bypass security); storing audit logs in plain text files (rejected in favor of queryable PostgreSQL records indexable by tool, status, mode, and time).

## D-015 — Operational Mode Specialization, Zero-Model Quick Capture with Offline Resilience, SuperMemo SM-2 Spaced Repetition, and Idempotent Obsidian Vault Sync with Drift Protection
- Date: 2026-10-26   - Phase: 8   - Status: accepted
- Decision: Implemented Part A (Operational Modes), Part B (Quick Capture Inbox), Part C (Memory Review Workflow), Part D (Obsidian Vault Export & Sync), and Part E (Study Learning OS):
  1. Operational Mode Specialization: Modes are distinct execution environments with domain-specific governance. `work` mode injects Chief-of-Staff business briefings on startup, activates opposition/insight by default, and directs the model to transparently state known facts and ask questions when business data is missing. `personal` mode strictly silences all business updates, disables unsolicited criticism, and stays warm and concise. `study` mode activates an active pedagogical tutor with 4-part explanations (Core Fact, Concrete Example, Common Misconception, Comprehension Check). Cross-mode data access is explicitly flagged with a `[CROSS-MODE RETRIEVAL]` banner.
  2. Zero-Model Quick Capture & Offline Queue Resilience: `maaya note` captures raw text into `inbox_items` without invoking LLMs on the hot path (zero token overhead, sub-millisecond execution). When PostgreSQL is unreachable, notes seamlessly queue to `~/.maaya/offline_inbox.jsonl`. When the database is available, `flushOfflineQueue()` inserts records with duplicate recovery and purges flushed items.
  3. Interactive Triage & Non-Destructive Filing: `maaya inbox` classifies unprocessed items using deterministic pattern matching into `task`, `commitment`, `memory`, `study_fact`, or `discard` with confidence scores. Users confirm or reassign destinations. Confirmed filing creates target entities across business, memory, or study subsystems. Discarded items update status to `discarded` and are NEVER hard-deleted.
  4. Memory Review Workflow: `maaya review` aggregates memories over configurable time windows (default 7 days) grouped by mode and type, flagging low-confidence memories (<0.6) and contradictions. Users can confirm (sets confidence 1.0 and records verification), edit content, correct (via Phase 3 correction events and source attenuation), or forget (soft-delete with tombstone).
  5. SuperMemo SM-2 Spaced Repetition & Knowledge Grounding: Study flashcards track easiness factor (EF, default 2.5, min 1.3), repetitions, interval days, and due date. Recall ratings (0..5) dynamically adjust review frequency (expanding exponentially on success, resetting to 1 day on recall failure). Tutor explanations ground against ingested personal notes or explicitly declare `[unverified against personal study notes]`, strictly forbidding source fabrication.
  6. Idempotent Obsidian Vault Export with Drift Protection: One-way export strictly confined to `<vault>/MAAYA/` with path-traversal prevention. Financial records (`FINANCIAL` memory type and financial entities) are strictly excluded from export. Tracks SHA-256 hashes in `obsidian_sync_state`. Manual user edits in Obsidian are detected as drift and never silently overwritten. The sync process is gated by Phase 7's permission engine (`filesystem.write`).
- Why: Operational modes must have distinct functional personalities and boundaries. Capture must be instant and reliable even when offline. Learning requires evidence-based spaced repetition and pedagogical structure. Knowledge export must remain safe, idempotent, and non-destructive.
- Alternatives considered: Calling LLM classifiers during note capture (rejected because sub-millisecond capture without network dependency is essential for friction-free capture); two-way Obsidian synchronization (rejected because arbitrary user edits to complex database schemas introduce irreconcilable conflicts; one-way export with drift protection provides safe visibility without data loss).

## D-016 — Unified Terminal UI Rendering Engine, Mode-Aware "today" Briefing Synthesizer, Distinct MAAYA Insight Blocks, and Pre-Registered Future Phase Stubs
- Date: 2026-10-26   - Phase: 9   - Status: accepted
- Decision: Implemented the Phase 9 CLI Product Experience and Command Center:
  1. Unified Zero-Dependency Terminal UI Engine (`apps/cli/src/ui/theme.ts`):
     - Avoided heavy full-screen TUI frameworks (such as Ink, Blessed, or full alternate-screen managers) which break cross-platform PowerShell / Command Prompt streaming, pipe redirection, and CI environments.
     - Implemented clean ANSI escape sequences with automated `NO_COLOR` and `process.stdout.isTTY` awareness, rounded box-drawing primitives (`╭ ╮ ╰ ╯ │ ─`), semantic status glyphs (`● ONLINE`, `! OVERDUE`, `! BLOCKING`, `→ DUE TODAY`, `✓ SUCCESS`), and alignment utilities.
  2. Actionable Error Formatter & Diagnostics (`apps/cli/src/ui/errors.ts`):
     - Formats runtime and preflight failures (database unreachable, credential errors, missing provider API keys, offline Ollama, security permission violations) into structured diagnostic cards with exact, copy-pasteable resolution commands (`npm run db:up`, `npm run db:migrate`, `.env` key guidance).
  3. Multi-Mode Prioritized Briefing (`maaya today`):
     - Synthesizes live business operational metrics (overdue receivables, blocking tasks, due commitments, pending inbox items) in `work` mode, ranking by financial and dependency criticality rather than chronological date.
     - Enforces strict domain isolation in `personal` mode (silencing clients, finance, and blockers, presenting personal reflections and headspace).
     - Surfaces SM-2 flashcard review schedule, retention percentages, and pedagogical recommendations in `study` mode.
  4. Distinct MAAYA Insight and Confirmation Blocks:
     - MAAYA Insight (Phase 5) is formatted in a dedicated highlighted visual box with explicit citations (`formatInsightBlock`) rather than blended into conversational prose.
     - Phase 7 tool execution confirmation prompts render formatted cards (`formatConfirmationCard`) detailing tool name, risk level (`ALWAYS_ASK` vs `ASK`), permission classes, active mode, and parameters.
  5. Pre-Registration of Build Kit v2 Command Surface:
     - Pre-registered all future phase commands (`maaya voice`, `maaya backup`, `maaya restore`, `maaya export`, `maaya costs`, `maaya setup`) with descriptive placeholder cards detailing their target phases (Phase 10, 12, 14) and planned capabilities, preventing CLI syntax errors while maintaining roadmap visibility.
- Why: MAAYA is a native personal command center, not a browser dashboard. The CLI must be immediately scannable, visually cohesive, resilient across terminal emulators, and self-documenting without external manuals.

## D-017 — Single-Core Voice Engine Architecture, Sentence Streaming Chunker for Sub-Second TTFA, Cross-Platform Female Voice Synthesis, Conversational Interruption Attribution, and Hard Voice Security Floors
- Date: 2026-10-27   - Phase: 10   - Status: accepted
- Decision: Implemented the Phase 10 Voice Engine & Interactive Companion subsystem (`@maaya/voice` and `maaya voice` CLI command center):
  1. Single-Core Architecture & First-Class Interface Continuity:
     - Voice is built as an equal, first-class interface to Core rather than a detached "voice agent."
     - `VoiceSessionAdapter` attaches directly to `MaayaCore.handleMessageStream(utterance, sessionId, mode, metrics)` and receives streaming tokens without duplicating reasoning, memory, tools, or business context.
     - `SessionContinuityManager` guarantees zero loss of state when transitioning text-to-voice (`maaya chat` -> `maaya voice`) and voice-to-text. The session ID, message history, active mode, and active memories are 100% preserved.
  2. Sub-Second Time-To-First-Audio (TTFA) via Sentence Streaming Chunker:
     - `SentenceStreamingChunker` splits streaming LLM token streams along natural sentence punctuation boundaries (`.`, `!`, `?`, `\n`) while buffering abbreviations.
     - Queues complete sentences directly to `AudioPlaybackController`, allowing sentence 1 to begin playing aloud while sentence 2 and 3 are still generating.
     - Strips markdown formatting (`**`, `*`, `` ` ``, `##`) and normalizes currency symbols (`₹` -> `"rupees"`, `$` -> `"dollars"`) into natural spoken prose.
  3. Pluggable Providers & Female Voice Default:
     - Implemented `VoiceRegistry` supporting `NativeOsVoiceProvider` (Windows PowerShell SAPI, macOS `say`, Linux `spd-say`/`espeak`), `GroqWhisperSttProvider` (sub-300ms cloud transcription), `CloudTtsProvider` (OpenAI/ElevenLabs/Cartesia HTTP streaming), and `MockVoiceProvider` (offline deterministic CI testing).
     - Standardized default voice configuration to clear, natural female vocal synthesis across all operating platforms and providers (`gender: 'female'`).
  4. Conversational Interruption Protocol with Context Attribution:
     - When speech is detected while playback is active, `AudioPlaybackController.interrupt()` halts audio output immediately.
     - `InterruptionCoordinator` captures the cut-off sentence fragment. When the user speaks a correction or continuation, it enriches the prompt with in-flight context (`[Correction to in-flight statement: "..."]`), allowing Core reasoning to seamlessly understand the intent.
  5. Spoken Mode Switching & Unified Inbox Capture:
     - Spoken commands like `"switch to study mode"` or `"change mode to work"` transition Core session mode with spoken confirmations.
     - Quick-capture commands (`"Maaya, note that..."`) route through the **exact same Phase 8 inbox path** (`InboxRepository.capture`) with `source: 'voice'` and zero duplicate code paths.
  6. Non-Negotiable Voice Security Hard Floor:
     - Voice confidence is never authorization. Actions with `ASK` or `ALWAYS_ASK` permission policies (`EXECUTE`, `DELETE`, etc.) trigger `VoiceConfirmationManager`, which speaks explicit warnings (`"Warning: Tool X requires explicit spoken confirmation... Do you approve?"`).
     - Refuses execution unless the user speaks explicit verbal confirmation (`yes`, `confirm`, `approve`).
  7. Spoken Daily Briefings and Conversational Correction Loop:
     - `VoiceBriefingSynthesizer` generates natural spoken briefings in response to `"what should I focus on today"`, highlighting overdue receivables (in spoken rupees), blocking tasks, and due commitments.
     - `SpokenCorrectionHandler` parses conversational corrections (e.g. `"Wait, Acme is actually due tomorrow"` or `"Actually, mark Acme as complete"`), updating the Phase 6 `CommitmentRepository` in PostgreSQL and speaking verbal confirmation.
- Why: Hands-free voice companionship requires sub-second latency, natural conversational cadence, and bidirectional interruption without ever compromising data security or bypassing permission hard floors.
- Alternatives considered: Running a separate voice-specific LLM system prompt (rejected because it forks business context, memory, and opposition logic from Core); allowing voice confidence scores above 0.95 to auto-execute destructive tools (strictly rejected under core invariant: voice confidence is never authorization).

## D-018 — Integration of Sarvam AI Indic Speech (Saaras v4, Bulbul v4-flash) and Flagship Reasoning Model (sarvam-105b)
- Date: 2026-10-27   - Phase: 10   - Status: accepted
- Decision: Integrated Sarvam AI as a first-class Indic voice and reasoning provider:
  1. Speech-to-Text (`SarvamSttProvider`):
     - Uses Saaras v4 (`saaras:v4`) via `https://api.sarvam.ai/speech-to-text` with `api-subscription-key` authentication.
     - Supports code-mixed Hinglish and Indian regional languages natively.
  2. Text-to-Speech (`SarvamTtsProvider`):
     - Uses Bulbul v4-flash (`bulbul:v4-flash`) via `https://api.sarvam.ai/text-to-speech`.
     - Standardizes default female voice to `simran_en_customer`, matching MAAYA's female vocal identity.
     - Decodes base64 audio response into standard PCM/WAV buffers and streams sentences via `SentenceStreamingChunker`.
  3. Flagship Indian Language Reasoning (`SarvamAdapter`):
     - Implemented `SarvamAdapter` in `@maaya/models` wrapping `sarvam-105b` over `https://api.sarvam.ai/v1/chat/completions`.
     - Configured with `maxTokens` defaulting to 4096 to prevent reasoning token budget exhaustion on complex queries.
- Why: MAAYA is architected for Indian developer context (Hinglish natural language extraction, Indian rupee currency normalization, and local business semantics). Integrating Sarvam AI provides native Indic speech synthesis and reasoning with zero external Python sidecar dependencies.
- Alternatives considered: Calling third-party translation layers prior to speech synthesis (rejected; native Indic TTS and STT preserves natural cadences and nuances).

## D-019 — Local Neural Voice Engine with Kokoro-82M TTS and faster-whisper STT on Dedicated NVIDIA RTX 3050 GPU
- Date: 2026-10-29   - Phase: 10 / Local Voice   - Status: accepted
- Decision: Integrated Kokoro-82M (Text-to-Speech) and faster-whisper (Speech-to-Text) as a local, privacy-first, zero-cloud voice provider powered by the host's dedicated NVIDIA RTX 3050 GPU:
  1. Local GPU-Accelerated Docker Infrastructure:
     - Configured Docker Compose profile `local-voice` with NVIDIA container runtime (`deploy.resources.reservations.devices`).
     - `kokoro-tts`: Uses `ghcr.io/remsky/kokoro-fastapi-gpu:latest` on port `8880`, serving Kokoro-82M over OpenAI-compatible `/v1/audio/speech`. Default female voice is `af_bella` (with `af_sarah` and male `am_adam` support).
     - `whisper-stt`: Uses `fedirz/faster-whisper-server:latest-cuda` on port `8881` (host-mapped from container 8000), serving CTranslate2-accelerated faster-whisper over OpenAI-compatible `/v1/audio/transcriptions`.
     - Provided a standalone all-in-one alternative in `docker/local-voice/` (Dockerfile + FastAPI server) packaging both models into a single container on port 8880.
  2. VRAM Safety & Precision:
     - On the 4GB NVIDIA RTX 3050 Laptop GPU, Kokoro-82M takes ~450 MB and faster-whisper (`base.en` / `small` with `float16`) takes ~400 MB.
     - Total combined VRAM is ~850 MB, leaving >3 GB free, preventing out-of-memory crashes while achieving sub-200ms TTFA.
  3. Client Abstractions in `@maaya/voice`:
     - `KokoroTtsProvider`: Implements `TextToSpeech`, handles streaming sentence chunking, female voice default, and native OS audio playback via `NativeAudioPlayer`.
     - `FasterWhisperSttProvider`: Implements `SpeechToText`, accepts microphone audio buffers, and normalizes language codes.
     - `LocalVoiceProvider`: Bundles both engines as `id: 'local'`, selectable via `maaya voice -p local`, `maaya ask --voice-provider local`, or environment variables `VOICE_PROVIDER=local` / `LOCAL_VOICE=true`.
  4. Privacy and Offline Resilience:
     - 100% local operation with zero cloud calls, zero external API keys, and offline unit test fallbacks for CI/test suites.
- Why: Complete local privacy, offline operation, and ultra-low latency without dependence on external APIs or subscription quotas, utilizing the dedicated hardware already present on the user's workstation.
- Alternatives considered: Running Ollama for speech (Ollama does not currently support Kokoro or faster-whisper natively); CPU-only inference (rejected because RTX 3050 GPU provides 4x-8x speedup and sub-second responsiveness).

## D-020 — Hardware Audio Capture via DirectShow and RMS Silence Energy Metrics on Windows
- Date: 2026-10-29   - Phase: 10 / Voice Hardware   - Status: accepted
- Decision: Replaced legacy Windows WinMM waveaudio recording (`winmm.dll`) with DirectShow hardware capture via FFmpeg in `NativeAudioRecorder`:
  1. DirectShow Driver Binding:
     - WinMM `mciSendString` with `open new type waveaudio` binds to the legacy 16-bit Wave Mapper, which returns digital silence (RMS < 2.0, max 36 out of 32767) on modern Windows 11 with multi-device audio endpoints and modern Bluetooth drivers.
     - DirectShow (`ffmpeg -f dshow -i audio="<device>" -ac 1 -ar 16000 -c:a pcm_s16le`) captures directly from the active hardware driver with 80-99% peak signal and rich audio fidelity.
  2. Intelligent Device Prioritization:
     - Automatically scans available DirectShow audio devices and prioritizes connected Bluetooth headsets/earbuds (e.g. CMF Buds, AirPods, Wireless Headsets) over internal microphone arrays, as users wearing earbuds expect their headset mic to be prioritized.
     - Supports manual override via `MAAYA_AUDIO_DEVICE`, `--device <name>`, or interactive `/devices` and `/device <name>` commands.
  3. Audio Energy & Silence Validation (`calculateWavMetrics`):
     - Computes Root-Mean-Square (RMS) amplitude and peak percentage on 16-bit linear PCM WAV.
     - Flags buffers with RMS < 8.0 or peak < 0.8% as silent/muted, alerting the user immediately rather than submitting empty noise to the STT engine.
- Why: Ensures reliable, high-accuracy speech transcription across diverse Windows audio setups with immediate user feedback if the microphone is muted or inactive.
- Alternatives considered: Using NAudio via C# P/Invoke (rejected due to COM memory protection violation risks in unmanaged PowerShell runspaces); relying solely on STT engine error returns (rejected because silent audio produces false "no speech" errors without diagnosing why).

## D-021 — Multi-Tier Environment Resolution, Audio Playback Resilience, and Microphone Selection Heuristics
- Date: 2026-10-29   - Phase: 10 / Voice Hardware   - Status: accepted
- Decision: Implemented multi-tier configuration resolution and audio playback resilience for global CLI execution:
  1. Multi-Tier Environment Resolution (`loadMaayaEnv`):
     - When `maaya` is invoked globally via npm link (`npm link --workspace=apps/cli`), `import.meta.url` points into `AppData\Roaming\npm\node_modules\@maaya\cli`, causing relative `.env` resolution to fail if invoked from arbitrary working directories (e.g. `C:\Users\harsh>`).
     - Added `loadMaayaEnv()` in `@maaya/config` that searches in precedence order:
       1. Current working directory (`process.cwd()/.env`)
       2. User home directory (`~/.maaya/.env` and `~/.env`)
       3. Realpath-resolved repository root (`fs.realpathSync`)
       4. Fallback relative paths.
     - Automatically synced `C:\Users\harsh\.maaya\.env` so global commands always access `SARVAM_API_KEY`, `DATABASE_URL`, and other provider keys regardless of cwd.
  2. Playback Queue Reset:
     - Reset `AudioPlaybackController.isInterrupted` state before queueing streaming sentences in `handleUtterance()`, preventing subsequent speech responses from being silently discarded following an interruption.
  3. Default Microphone Selection Heuristics:
     - Default to the laptop's built-in beamforming `Microphone Array` when present, ensuring room speech works reliably even if Bluetooth earbuds (e.g. CMF Buds 2) are connected but resting on the desk or charging in their case.
     - Retained full instant device switching via `/device Buds` or `/device 2` and `--device` CLI flag.
  4. Resilient Windows Audio Playback:
     - `NativeAudioPlayer` first attempts streaming low-latency playback via `ffplay -nodisp -autoexit -loglevel quiet`. If `ffplay` fails or cannot access the audio endpoint, it seamlessly falls back to PowerShell `System.Media.SoundPlayer`.
- Why: Eliminates silent failures in global CLI runs, prevents speech playback from being muted after interruption, and ensures natural voice capture from the laptop mic without requiring manual configuration.
- Alternatives considered: Forcing user to set Windows environment variables manually (poor UX and security risk); assuming earbuds are always worn when paired (causes failure whenever earbuds are on desk).

---

## D-022 — Proactive Background Intelligence, Multi-Channel Delivery, and Explainable Audit Provenance
- Date: 2026-11-12   - Phase: 11 / Proactive Intelligence   - Status: accepted
- Decision: Implemented `@maaya/monitoring` package providing asynchronous, background evaluation of business, memory, task, and study entities with strict opt-in controls, permission awareness, rate limiting, and multi-channel delivery:
  1. Opt-In & Mode-Gating Architecture:
     - Global proactive monitoring is strictly `OFF` by default (`enabled: false`).
     - Monitoring is mode-gated: running by default exclusively in `work` mode.
     - `personal` and `study` modes disallow business monitoring; study flashcards require explicit per-feature opt-in (`setCategoryEnabled('study_flashcards', true, ['study'])`).
     - Weekly memory digest (Phase 8 review) is scheduled as an opt-in reminder obeying rate limits and cooldowns.
  2. Security & Permission Awareness (Phase 7 Integration):
     - The financial receivable monitor (`FinancialReceivableRule`) requires authorization from `PermissionEngine` (`FINANCIAL` permission class). In `personal` mode or when financial access is denied, financial scanning is completely suppressed.
  3. Rule Engine & Semantic Contradiction Detection:
     - Implemented detection rules for:
       - Overdue commitments and approaching deadlines (<24h).
       - Overdue client receivables (>30 days or >₹50,000 threshold).
       - Unblocked tasks whose dependencies are resolved, and stalled active projects (>14 days without activity).
       - Conflicting decisions using hybrid semantic search and negation/opposition detection against the `memories` table.
       - Due spaced repetition flashcards in study mode.
       - Weekly memory review digest reminder.
  4. Anti-Spam Rate Limiting & Cooldown Protection:
     - Three-tier anti-spam architecture:
       1. In-batch candidate deduplication.
       2. Entity-level cooldown (`cooldownMinutes`, default 24h) preventing repeated alerts for the same commitment/receivable/task unless priority escalates to urgent.
       3. Global hourly rate limit (`maxPerHour`, default 3) and quiet hours suppression (22:00 to 08:00) for non-urgent notifications.
  5. Multi-Channel Non-Disruptive Delivery:
     - `NotificationDispatcher`: Formats alerts specifically per channel.
     - Terminal CLI: Box-framed alert cards with evidence citations and priority tags integrated into `maaya today`, `maaya status`, and `maaya proactive`.
     - Spoken Voice: Natural lecture prose with strict clean-speech constraints (no bold/italic asterisks, tables, or arrows). Queued in `VoiceSessionAdapter` for delivery strictly during natural conversational pauses when the engine is idle, never interrupting active user turns.
  6. Durable Audit Provenance (Phase 3 Pattern):
     - Every firing is persisted to PostgreSQL `proactive_notification_log` with `rule_id`, `category`, `evidence_type`, `evidence_id`, `active_mode`, `priority`, and `delivery_channel`, inspectable via `maaya proactive log <id>` or `repo.inspectProvenance()`.
- Why: Transforms MAAYA into an attentive operating companion that notices meaningful operational risks on its own without becoming a spam source, while upholding strict privacy, security, and mode boundaries.
- Alternatives considered: Polling cron daemon in separate process (rejected for MVP simplicity; heartbeat and lazy evaluation on session start/status/voice turns provide immediate zero-latency feedback without extra system resource overhead); unthrottled notifications (rejected because notification floods destroy user trust).





## D-023 — Full Freefall Feature Parity via Native TypeScript Adapters in MAAYA Monorepo
- Date: 2026-12-26   - Phase: Voice, Screen & Computer Control (Ahead of Phase 12)   - Status: accepted
- Decision: Integrate every Freefall capability (line-command grammar, instant commands, Windows computer control, 4 control modes, safety gate, Esc-twice killswitch, egress consent, change-gated multi-monitor screen capture, UIA element targeting, fast decision engine, streaming planner loop, task queue & routines, full model provider suite & keyless demo provider, local loopback Whisper STT, full-duplex Live mode, pointer lane, per-app notes, six-clocks telemetry/replay/bench, local Brain WebSocket server, MCP server, and Windows Companion UI) directly into MAAYA's TypeScript monorepo as modular packages (`@maaya/computer`, `@maaya/screen`, `@maaya/planner`, `@maaya/live`, `@maaya/telemetry`, `@maaya/server`, `@maaya/companion`, plus extensions to `@maaya/security`, `@maaya/models`, `@maaya/voice`, and `apps/cli`).
- Architecture invariants:
  1. MAAYA Core (`MaayaCore`) remains the single brain; voice, screen, planner, live, and computer control are adapters—never a second independent agent.
  2. All computer-use actions flow through MAAYA's unified `PermissionEngine` + `SafetyGate`, defaulting to `dry-run` until explicitly enabled.
  3. Native Windows execution uses Win32/UIA/GDI+ without requiring a separate Python or Rust runtime; Freefall MIT attribution is recorded in `THIRD_PARTY_NOTICES.md`.
- Why: Delivers lowest latency (~1ms instant commands), single-codebase maintainability, unified security/mode boundaries, and reliable Windows-first execution on Node 24.
- Alternatives considered: Calling Freefall as an external Python/Rust service (rejected due to split brain, Python 3.14 wheel incompatibility, missing Rust toolchain on host, and preview-only Windows client).
