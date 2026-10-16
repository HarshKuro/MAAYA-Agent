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
| Core Runtime | `packages/core` | Agent lifecycle, pipeline, short-circuit router |
| Model Provider | `packages/models` | Multi-LLM provider abstraction (Ollama, OpenRouter) |
| Memory System | `packages/memory` | Domain-scoped persistent memory (`work`/`personal`/`study`) |
| Hybrid RAG | `packages/rag` | Vector + `pg_trgm` reciprocal rank fusion |
| Tools & Permissions | `packages/tools`, `packages/security` | Host filesystem/terminal tools, 3-tier permissions |
| Business OS | `packages/business` | CRM, commitments, receivables |
| CLI / TUI | `apps/cli` | Terminal interface and command center |
| Voice Engine | `packages/voice` | Low-latency audio STT/TTS |

## Infrastructure

| Service | Provider | Purpose |
|---------|----------|---------|
| Database | PostgreSQL 16 | Relational entity storage & relational queries |
| Vector Extension | pgvector (0.7+) | Dense semantic vector indexing |
| Trigram Extension | pg_trgm | Sparse lexical search |
| Local LLM | Ollama (optional) | Offline local model inference |

## Configuration

| Variable | Purpose | Location |
|----------|---------|----------|
| `POSTGRES_PORT` | Port for containerized PG (default 5433) | `.env` |
| `DATABASE_URL` | PostgreSQL connection string | `.env` |
| `OPENROUTER_API_KEY` | Cloud LLM gateway key | `.env` |
| `OLLAMA_BASE_URL` | Local Ollama endpoint | `.env` |
| `OBSIDIAN_VAULT_PATH` | Path to Obsidian vault for one-way export | `.env` |

---

*Last updated: 2026-10-16*
