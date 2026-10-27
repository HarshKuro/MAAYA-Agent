# Architecture Overview

> High-level architecture mapping MAAYA's unified agent runtime.

## Overview

MAAYA is an autonomous, open-source personal AI operating agent running natively on the host with containerized PostgreSQL 16 + pgvector storage.

```
┌───────────────────────────────────────────────────────────────┐
│     User Interfaces (CLI Command Center & Voice Companion)    │
│  (today briefing, interactive chat, maaya voice, push-to-talk)│
└──────────────────────────────┬────────────────────────────────┘
                               │
                               ▼
┌───────────────────────────────────────────────────────────────┐
│                 MAAYA Core Runtime & Voice Adapter            │
│ (Short-circuit Router, Pipeline Stages, Sentence Chunker TTFA)│
└───────────────┬───────────────────────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│       Reasoning & Critic      │ │      Host Tools & Security  │
│  (MAAYA Insight, Opposition)  │ │ (3-Tier Engine, Audit Log)  │
└───────────────┬───────────────┘ └─────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│    Memory & Hybrid RAG        │ │     Business Operating OS   │
│ (Vector + BM25, Domain-Scoped)│ │ (CRM, Tasks, Receivables)   │
└───────────────┬───────────────┘ └─────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│   Capture Inbox & Offline Q   │ │ Study OS & Obsidian Export  │
│(Sub-ms note capture & triage) │ │ (SM-2, Socratic, Drift Sync)│
└───────────────┬───────────────┘ └─────────────┬───────────────┘
                │                               │
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────┐
│    Voice Engine Subsystem     │ │    PostgreSQL 16 + pgvector │
│ (STT/TTS, VAD, Interruption)  │ │   Ollama / Cloud Providers  │
└───────────────────────────────┘ └─────────────────────────────┘
```

## System Packages

### `apps/cli`
- **Purpose**: Native terminal command center (`maaya today`, `maaya chat`, `maaya ask`, `maaya note`, `maaya voice`, `maaya doctor`, `maaya status`).
- **Pattern**: Unified zero-dependency terminal UI (`theme.ts`) with ANSI color, rounded boxes, status glyphs, mode badges, actionable error cards, and streaming stdout.

### `packages/voice`
- **Purpose**: High-performance, single-core voice operating companion sharing Core runtime, memory, reasoning, tools, and business context.
- **Key Concepts**: Sentence streaming chunker for sub-second TTFA, female voice defaults, cross-platform OS speech engines (Windows SAPI, macOS `say`, Linux `spd-say`/`espeak`), Groq Whisper STT, Cloud TTS, conversational interruption with in-flight context attribution, spoken mode switching, voice quick-capture via Phase 8 inbox, and Phase 7 explicit spoken confirmation hard floors.

### `packages/core`
- **Purpose**: Central pipeline execution and session state management.
- **Key Concepts**: Short-circuit for simple requests, mode propagation (`work`, `personal`, `study`), tool lifecycle stages.

### `packages/models`
- **Purpose**: Pluggable LLM interface supporting streaming and usage/cost recording.
- **Providers**: Ollama, LM Studio, Groq, OpenRouter, OpenAI-compatible, Mock.

### `packages/memory` & `packages/rag`
- **Purpose**: Persistent storage with strict domain partitioning (`work`, `personal`, `study`, `global`), non-destructive correction events, memory review digest, and hybrid dense/sparse RRF search ($k=60$).
- **Storage**: PostgreSQL 16 with pgvector and pg_trgm.

### `packages/security` & `packages/tools`
- **Purpose**: Controlled host interaction with 3-tier permission engine (`AUTO`, `ASK`, `ALWAYS_ASK`, `DENIED`), non-negotiable hard floors for deletions, mode narrowing, and tamper-evident redacted audit logging.

### `packages/business`
- **Purpose**: Lightweight personal CRM, task dependency graph, overdue commitment tracker, and receivables ledger with ambiguous financial confirmation.

### `packages/capture`
- **Purpose**: Zero-model sub-millisecond hot-path note capture (`maaya note`), offline queue manager (`~/.maaya/offline_inbox.jsonl`), deterministic triage, and filing engine.

### `packages/study`
- **Purpose**: SuperMemo SM-2 spaced repetition, 4-part Socratic tutor explanations with grounding verification, active recall quizzes, and retention tracking.

### `packages/obsidian`
- **Purpose**: Idempotent one-way export to `<vault>/MAAYA/` with SHA-256 state tracking, vault drift protection, and strict financial data exclusion.

---

*Last updated: 2026-10-27*
