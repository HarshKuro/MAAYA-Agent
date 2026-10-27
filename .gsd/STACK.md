# Technology Stack

> Auto-generated and verified for MAAYA Build

## Runtime

| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | v24.13.0 | Application host runtime |
| npm | 11.11.0 | Package manager |
| TypeScript | 5.x | Strongly typed language core |
| PostgreSQL | 16 (pgvector) | Vector storage & relational persistent database |
| Docker | 29.8.0 | Containerized database infrastructure |

## Core Technologies

### Core Subsystems
| Feature | System / Location | Purpose |
|---------|-------------------|---------|
| Core Runtime | `packages/core` | Agent lifecycle, pipeline stages, short-circuit router |
| Model Provider | `packages/models` | Multi-LLM provider abstraction (Ollama, LM Studio, Groq, OpenRouter) |
| Memory System | `packages/memory` | Domain-scoped persistent memory (`work`/`personal`/`study`), review service |
| Hybrid RAG | `packages/rag` | Vector + `pg_trgm` lexical reciprocal rank fusion |
| Agent Reasoning | `packages/agent` | MAAYA Loop (`UNDERSTAND → REASON → CHALLENGE → PLAN`), insight, opposition |
| Tools & Permissions | `packages/tools`, `packages/security` | Host filesystem/terminal tools, 3-tier permissions, audit logging |
| Business OS | `packages/business` | Personal CRM, tasks, commitments, receivables, financial confirmation |
| Capture Inbox | `packages/capture` | Sub-millisecond raw note capture, offline queue manager, triage engine |
| Study Learning OS | `packages/study` | SuperMemo SM-2 spaced repetition, Socratic tutor, quiz engine |
| Obsidian Export | `packages/obsidian` | Idempotent markdown export with SHA-256 drift protection |
| Configuration | `packages/config` | Central configuration, mode defaults, vault paths, app directory |
| CLI Command Center | `apps/cli` | Terminal interface, unified UI theme, prioritized `today` briefing, `maaya voice` |
| Voice Engine | `packages/voice` | Low-latency audio STT/TTS, sub-second TTFA sentence chunker, interruption, female default |

## Infrastructure

| Service | Provider | Purpose |
|---------|----------|---------|
| Database | PostgreSQL 16 | Relational entity storage & relational queries (port 5434) |
| Vector Extension | pgvector (0.8+) | Dense semantic vector indexing |
| Trigram Extension | pg_trgm (1.6+) | Sparse lexical search |
| Local LLM | Ollama / LM Studio (optional) | Offline local model inference |
| Cloud LLM | Groq / OpenRouter | Fast cloud model inference |
| Speech Engine (STT) | Groq Whisper / Native OS | Sub-300ms speech-to-text |
| Speech Engine (TTS) | Native OS (SAPI/say/espeak) / Cloud | Streaming speech synthesis with female default |

## Configuration

| Variable | Purpose | Location |
|----------|---------|----------|
| `POSTGRES_PORT` | Port for containerized PG (default 5434) | `.env` |
| `DATABASE_URL` | PostgreSQL connection string | `.env` |
| `GROQ_API_KEY` | Cloud Groq LLM API key & Whisper STT | `.env` |
| `OPENROUTER_API_KEY` | Cloud LLM gateway key | `.env` |
| `OLLAMA_BASE_URL` | Local Ollama endpoint | `.env` |
| `OBSIDIAN_VAULT_PATH` | Path to Obsidian vault for one-way export | `.env` |
| `MAAYA_VOICE_PROVIDER` | Speech provider selection (`native-os`, `cloud`, `mock`) | `.env` |

---

*Last updated: 2026-10-27*
