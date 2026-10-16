# MAAYA — Personal AI Operating Agent

> *"MAAYA should remember enough to know you, understand enough to challenge you, and have enough tools to help you act."*

MAAYA is an open-source, production-grade personal AI operating agent. Acting like a Chief of Staff, senior technical advisor, and personal operating system, MAAYA runs natively on your machine with persistent memory, multi-provider model routing, domain-scoped data isolation, and deep host integration.

---

## Highlights

* **Persistent Memory & Hybrid RAG**: PostgreSQL 16 + `pgvector` dense vector search combined with `pg_trgm` lexical search and Reciprocal Rank Fusion.
* **Domain-Isolated Modes**:
  * `work`: Chief-of-Staff demeanor, proactive insights, decision opposition, commitments and CRM tracking.
  * `personal`: Relaxed, conversational, no proactive nudges, strict isolation from business entities.
  * `study`: Spaced-repetition tutoring with fact + example + misconception breakdown.
* **Local-First & Multi-Model**: Seamlessly switch between local models (via Ollama) and cloud providers (OpenRouter, OpenAI-compatible) with token and cost tracking.
* **Host Control & Security**: Native filesystem and terminal tools gated by a 3-tier permission engine (`AUTO`, `ASK`, `ALWAYS ASK`) with tamper-evident audit logs.
* **One-Way Obsidian Sync**: Auto-exports structured insights and memories to `<vault>/MAAYA/` without risk of sync conflicts.
* **Voice Companion**: Low-latency speech-to-text (STT) and text-to-speech (TTS) streaming.
* **No Web Dashboard**: Pure CLI/TUI and voice-native experience.

---

## Quickstart

### Prerequisites

* Node.js 20+ (Node.js 24 recommended)
* Git
* Docker & Docker Compose (for PostgreSQL 16 + pgvector)

### Setup

1. **Clone the repository and install dependencies**:
   ```bash
   git clone https://github.com/maaya-system/maaya.git
   cd maaya
   npm install
   ```

2. **Configure Environment**:
   ```bash
   cp .env.example .env
   # Set POSTGRES_PASSWORD and your DATABASE_URL in .env
   ```

3. **Start Infrastructure (PostgreSQL 16 + pgvector)**:
   ```bash
   npm run db:up
   ```

4. **Run the CLI**:
   ```bash
   npm run build
   node apps/cli/dist/index.js --help
   # or run during development:
   npm run dev
   ```

---

## Architecture & Documentation

Comprehensive architectural specifications live in [`docs/`](./docs/):
* [Architecture Proposal](./docs/architecture.md) & [ARCHITECTURE.md](./ARCHITECTURE.md)
* [Agent Pipeline Lifecycle](./docs/agent.md)
* [Persistent Memory](./docs/memory.md)
* [Hybrid RAG Retrieval](./docs/rag.md)
* [Business Operating System](./docs/business.md)
* [Tools & Permissions](./docs/tools.md)
* [Security Model](./docs/security.md)
* [Voice Engine](./docs/voice.md)
* [CLI & Terminal Experience](./docs/cli.md)
* [Plugins](./docs/plugins.md)
* [Development Roadmap](./docs/roadmap.md)

---

## License & Contributing

* [CONTRIBUTING.md](./CONTRIBUTING.md) — Contributor guidelines and development workflow.
* [SECURITY.md](./SECURITY.md) — Security policy and vulnerability disclosure.
* License: MIT.
