# MAAYA — Personal AI Operating Agent

```
╭────────────────────────────────────────────────────────╮
│ MAAYA                                                  │
│ Personal Intelligence System                           │
│ Operating Modes: WORK | PERSONAL | STUDY               │
╰────────────────────────────────────────────────────────╯
  ● ONLINE
```

> *"MAAYA should remember enough to know you, understand enough to challenge you, and have enough tools to help you act."*

MAAYA is an open-source, production-grade personal AI operating agent designed as a Chief of Staff, senior technical advisor, and operating system. Operating natively in the terminal with persistent memory, multi-provider model routing, domain-scoped data isolation, and deep host integration, MAAYA is a private command center tailored for founders, engineers, and researchers.

---

## Architecture & Subsystems

```
                                  ┌────────────────────────┐
                                  │   MAAYA CLI / VOICE    │
                                  │   (Unified UI Theme)   │
                                  └───────────┬────────────┘
                                              │
                      ┌───────────────────────┴───────────────────────┐
                      ▼                                               ▼
         ┌─────────────────────────┐                     ┌─────────────────────────┐
         │     Operating Modes     │                     │     Host Capabilities   │
         │  • WORK (Chief of Staff)│                     │  • 3-Tier Permissions   │
         │  • PERSONAL (Relaxed)   │                     │  • Hard-Floor Sandboxing│
         │  • STUDY (Tutor & SM-2) │                     │  • Durable Audit Trail  │
         └────────────┬────────────┘                     └────────────┬────────────┘
                      │                                               │
                      ▼                                               ▼
         ┌─────────────────────────┐                     ┌─────────────────────────┐
         │     Reasoning Engine    │                     │   Business & Capture    │
         │  • Multi-Step Pipeline  │                     │  • Clients & Projects   │
         │  • Grounded Insights    │                     │  • Receivables & Cash   │
         │  • Metrics-Based Oppose │                     │  • Zero-Model Capture   │
         └────────────┬────────────┘                     └────────────┬────────────┘
                      │                                               │
                      └───────────────────────┬───────────────────────┘
                                              ▼
                               ┌─────────────────────────────┐
                               │   PostgreSQL 16 + pgvector  │
                               │   • Hybrid Reciprocal RAG   │
                               │   • Provenance & Audit Log  │
                               │   • Obsidian Vault Sync     │
                               └─────────────────────────────┘
```

### 1. Operating Modes & Strict Domain Isolation
* **`work`**: Chief-of-Staff posture. Briefs operational status, challenges risky assumptions citing live metrics (e.g., active projects, overdue receivables), and enforces missing-fact transparency.
* **`personal`**: Relaxed, conversational companion. Strictly silences business entities and unsolicited critiques.
* **`study`**: Pedagogical Socratic tutor. Delivers 4-part structured explanations (*Core Fact*, *Concrete Example*, *Common Misconception*, *Comprehension Check*) with SuperMemo SM-2 spaced repetition flashcards.

### 2. Prioritized Daily Command Center (`maaya today`)
Synthesizes business entities, overdue receivables, blocking tasks, due commitments, study flashcards, and inbox thoughts into a prioritized briefing ranked by MAAYA's judgment rather than a flat date list.

### 3. Persistent Structured Memory & Correction Auditing
PostgreSQL 16 + `pgvector` dense search + `pg_trgm` lexical search with Reciprocal Rank Fusion ($k=60$). Corrections are non-destructive: prior content is preserved in audit logs, and same-source memory confidence is automatically attenuated.

### 4. Zero-Model Quick Capture Inbox & Offline Resilience
`maaya note` captures thoughts in sub-milliseconds without triggering an LLM on the hot path. If PostgreSQL is offline, notes queue safely to `~/.maaya/offline_inbox.jsonl` and flush automatically upon reconnection.

### 5. Host Tool Sandboxing & Permission Engine
Host tools (`filesystem.*`, `terminal.*`, `git.*`, `memory.*`) are gated by a 3-tier security model:
* `AUTO`: Read-only, safe inspections (`git.status`, `filesystem.read`).
* `ASK`: Modifications requiring confirmation (`filesystem.write`, `git.commit`).
* `ALWAYS_ASK`: Non-negotiable hard floors (`filesystem.delete`, destructive terminal actions).

### 6. Obsidian Knowledge Vault Synchronization
One-way, idempotent export strictly bounded to `<vault>/MAAYA/`. Tracks SHA-256 content hashes, detects vault drift, and excludes sensitive financial records.

### 7. Voice Operating Companion & Bidirectional Continuity (Phase 10)
Hands-free, low-latency conversational voice engine sharing the exact same Core runtime, memory, reasoning, tools, and permissions.
* **DirectShow Hardware Microphone Capture**: Cross-platform audio recording with auto-detection of Bluetooth headsets/earbuds (e.g. CMF Buds, AirPods) and microphone arrays via FFmpeg DirectShow, bypassing legacy WinMM silence bugs.
* **Audio Energy & Silence Metrics**: Root-Mean-Square (RMS) amplitude and peak percentage calculation prevents false transcriptions on muted microphones.
* **Interactive Microphone Switching**: View available hardware inputs with `/devices` and switch microphones mid-session with `/device <name>`.
* **Sentence Streaming Chunker**: Sub-second Time-to-First-Audio (TTFA) with natural punctuation boundary chunking and currency normalization (`₹` $\rightarrow$ `"rupees"`).
* **Interruption-Aware Playback**: Stops speaking immediately when the user speaks or types `s`, preserving cut-off sentence context for conversational corrections.
* **Spoken Mode Switching & Quick Capture**: `"switch to study mode"` with verbal confirmation; `"Maaya, note that..."` routes directly into the Phase 8 inbox repository.
* **Voice Security Hard Floor**: Destructive actions (`EXECUTE`, `DELETE`, etc.) strictly require verbal approval; voice confidence is never authorization.
* **Cross-Platform Providers**: Native OS speech engines (female-default), Sarvam AI (Saaras v4 & Bulbul v4-flash), and local GPU models (Kokoro-82M TTS & faster-whisper STT).
* **Local GPU Acceleration**: Runs Kokoro-82M TTS and faster-whisper STT locally via Docker on dedicated NVIDIA RTX GPUs with zero external API calls.

---

## Local GPU Voice Engine (Kokoro-82M & faster-whisper)

Run high-quality voice interactions 100% locally with zero cloud dependencies on your dedicated NVIDIA GPU (RTX 3050):

```bash
# 1. Start local voice models in Docker (Kokoro TTS on port 8880, faster-whisper STT on port 8881)
docker compose --profile local-voice up -d

# 2. Run interactive voice companion locally
maaya voice -p local

# 3. Ask a single query with local voice input and local spoken output
maaya ask "What are my priorities today?" --voice --voice-provider local
```

---

## Quickstart

### Prerequisites
* **Node.js 20+** (v22+ recommended)
* **Docker & Docker Compose** (for PostgreSQL 16 + pgvector)
* **Git**

### Installation & Launch

```bash
# 1. Clone the repository
git clone https://github.com/HarshKuro/MAAYA-Agent.git
cd MAAYA-Agent

# 2. Install workspace dependencies
npm install

# 3. Configure local environment
cp .env.example .env
# Ensure DATABASE_URL=postgresql://maaya:maayapass@127.0.0.1:5434/maaya
# Add GROQ_API_KEY=gsk_... or use local Ollama / LM Studio

# 4. Start PostgreSQL 16 with pgvector in Docker
npm run db:up

# 5. Build all packages and CLI
npm run build

# 6. Verify system diagnostics
node apps/cli/dist/index.js doctor
```

---

## Command Reference

### Daily Command Center, Chat & Voice
| Command | Description |
|---|---|
| `maaya today` | Prioritized daily command-center briefing (mode-aware) |
| `maaya voice` | Interactive hands-free voice command center (auto-detects local GPU or cloud) |
| `maaya voice local` | 100% Local voice command center (Kokoro-82M TTS + faster-whisper STT on RTX 3050 GPU) |
| `maaya voice cloud` | Cloud voice command center using Sarvam AI (Saaras v4 STT + Bulbul v4-flash TTS) |
| `maaya voice -t <sec>` | Set default voice recording duration (e.g. `maaya voice -t 15`) |
| `maaya voice -s <id>` | Resume active conversation in voice mode with bidirectional session state continuity |
| `maaya voice --briefing` | Automatically generate and speak prioritized daily focus briefing |
| `maaya chat` | Interactive real-time conversational agent with streaming & `/mode` switching |
| `maaya ask "<query>"` | Single-shot query streaming; add `-v` for spoken voice output |
| `maaya ask "<query>" -v` | Ask query and speak response aloud via configured TTS engine |
| `maaya ask -r -v` | Record 10 seconds from microphone, transcribe, and speak response aloud |
| `maaya ask -r 15 -v` | Record custom duration (15s) from microphone and speak response aloud |
| `maaya ask --provider sarvam "<question>"` | Query Sarvam-105b directly with operational context |
| `maaya status` | System status snapshot, active mode, and live operational counts |
| `maaya doctor` | Comprehensive diagnostic preflight and actionable troubleshooting |

### Business Operating System
| Command | Description |
|---|---|
| `maaya clients` | List clients, status badges, and latest recorded requirements |
| `maaya projects` | Active projects, deadlines, budgets, and blocking task dependencies |
| `maaya money` | Financial overview: total receivables, payables, net position, unconfirmed amounts |
| `maaya commitments` | Pending, due-today, and overdue commitment tracker |

### Capture, Review & Study OS
| Command | Description |
|---|---|
| `maaya note "<thought>"` | Sub-millisecond zero-model capture into inbox (with offline queue) |
| `maaya inbox` | Interactive triage queue to classify notes into tasks, memories, or study cards |
| `maaya review [days]` | 7-day memory confidence review, contradiction notices, and audit verification |
| `maaya study explain "<topic>"` | 4-part pedagogical explanation with grounding citations |
| `maaya study review` | Interactive SuperMemo SM-2 flashcard review session |
| `maaya study progress` | Subject retention rates and due cards overview |
| `maaya obsidian sync` | Idempotent vault export to `<vault>/MAAYA/` with drift protection |

### Governance, Memory & Tools
| Command | Description |
|---|---|
| `maaya mode [target]` | View or switch default operating mode (`work`, `personal`, `study`) |
| `maaya decisions [query]` | Inspect architectural decisions log from `DECISIONS.md` |
| `maaya tools` | List registered host tools and risk tiers (`AUTO`, `ASK`, `ALWAYS_ASK`) |
| `maaya audit` | Inspect immutable, secret-redacted tool execution audit trail |
| `maaya memory list` | Query stored persistent memories by domain |
| `maaya memory search "<query>"` | Keyword search across domain memories |
| `maaya db status` | Check PostgreSQL migration versions (001 through 005) |

### Future Phase Surface (Pre-registered)
| Command | Target Phase | Status |
|---|---|---|
| `maaya backup` | Phase 12 | Point-in-time state backup and database snapshot |
| `maaya restore` | Phase 12 | Disaster recovery and state restoration |
| `maaya export` | Phase 12 | Self-sovereign open JSON/CSV data export |
| `maaya costs` | Phase 12 | Token usage and provider financial analytics |
| `maaya setup` | Phase 14 | Guided first-run onboarding wizard |

---

## Testing & Quality Assurance

MAAYA enforces strict automated testing before any phase completion:

```bash
# Run full test suite (112 tests covering Core, Memory, RAG, Reasoning, Business, Tools, Study, CLI, Voice, Sarvam AI, Local Voice)
npm test

# Static type checking
npm run typecheck

# Code formatting and linting
npm run lint
```

---

## Contributing & License

* **[DECISIONS.md](./DECISIONS.md)** — Architectural decision log (append-only record of non-obvious engineering choices).
* **[PROGRESS.md](./PROGRESS.md)** — Single source of truth for phase deliverables and verification evidence.
* **[SECURITY.md](./SECURITY.md)** — Security governance policy.
* **License**: MIT.
