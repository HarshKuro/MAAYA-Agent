---
updated: 2026-11-12T23:50:00Z
---

# Project State

## Current Position

**Milestone:** MVP
**Phase:** 11 - Proactive Intelligence
**Status:** complete
**Plan:** Complete

## Last Action

- Phase 11 Proactive Intelligence thoroughly implemented, empirically verified with 19 passing tests across Phase 11 test suites and 135 passing tests overall (0 failures, 0 regressions):
  - Created database migration `006_proactive_intelligence` adding `proactive_notification_log` with citable provenance and `proactive_config` with category mode scopes.
  - Added user preferences and configuration helpers in `@maaya/config` enforcing strict OFF-by-default proactive monitoring, mode scoping, and quiet hours.
  - Implemented `@maaya/monitoring` package:
    - `ProactiveNotificationRepository`: Durable audit persistence, unread notification querying, delivery status tracking, and explainable provenance inspection.
    - `RateLimiter`: Multi-tier spam prevention with in-batch deduplication, entity cooldown (`cooldownMinutes`, default 24h), hourly rate caps (`maxPerHour`, default 3), and quiet hours suppression.
    - `ProactiveEngine`: Central runner evaluating registered detection rules against current system snapshot.
    - `CommitmentDetectionRule`: Detects overdue commitments and approaching deadlines (<24h).
    - `FinancialReceivableRule`: Permission-gated check (>30 days or >₹50,000 threshold) requiring `FINANCIAL` authorization from Phase 7 `PermissionEngine` and strictly isolating `work` mode.
    - `TaskBlockerDetectionRule`: Identifies ready tasks whose dependencies completed and stalled active projects (>14 days inactive).
    - `DecisionConflictDetectionRule`: Semantic contradiction monitor using trigram similarity and negation detection against persistent memories.
    - `StudyFlashcardDetectionRule`: Spaced repetition due card alerts strictly mode-gated to `study` and requiring explicit user opt-in.
    - `WeeklyDigestRule`: Scheduled weekly memory review digest reminder adhering to rate limits and cooldowns.
    - `NotificationDispatcher`: Multi-channel formatting for CLI, clean spoken voice (no `*`, `**`, tables, or arrows), and scheduled digest.
  - Integrated into CLI:
    - `maaya proactive [status|on|off|enable|disable|scan|log]` command center.
    - `maaya today`: Injects high-priority proactive warnings into daily briefing.
    - `maaya status`: Reports proactive intelligence status and pending alert counts.
  - Integrated into Voice:
    - `VoiceSessionAdapter`: Queues proactive alerts and speaks them only at natural idle conversational pauses, never interrupting mid-turn.
  - Authoring tests:
    - `tests/phase11-wave1-monitoring.test.mjs`: Repository, config defaults, rate limiter (4 tests).
    - `tests/phase11-wave2-rules.test.mjs`: All 5 detection rules, permissions, mode isolation (6 tests).
    - `tests/phase11-wave3-integration.test.mjs`: Dispatcher, voice pause queueing, weekly digest (4 tests).
    - `tests/phase11-proactive.test.mjs`: Canonical DoD validation suite (5 tests).
  - Recorded architectural decision `D-022` in `DECISIONS.md`.

## Next Steps

1. Start Phase 12: Operations: Backup, Export, Costs & Read-only Integrations (`prompts/phase-12-operations-integrations.md`).
2. Run `node scripts/phase-status.mjs --require 11`.
3. Run `node scripts/phase-status.mjs --start 12`.
4. Switch to branch `phase/12-operations-integrations`.

## Active Decisions

| Decision | Choice | Made | Affects |
|----------|--------|------|---------|
| D-001 | Docker for infrastructure only (PG16 + pgvector) | 2026-10-16 | Phase 0+ |
| D-007 | PostgreSQL port 5434 to prevent conflict | 2026-10-16 | Phase 0+ |
| D-008 | Composable pipeline stages with short-circuit router | 2026-10-16 | Phase 1+ |
| D-009 | Model provider abstraction with unified streaming and usage metering | 2026-10-18 | Phase 2+ |
| D-010 | Domain-scoped persistent memory with provenance and non-destructive corrections | 2026-10-18 | Phase 3+ |
| D-011 | Four-source hybrid RAG with RRF, mode scoping, and context budgeting | 2026-10-19 | Phase 4+ |
| D-012 | Multi-step agent reasoning, grounded MAAYA insight, opposition with concrete metrics, and mode-aware policies | 2026-10-20 | Phase 5+ |
| D-013 | Business Operating System: domain isolation, confirmation step for ambiguous financials, task dependency graph, and status history audit trail | 2026-10-24 | Phase 6+ |
| D-014 | Host Tools Architecture, Three-Tier Permission Engine with Hard Floors, Interactive Confirmation Hook, and Durable Redacted Audit Logging | 2026-10-25 | Phase 7+ |
| D-015 | Operational Mode Specialization, Zero-Model Quick Capture with Offline Resilience, SuperMemo SM-2 Spaced Repetition, and Idempotent Obsidian Vault Sync with Drift Protection | 2026-10-26 | Phase 8+ |
| D-016 | Unified Terminal UI Rendering Engine, Mode-Aware "today" Briefing Synthesizer, Distinct MAAYA Insight Blocks, and Pre-Registered Future Phase Stubs | 2026-10-26 | Phase 9+ |
| D-017 | Single-Core Voice Engine Architecture, Sentence Streaming Chunker for Sub-Second TTFA, Cross-Platform Female Voice Synthesis, Conversational Interruption Attribution, and Hard Voice Security Floors | 2026-10-27 | Phase 10+ |
| D-018 | Integration of Sarvam AI Indic Speech (Saaras v4, Bulbul v4-flash) and Flagship Reasoning Model (sarvam-105b) | 2026-10-27 | Phase 10+ |
| D-022 | Proactive Background Intelligence, Multi-Channel Delivery, and Explainable Audit Provenance | 2026-11-12 | Phase 11+ |

## Blockers

None.

## Concerns

None. PostgreSQL 16 + pgvector is healthy on port 5434. Full test suite passing cleanly.

## Session Context

- Phases 0 through 11 are fully complete, tested, and verified.
- Proactive intelligence running in work mode with opt-in controls, permission awareness, rate limiting, and multi-channel delivery.
- Repository is ready for Phase 12 (Operations: Backup, Export, Costs & Integrations).
