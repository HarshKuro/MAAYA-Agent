---
milestone: MVP
version: 1.7.0
updated: 2026-10-27T12:50:00Z
---

# Roadmap

> **Current Phase:** 12 - Operations, Backup & Integrations
> **Status:** ready_to_plan

## Must-Haves (from SPEC)

- [x] Functional host CLI with agent lifecycle and short-circuit routing
- [x] Multi-provider LLM abstraction (Ollama & cloud) with token and cost tracking
- [x] PostgreSQL 16 + pgvector persistent memory with domain scoping
- [x] Hybrid vector + BM25 RAG with reciprocal rank fusion
- [x] Agent reasoning pipeline, MAAYA Insight, and decision opposition
- [x] Business OS (CRM, tasks, commitments, receivables)
- [x] Host tools (filesystem, terminal) with strict permission gating
- [x] Triple modes (`work`, `personal`, `study`) and one-way Obsidian export
- [x] CLI command-center experience, prioritized `today` briefings, and unified visual theme
- [x] Native voice companion (STT/TTS)
- [x] Proactive intelligence and background daemon
- [ ] Encrypted backup/restore and operations
- [ ] Verification suite and open-source launch packaging

---

## Phases

### Phase 0: Foundation, Architecture & Docker
**Status:** ✅ Complete
**Objective:** Inspect runtime environment, validate Docker PostgreSQL 16 + pgvector, produce architecture documentation in `docs/`, and set up minimal monorepo scaffolding.
**Prompt:** `prompts/phase-00-foundation.md`

**Plans:**
- [x] Plan 0.1: Validate infrastructure (Docker compose, pgvector, npm scripts)
- [x] Plan 0.2: Author comprehensive architecture proposal in `docs/`
- [x] Plan 0.3: Scaffold project directory structure, config files, and smoke test

---

### Phase 1: Core Runtime & Agent Lifecycle Skeleton
**Status:** ✅ Complete
**Objective:** Implement core agent lifecycle, pipeline stages, short-circuit routing, and mode context.
**Prompt:** `prompts/phase-01-core-runtime.md`
**Depends on:** Phase 0

**Plans:**
- [x] Plan 1.1: Core runtime pipeline stages (Input Normalization, Router, Context Builder, Plan, Critic)
- [x] Plan 1.2: Short-circuit fast path for simple queries
- [x] Plan 1.3: Mode registry (`work`, `personal`, `study`) and streaming token CLI output

---

### Phase 2: Model Provider Abstraction
**Status:** ✅ Complete
**Objective:** Abstract model providers (Ollama, LM Studio, Groq, OpenRouter, OpenAI compatible, Mock) with streaming, token/latency metrics, user-editable pricing, and local-only network enforcement.
**Prompt:** `prompts/phase-02-model-provider.md`
**Depends on:** Phase 1

**Plans:**
- [x] Plan 2.1: Model provider interface (`chat`, `stream`, `embed`) and adapter factory
- [x] Plan 2.2: Local-only network profile enforcement blocking cloud endpoints
- [x] Plan 2.3: Usage recording, token metering, and user-editable cost calculation

---

### Phase 3: Persistent Memory
**Status:** ✅ Complete
**Objective:** Implement database schema, domain-scoped storage, contradiction detection, and asynchronous memory extraction.
**Prompt:** `prompts/phase-03-persistent-memory.md`
**Depends on:** Phase 2

**Plans:**
- [x] Plan 3.1: PostgreSQL 16 + pgvector schema and reversible migration runner
- [x] Plan 3.2: Domain-scoped memory storage with personal-mode filtering
- [x] Plan 3.3: Non-destructive correction events and source confidence attenuation

---

### Phase 4: Hybrid RAG
**Status:** ✅ Complete
**Objective:** Build hybrid retrieval system combining dense vector embeddings and sparse `pg_trgm` lexical search with reciprocal rank fusion.
**Prompt:** `prompts/phase-04-hybrid-rag.md`
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: Dense vector (pgvector) and sparse lexical (pg_trgm + FTS) retriever signals
- [x] Plan 4.2: Reciprocal Rank Fusion combiner, context token budgeting, and mode-scoped isolation
- [x] Plan 4.3: Document ingestion pipeline, Core ContextBuilder wiring, CLI commands, and test suite

---

### Phase 5: Agent Reasoning, MAAYA Insight & Opposition
**Status:** ✅ Complete
**Objective:** Add multi-step planner, proactive insight generator, and evidence-based decision critic.
**Prompt:** `prompts/phase-05-agent-reasoning.md`
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Intent classification, assumption/risk analysis, and uncertainty calibration
- [x] Plan 5.2: Traceable MAAYA Insight generator and evidence-based opposition engine with real metrics
- [x] Plan 5.3: Mode-aware policy isolation, conditional critic stage, CLI commands, and test suite

---

### Phase 6: Business Operating System
**Status:** ✅ Complete
**Objective:** Implement lightweight personal CRM, project/task tracking, receivables ledger, and commitment engine.
**Prompt:** `prompts/phase-06-business-context.md`
**Depends on:** Phase 5

**Plans:**
- [x] Plan 6.1: Domain models, migration 003, and timestamped status history logger
- [x] Plan 6.2: Client/Requirement, Project/Task dependency graph, and Commitment overdue repositories
- [x] Plan 6.3: Finance repository with ambiguous confirmation, Hinglish NL extractor, and metrics bridge
- [x] Plan 6.4: CLI commands (`clients`, `projects`, `money`, `commitments`), mode isolation, and test suite

---

### Phase 7: Tools & Permissions
**Status:** ✅ Complete
**Objective:** Implement host filesystem tool, terminal execution tool, three-tier permission model, and audit logging.
**Prompt:** `prompts/phase-07-tools-permissions.md`
**Depends on:** Phase 6

**Plans:**
- [x] Plan 7.1: Three-tier permission engine (`AUTO`, `ASK`, `ALWAYS_ASK`, `DENIED`) with non-negotiable hard floors
- [x] Plan 7.2: Mode-narrowed tool permissions (`personal` blocks business, `study` blocks terminal)
- [x] Plan 7.3: Durable redacted tool audit logger to PostgreSQL `tool_audit_log`
- [x] Plan 7.4: Host tools (filesystem, terminal, git, memory) and CLI confirmation hook

---

### Phase 8: Modes, Capture, Memory Review & Obsidian
**Status:** ✅ Complete
**Objective:** Mode-aware behaviors, quick-capture inbox (`maaya note`), memory curation review, one-way Obsidian export, and study tutor mode.
**Prompt:** `prompts/phase-08-modes-capture-obsidian-study.md`
**Depends on:** Phase 7

**Plans:**
- [x] Plan 8.1: Operational mode specialization and prompt context directives (`work`, `personal`, `study`)
- [x] Plan 8.2: Zero-model quick capture inbox with sub-millisecond hot path and offline queue resilience
- [x] Plan 8.3: Memory review digest service with non-destructive curation actions
- [x] Plan 8.4: SuperMemo SM-2 spaced repetition, active recall quiz engine, and pedagogical tutor
- [x] Plan 8.5: Idempotent one-way Obsidian export with drift detection and strict financial exclusion
- [x] Plan 8.6: CLI commands (`mode`, `note`, `inbox`, `review`, `study`, `obsidian`) and test suite

---

### Phase 9: CLI Product Experience
**Status:** ✅ Complete
**Objective:** Build command-center TUI experience, interactive status bar, syntax highlighting, and conversational terminal UX.
**Prompt:** `prompts/phase-09-cli-ux.md`
**Depends on:** Phase 8

**Plans:**
- [x] Plan 9.1: Unified zero-dependency terminal UI engine (`theme.ts`) with ANSI color, boxes, glyphs, and mode badges
- [x] Plan 9.2: Actionable error diagnostics engine (`errors.ts`) and rich confirmation cards
- [x] Plan 9.3: Mode-aware prioritized daily briefing synthesizer (`today.ts`), status reporter, and decision log viewer
- [x] Plan 9.4: Build Kit v2 pre-registered command stubs (`voice`, `backup`, `restore`, `export`, `costs`, `setup`) and executable shims

---

### Phase 10: Voice Companion
**Status:** ✅ Complete
**Objective:** Add configurable low-latency STT and TTS audio pipelines, push-to-talk, conversational interruption, and spoken briefing/note loop.
**Prompt:** `prompts/phase-10-voice.md`
**Depends on:** Phase 9

**Plans:**
- [x] Plan 10.1: Voice config, interfaces, mock provider, sentence streaming chunker, and OS speech provider
- [x] Plan 10.2: Cloud STT/TTS (Groq Whisper, Cloud TTS), audio playback controller, and conversational interruption protocol
- [x] Plan 10.3: Spoken mode switching, Phase 8 inbox voice capture, Phase 7 voice confirmation gates, and daily briefing synthesizer
- [x] Plan 10.4: Conversational correction loop, text/voice session handoff, CLI voice command center, and automated test suite

---

### Phase 11: Proactive Intelligence
**Status:** ✅ Complete
**Objective:** Implement background heartbeat, deadline warnings, daily morning briefing, and quiet hours policy.
**Prompt:** `prompts/phase-11-proactive-intelligence.md`
**Depends on:** Phase 10

**Plans:**
- [x] Plan 11.1: Database schema (migration 006), proactive configuration, and rate limiting with quiet hours
- [x] Plan 11.2: Proactive engine and detection rules (commitments, receivables, blockers, decisions, flashcards)
- [x] Plan 11.3: Multi-channel delivery (CLI today/status/proactive, voice conversational pause queueing, weekly digest)
- [x] Plan 11.4: Comprehensive test suites, end-to-end DoD verification, and architectural decision D-022

---

### Phase 12: Operations, Backup & Integrations
**Status:** 🔄 Ready to Start
**Objective:** Encrypted database backup/restore, token cost auditing, and read-only calendar/email integrations.
**Prompt:** `prompts/phase-12-operations-integrations.md`
**Depends on:** Phase 11

---

### Phase 13: Testing & Evaluation
**Status:** ⬜ Not Started
**Objective:** Run benchmark evaluation suites for retrieval accuracy, agent reasoning, tool sandboxing, and stress tests.
**Prompt:** `prompts/phase-13-testing-evaluation.md`
**Depends on:** Phase 12

---

### Phase 14: Open-Source Launch Prep
**Status:** ⬜ Not Started
**Objective:** Onboarding wizard, `maaya doctor` diagnostic tool, contributor documentation, license audit, and release packaging.
**Prompt:** `prompts/phase-14-open-source-launch.md`
**Depends on:** Phase 13

---

## Progress Summary

| Phase | Status | Objective | Reference |
|---|:---:|---|---|
| 0 | ✅ | Foundation, Architecture & Docker | `prompts/phase-00-foundation.md` |
| 1 | ✅ | Core Runtime Skeleton | `prompts/phase-01-core-runtime.md` |
| 2 | ✅ | Model Providers & Costs | `prompts/phase-02-model-provider.md` |
| 3 | ✅ | Persistent Memory Engine | `prompts/phase-03-persistent-memory.md` |
| 4 | ✅ | Hybrid RAG Engine | `prompts/phase-04-hybrid-rag.md` |
| 5 | ✅ | Reasoning, Insight & Opposition | `prompts/phase-05-agent-reasoning.md` |
| 6 | ✅ | Business OS & CRM | `prompts/phase-06-business-context.md` |
| 7 | ✅ | Host Tools & Permissions | `prompts/phase-07-tools-permissions.md` |
| 8 | ✅ | Modes, Capture & Obsidian | `prompts/phase-08-modes-capture-obsidian-study.md` |
| 9 | ✅ | CLI Command Center | `prompts/phase-09-cli-ux.md` |
| 10 | ✅ | Voice Engine | `prompts/phase-10-voice.md` |
| 11 | ✅ | Proactive Intelligence | `prompts/phase-11-proactive-intelligence.md` |
| 12 | 🔄 | Backup, Export & Operations | `prompts/phase-12-operations-integrations.md` |
| 13 | ⬜ | Benchmark Evaluation Suite | `prompts/phase-13-testing-evaluation.md` |
| 14 | ⬜ | Launch Preparation & Doctor | `prompts/phase-14-open-source-launch.md` |

---

*Last updated: 2026-10-27*

