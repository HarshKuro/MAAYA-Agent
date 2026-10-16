# Architecture Overview

> High-level architecture mapping MAAYA's unified agent runtime.

## Overview

MAAYA is an autonomous, open-source personal AI operating agent running natively on the host with containerized PostgreSQL 16 + pgvector storage.

```
┌───────────────────────────────────────────────────────────────┐
│              User Interfaces (CLI / TUI & Voice)               │
└──────────────────────────────┬────────────────────────────────┘
                               │
                               ▼
┌───────────────────────────────────────────────────────────────┐
│                      MAAYA Core Runtime                       │
│     (Short-circuit Router, Pipeline Stages, Mode Context)     │
└───────────────┬───────────────────────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│       Reasoning & Critic      │ │      Host Tools & Security  │
│  (MAAYA Insight, Opposition)  │ │   (Filesystem, Shell, Auth) │
└───────────────┬───────────────┘ └─────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│    Memory & Hybrid RAG        │ │     Business Operating OS   │
│ (Vector + BM25, Domain-Scoped)│ │  (CRM, Tasks, Commitments)  │
└───────────────┬───────────────┘ └─────────────┬───────────────┘
                │                               │
                └───────────────┬───────────────┘
                                │
                                ▼
┌───────────────────────────────────────────────────────────────┐
│          PostgreSQL 16 + pgvector / Ollama / Cloud LLMs       │
└───────────────────────────────────────────────────────────────┘
```

## System Packages

### `apps/cli`
- **Purpose**: Native terminal command center (`maaya chat`, `maaya ask`, `maaya note`, `maaya doctor`).
- **Pattern**: Interactive CLI/TUI using terminal styling and streaming stdout.

### `packages/core`
- **Purpose**: Central pipeline execution and session state management.
- **Key Concepts**: Short-circuit for simple requests, mode propagation (`work`, `personal`, `study`).

### `packages/models`
- **Purpose**: Pluggable LLM interface supporting streaming and usage/cost recording.
- **Providers**: Ollama, OpenRouter, OpenAI-compatible.

### `packages/memory` & `packages/rag`
- **Purpose**: Persistent storage with strict domain partitioning, contradiction detection, and hybrid dense/sparse search.
- **Storage**: PostgreSQL with pgvector and pg_trgm.

### `packages/security` & `packages/tools`
- **Purpose**: Controlled host interaction with permission tiers (`AUTO`, `ASK`, `ALWAYS ASK`) and tamper-evident audit logging.

### `packages/business`
- **Purpose**: Lightweight CRM, task management, commitment tracking, and receivables.

---

*Last updated: 2026-10-16*
