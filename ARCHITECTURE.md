# MAAYA — Architecture Proposal

> Canonical architecture proposal for MAAYA (Personal AI Operating Agent).
> Detailed reference for contributors and system implementers.

---

## 1. High-Level System Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       User Interface Layer                                  │
│       Native CLI / TUI (apps/cli)         Voice Streaming (packages/voice)  │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           MAAYA Core Runtime                                │
│   Short-circuit Router  •  Context & Mode Propagation  •  Pipeline Engine   │
└──────────┬───────────────────────────┬───────────────────────────┬──────────┘
           │                           │                           │
           ▼                           ▼                           ▼
┌─────────────────────┐     ┌─────────────────────┐     ┌─────────────────────┐
│    Reasoning &      │     │  Memory & Hybrid    │     │  Host Tools &       │
│  Opposition Engine  │     │      RAG Engine     │     │  Security Engine    │
│ (packages/agent)    │     │ (memory, rag)       │     │ (tools, security)   │
└──────────┬──────────┘     └──────────┬──────────┘     └──────────┬──────────┘
           │                           │                           │
           ▼                           ▼                           ▼
┌─────────────────────┐     ┌─────────────────────┐     ┌─────────────────────┐
│ Business OS & CRM   │     │ Model Provider Hub  │     │ Storage Layer       │
│ (packages/business) │     │ (packages/models)   │     │ PostgreSQL 16 +     │
│ Tasks, Commitments  │     │ Ollama / OpenRouter │     │ pgvector + pg_trgm  │
└─────────────────────┘     └─────────────────────┘     └─────────────────────┘
```

---

## 2. Repository Structure

```
maaya/
├── apps/
│   └── cli/                # Interactive terminal command center
├── packages/
│   ├── core/               # Pipeline execution, session state, mode definitions
│   ├── agent/              # Reasoning pipeline, MAAYA Insight, decision critic
│   ├── memory/             # Domain-partitioned memory store, contradiction logic
│   ├── rag/                # Hybrid dense (pgvector) + sparse (pg_trgm) retrieval
│   ├── models/             # LLM provider abstraction, streaming, cost tracker
│   ├── tools/              # Host tools (filesystem, shell execution)
│   ├── security/           # 3-tier permission engine, audit logging, redaction
│   ├── business/           # CRM, project tracking, commitments, receivables
│   ├── voice/              # Low-latency STT / TTS pipelines
│   └── config/             # Environment validation, settings loader
├── docker/
│   ├── initdb/             # PostgreSQL extension scripts (vector, pg_trgm)
│   └── docker-compose.yml  # PG16 container definition (port 5434/5433)
├── docs/                   # Architectural component documentation stubs
├── tests/                  # Monorepo test suites & smoke tests
├── scripts/                # Build and phase management tooling
├── PROGRESS.md             # Single source of truth for build verification
└── DECISIONS.md            # Append-only architectural decision log
```

---

## 3. Core Module Boundaries

* **`packages/core`**: Minimal dependencies. Exposes pipeline abstractions, session context (`work | personal | study`), memory domains (`work | personal | study | global`), and short-circuit routing.
* **`packages/agent`**: Orchestrates multi-step reasoning, contextual synthesis, and the conditional decision critic (active in `work` mode).
* **`packages/memory`**: Manages entity storage, contradiction detection, automatic deduplication, and asynchronous extraction off the hot path.
* **`packages/rag`**: Encapsulates dense embeddings + BM25 sparse search combined via Reciprocal Rank Fusion (RRF). Mode-scoped filtering is enforced before query execution.
* **`packages/models`**: Provider adapters (Ollama local, OpenRouter cloud, OpenAI-compatible). Implements streaming output and records token counts and dollar costs per call.
* **`packages/tools`**: Host filesystem and terminal command tools. No tool has direct database access.
* **`packages/security`**: Enforces permissions (`AUTO`, `ASK`, `ALWAYS_ASK`), path sandboxing, secret redaction, and immutable audit logging.
* **`packages/business`**: Tracks clients, projects, receivables, and commitments.
* **`packages/voice`**: Audio capture, VAD (Voice Activity Detection), streaming STT (Whisper/Deepgram) and TTS (ElevenLabs/Kokoro).
* **`packages/config`**: Validates required environment variables and coordinates local-only offline mode enforcement.

---

## 4. Database Schema (Initial Draft)

```sql
-- Core Memory Records
CREATE TABLE memory_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain VARCHAR(32) NOT NULL CHECK (domain IN ('work', 'personal', 'study', 'global')),
    category VARCHAR(64) NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    embedding vector(1536),
    confidence REAL NOT NULL DEFAULT 1.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX memory_domain_idx ON memory_records(domain);
CREATE INDEX memory_content_trgm_idx ON memory_records USING gin (content gin_trgm_ops);
CREATE INDEX memory_vector_hnsw_idx ON memory_records USING hnsw (embedding vector_cosine_ops);

-- Business Context Entities
CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE commitments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    due_date TIMESTAMPTZ,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audit Log
CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    mode VARCHAR(32) NOT NULL,
    action VARCHAR(128) NOT NULL,
    permission_class VARCHAR(32) NOT NULL,
    details JSONB
);
```

---

## 5. Memory Architecture & Domain Partitioning

* **Hard Domain Isolation**: Every memory belongs to `work`, `personal`, `study`, or `global`.
  - In `work` mode, query retrieval filters: `domain IN ('work', 'global')`.
  - In `personal` mode: `domain IN ('personal', 'global')`.
  - In `study` mode: `domain IN ('study', 'global')`.
  - Cross-domain retrieval requires an explicit user flag (`--all-modes`) and logs a warning.
* **Asynchronous Extraction**: Memory synthesis and embedding computation occur asynchronously off the hot path, ensuring conversation streaming is never blocked.
* **Contradiction Detection**: If new user input conflicts with stored facts, MAAYA flags the contradiction rather than silently overwriting.

---

## 6. Agent Lifecycle & Short-Circuit Routing

1. **Input Normalization**: Parses user command and detects query complexity.
2. **Short-Circuit Evaluator**: Simple greetings ("hi", "what time is it?") skip RAG, planning, and tools, completing with a single fast LLM call.
3. **Mode-Scoped Context Retrieval**: Complex requests trigger parallel vector + lexical search in the active domain.
4. **Reasoning & Planning**: Generates plan and evaluates if MAAYA Insight or opposition is warranted.
5. **Tool Execution**: Evaluates permission class (`AUTO`, `ASK`, `ALWAYS_ASK`) before running host tools.
6. **Streaming Response**: Streams tokens directly to stdout as they arrive.
7. **Background Post-Processing**: Dispatches async memory extraction and audit logging.

---

## 7. Voice Architecture

The `VoiceProvider` interface decouples the host runtime from specific audio APIs:
* **Audio Capture & VAD**: Push-to-talk and continuous stream with Voice Activity Detection.
* **STT Pipeline**: Audio stream piped to local Whisper or cloud STT.
* **TTS Streaming**: Output streamed back chunk-by-chunk to reduce perceived latency.

---

## 8. Tool Architecture & 3-Tier Security Model

Every tool implements `MaayaTool<TParams, TResult>`:
```typescript
interface MaayaTool<TParams = unknown, TResult = unknown> {
  name: string;
  description: string;
  permissionClass: 'AUTO' | 'ASK' | 'ALWAYS_ASK';
  execute(params: TParams): Promise<TResult>;
}
```
* **`AUTO`**: Local vector lookup, system diagnostic read.
* **`ASK`**: File modifications, task creations, note capture.
* **`ALWAYS_ASK`**: Shell executions (`terminal_run`), database volume changes (`db:reset`).

---

## 9. CLI UX & Command Center

* Built on `apps/cli` using terminal styling.
* Interactive command center with persistent status bar showing active Mode, DB connection health, and LLM provider.
* Core commands:
  * `maaya chat [-m work|personal|study]` — Interactive session
  * `maaya ask "<question>" [-m mode]` — Quick one-shot query
  * `maaya note "<thought>"` — Quick capture inbox
  * `maaya doctor` — Environment and connectivity diagnostics

---

## 10. MVP Scope vs Deferred Features

### In Scope for MVP (Phases 0–14)
* Native CLI/TUI and streaming text output.
* Multi-model provider (Ollama local + OpenRouter).
* PostgreSQL 16 + pgvector persistent memory with domain scoping.
* Hybrid RAG (Dense vector + BM25 reciprocal rank fusion).
* Multi-step planner, MAAYA Insight, decision critic.
* Business CRM, commitments, and receivables.
* Host filesystem and terminal tools with 3-tier security.
* One-way Obsidian export into `<vault>/MAAYA/`.
* Low-latency streaming voice companion.
* Proactive morning briefings and background heartbeat.
* Encrypted backups, audit logging, and token cost tracking.

### Deferred (Post-MVP)
* Web dashboard (strictly out of scope for native-first architecture).
* Multi-user cloud collaboration and team accounts.
* Public plugin marketplace.
* Advanced payroll and multi-currency accounting.

---

## 11. Performance & Latency Strategy

1. **Short-Circuit Fast Path**: Greetings and simple queries bypass RAG and planning (~instant TTFT).
2. **Bounded Memory Context**: Retains top-k ranked results (typically 5–10 memories), never dumping whole tables into LLM context.
3. **Connection Pooling**: PostgreSQL connection reuse across pipeline invocations.
4. **Off-Hot-Path Background Tasks**: Memory embedding and Obsidian disk writes run asynchronously.

---

## 12. Major Risks & Mitigations

| Risk | Impact | Mitigation Strategy |
|---|---|---|
| Native Windows Audio Dependencies | Build failures for voice | Decouple core CLI from audio; make voice native modules optional dynamic imports. |
| Memory Hallucination / Contradictions | Loss of user trust | Explicit contradiction detection; evidence-backed memory recall. |
| LLM Token Costs | Budget overruns | Provider cost recorder (`UsageRecorder`); local model (Ollama) fallback. |
| Port Conflicts on Developer Machines | Database startup failure | Port configurable via `.env` (`POSTGRES_PORT=5434`); health check verification. |
| Obsidian Sync Conflicts | Data corruption in notes | One-way export only; MAAYA writes markdown files into dedicated directory without reading external edits. |

---

## 13. Testing Strategy

* **Unit Testing**: Node.js native test runner (`tests/`) covering stage isolation, permission gates, and model abstractions.
* **Integration Testing**: Containerized PG16 + pgvector schema validation and query benchmarks.
* **Agent Evaluation Scenarios (Phase 13)**: Automated prompt tests verifying domain isolation, contradiction handling, and decision opposition accuracy.
