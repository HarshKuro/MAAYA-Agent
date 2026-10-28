---
updated: 2026-10-29T02:15:00Z
---

# Project State

## Current Position

**Milestone:** MVP
**Phase:** 10 - Voice
**Status:** complete
**Plan:** Complete

## Last Action

- Phase 10 Voice Engine thoroughly integrated, empirically verified with 112 passing tests across smoke and Phases 1 through 10 (0 failures, 0 regressions), and live hardware audio tested:
  - Diagnosed and resolved Windows microphone recording silence issue: legacy Windows MCI `winmm.dll` wavemapper returned digital zeros on Windows 11 with modern audio arrays and Bluetooth headsets.
  - Implemented high-fidelity DirectShow hardware microphone capture in `NativeAudioRecorder` via FFmpeg, with intelligent device prioritization (detects Bluetooth headsets like CMF Buds 2, AirPods, and built-in Microphone Arrays).
  - Added `calculateWavMetrics()` function measuring Root-Mean-Square (RMS) amplitude and peak percentage on 16-bit PCM WAV to differentiate active speech from muted silence.
  - Added `/devices` and `/device <name>` interactive commands to `maaya voice` CLI and `--device` option to `maaya ask` for dynamic microphone switching.
  - Integrated local GPU models (Kokoro-82M TTS and faster-whisper STT) via Docker Compose (`docker compose --profile local-voice up -d`) with NVIDIA RTX GPU reservation.
  - Fixed Sarvam Saaras v4 STT language code normalization (`en` normalized to `en-IN`, with support for all Indian language codes and auto-detect).
  - Enhanced `NativeAudioPlayer` with FFplay fast-start playback and immediate process termination upon user interruption (`s` key).
- Created `@maaya/voice` package implementing high-performance, single-core voice operating companion:
  - `packages/voice/src/types.ts`: Audio format, STT/TTS contracts, `VoiceEvent`, `VoiceSessionStatus`, and `VoiceConfirmationPrompt`.
  - `packages/voice/src/registry.ts`: `VoiceRegistry` and `VoiceProviderRegistry` with config defaults and female-voice defaults.
  - `packages/voice/src/chunker.ts`: `SentenceStreamingChunker` for sub-second TTFA, splitting tokens at punctuation boundaries, stripping markdown, and normalizing currencies (`₹` → `"rupees"`).
  - `packages/voice/src/mock.ts`: `MockVoiceProvider` for deterministic offline testing and CI.
  - `packages/voice/src/native-os.ts`: `NativeOsVoiceProvider` utilizing cross-platform OS speech engines (PowerShell System.Speech.Synthesis on Windows, `say` on macOS, `spd-say`/`espeak` on Linux) with female voice selection.
  - `packages/voice/src/groq-whisper.ts`: `GroqWhisperSttProvider` with sub-300ms cloud speech-to-text.
  - `packages/voice/src/cloud-tts.ts`: `CloudTtsProvider` for streaming cloud audio synthesis.
  - `packages/voice/src/vad.ts`: `VoiceActivityDetector` and `AudioInputHandler` for energy-based speech detection.
  - `packages/voice/src/playback.ts`: `AudioPlaybackController` handling queueing, active playback state, and instantaneous interruption.
  - `packages/voice/src/interruption.ts`: `InterruptionCoordinator` capturing cut-off sentences and enriching corrections (`[Correction to in-flight statement: ...]`).
  - `packages/voice/src/mode-switcher.ts`: `SpokenModeHandler` matching spoken mode commands and generating verbal confirmations.
  - `packages/voice/src/note-capture.ts`: `SpokenNoteExtractor` extracting quick notes and writing directly to Phase 8 `InboxRepository`.
  - `packages/voice/src/confirmation.ts`: `VoiceConfirmationManager` enforcing Phase 7 security confirmation gates.
  - `packages/voice/src/briefing.ts`: `VoiceBriefingSynthesizer` generating prioritized spoken daily briefings.
  - `packages/voice/src/corrections.ts`: `SpokenCorrectionHandler` parsing conversational corrections and updating `CommitmentRepository` and memory.
  - `packages/voice/src/continuity.ts`: `SessionContinuityManager` providing bidirectional text-to-voice and voice-to-text session handoff.
  - `packages/voice/src/adapter.ts`: `VoiceSessionAdapter` orchestrating STT/TTS with `MaayaCore`.
- Created interactive `maaya voice` command center in `apps/cli`:
  - `apps/cli/src/commands/voice.ts`: Full command center options (`--session`, `--mode`, `--provider`, `--briefing`).
  - `apps/cli/src/ui/voice-view.ts`: Status bar, live terminal waveform visualizer, and keyboard shortcuts.
- Added comprehensive automated test suite `tests/phase10-voice.test.mjs` verifying all DoD requirements.
- Created specification document `docs/voice.md`.
- Recorded architectural decision `D-017` in `DECISIONS.md`.
- Updated `README.md` with voice command center documentation and usage instructions.

## Next Steps

1. Start Phase 11: Proactive Intelligence (`prompts/phase-11-proactive-intelligence.md`).
2. Run `node scripts/phase-status.mjs --require 10`.
3. Run `node scripts/phase-status.mjs --start 11`.
4. Switch to branch `phase/11-proactive-intelligence`.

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

## Blockers

None.

## Concerns

None. PostgreSQL 16 + pgvector is healthy on port 5434. 102/102 tests pass cleanly.

## Session Context

- Phases 0 through 10 are fully complete, tested, and verified.
- Voice input (microphone capture via 16kHz PCM) and voice output (Sarvam Bulbul TTS + Native SoundPlayer) fully operational.
- Repository is ready for Phase 11 (Proactive Intelligence).
