# SPEC.md — Project Specification

> **Status**: `FINALIZED`
>
> ⚠️ **Planning Lock**: Spec is finalized and ready for phase planning and execution.

## Vision
MAAYA is a serious, production-grade, open-source personal AI operating agent. It functions simultaneously as an executive Chief of Staff, persistent memory system, business & technical assistant, study partner, and decision critic with voice-first and CLI-native interfaces. MAAYA is designed to run locally, respect hard domain boundaries, challenge suboptimal decisions with evidence, and execute real tasks on the host system.

## Goals
1. **Persistent Memory System** — Long-term recall with domain scoping (`work`, `personal`, `study`, `global`), contradiction detection, and asynchronous memory extraction.
2. **Host Execution & Real Tools** — Native CLI/TUI and voice companion with filesystem tools, terminal execution, and strict permission gating (`AUTO`, `ASK`, `ALWAYS ASK`).
3. **Business Operating System & Decision Critic** — Lightweight personal CRM, task and commitment management, receivables tracking, and conditional MAAYA Insight/opposition backed by memory.
4. **Local-First & Multi-Model** — Zero lock-in; works with local LLMs (Ollama) or cloud providers (OpenRouter/OpenAI), with PostgreSQL 16 + pgvector for local vector storage.
5. **One-Way Obsidian Integration** — Automated export of memory, logs, and insights into Obsidian markdown without dangerous two-way drift.

## Non-Goals (Out of Scope)
- **No Web Dashboard** — Explicitly out of scope; MAAYA is a native CLI/TUI and voice system.
- **No Chatbot Toy / ChatGPT Clone** — Not a generic conversationalist; no repeating queries back or unprompted sycophancy.
- **No Mandatory Cloud Services** — Fully operable offline without proprietary cloud accounts.
- **No Silent Dangerous Actions** — No background network exfiltration or destructive actions without explicit user confirmation.
- **No Cross-Domain Data Leaks** — Work data never leaks into personal mode without explicit user flags.

## Constraints
- **Platform**: Cross-platform support (Windows, Linux, macOS).
- **Runtime**: Node.js 24+, TypeScript 5+.
- **Database**: PostgreSQL 16 with `pgvector` and `pg_trgm` extensions (Docker port 5433 or local).
- **Secrets Management**: Secrets reside exclusively in `.env` (gitignored) or OS keychain; never committed or printed to logs.
- **Execution Methodology**: Strict GSD wave execution, small atomic conventional commits, empirical verification before marking done.

## Success Criteria
- [ ] Phase 0-14 successfully implemented and verified against their respective Definitions of Done.
- [ ] End-to-end CLI commands (`maaya chat`, `maaya ask`, `maaya note`, `maaya doctor`) functional.
- [ ] Low-latency hybrid RAG (vector + lexical BM25) with mode-scoped retrieval.
- [ ] Comprehensive unit, integration, and agent evaluation test suites passing.

## Technical Requirements

| Requirement | Priority | Notes |
|-------------|----------|-------|
| PostgreSQL 16 + pgvector | Must-have | Local or Docker Compose container binding 127.0.0.1:5433 |
| Multi-Provider LLM Abstraction | Must-have | Supports Ollama, OpenRouter, OpenAI-compatible APIs |
| Domain-Scoped Memory | Must-have | `work`, `personal`, `study`, `global` domains |
| Host Permission Engine | Must-have | Three-tier security model (`AUTO`, `ASK`, `ALWAYS ASK`) |
| Real-time Audio STT/TTS | Should-have | Configurable speech-to-text and text-to-speech providers |
| One-Way Obsidian Sync | Should-have | Writes markdown to `<vault>/MAAYA/` |

---

*Last updated: 2026-10-16*
