# MAAYA Voice, Screen & Computer Control Architecture (Step 03)

## 1. Architecture Option Comparison

| Option | Effort | Latency | Windows Reliability | Maintenance |
|--------|--------|---------|---------------------|-------------|
| (A) MAAYA calls Freefall as external Python/Rust service | Low initially | High (2 runtimes + IPC/WS hops) | Low (Freefall Windows client is preview, requires Rust + Python 3.11–3.13; host has Python 3.14 and no Rust) | High (two codebases, split brains, split permissions) |
| (B) Native TypeScript port inside MAAYA monorepo + Windows Win32/UIA adapters | High | Lowest (~1ms instant commands, zero cross-runtime hop) | High (runs natively on Node 24 + Windows Win32/UIA/PowerShell/FFmpeg) | Low (single monorepo, unified tests, single brain) |
| (C) Hybrid (TS brain + Python worker) | Medium | Medium | Medium (Python 3.14 wheel incompatibilities with `onnxruntime`) | High |

**Selected Architecture: Option (B) — Native TypeScript Monorepo Integration.**
- **MAAYA Core is the single brain** (`MaayaCore`, `SessionManager`, `ModeRegistry`, `MemoryRepository`, `PermissionEngine`). Voice, screen, planner, live, and computer control are modular adapters inside `packages/`.
- **Windows-first native execution:** Win32 `SendInput`, `SetCursorPos`, `GetForegroundWindow`, GDI+ screen capture, and `System.Windows.Automation` (UIA) run natively on Windows without requiring Rust or C++ compilation, with clean cross-platform interfaces and dry-run/fake backends for deterministic CI testing.

## 2. Core Interfaces

- `AudioInput`: push-to-talk key-hold capture, device discovery, WAV metrics, silence/timeout handling.
- `SpeechToText`: local loopback Whisper (`127.0.0.1`), Faster-Whisper, Sarvam, Groq, Native OS; ISO 639-1 language support.
- `TextToSpeech`: streaming sentence synthesis (female default, configurable), instant cancellation, echo suppression.
- `ScreenCapturer`: change-gated, timestamped multi-monitor capture, ring buffer, app exclusion, private single-app mode, UIA element tree.
- `ComputerController`: executes parsed line commands across `dry-run` (default), `background`, `drive`, and `guide` modes, always gated by `SafetyGate` + `PermissionEngine` and verified from post-action state.

## 3. Unified State Machine

```text
idle -> listening -> thinking -> speaking / acting -> idle
                 \-> confirm -> acting -> idle
any state -> error -> idle
any state --(Esc twice / Stop)--> idle (halts TTS, cancels LLM, releases held keys)
```

## 4. Data Flow & Egress Boundaries

1. **Before consent:** Zero frames, zero audio, zero prompts leave the machine (`EgressConsentManager` blocks all network adapters).
2. **Local-only mode:** `--stt whisper-local` enforces literal loopback (`127.0.0.1` / `::1`), disables redirects and proxies, and refuses Live mode.
3. **Privacy filters:** Password fields (`ControlType.Edit` with `IsPassword=true`), password managers (1Password, Bitwarden, KeePass, LastPass, Dashlane), and `--exclude-app` windows are masked/blocked before capture or model egress.
4. **Prompt injection defense:** All OCR/UIA/screen text is wrapped in untrusted data delimiters and never executed as instructions; SafetyGate independently inspects every parsed command.

## 5. Measurable Targets

- Instant commands (`scroll`, `open`, `press`, `again`): `< 5ms` dispatch latency.
- Line parser incremental emit: `< 1ms` per streamed line.
- Esc-twice killswitch halt: `< 50ms` cancellation of active speech/action queue.
- Default mode: `dry-run` (zero OS input until explicitly enabled).
- Verification: 100% of packages compile (`npm run build`), pass `npm run typecheck`, `npm run lint`, and full automated unit + integration + hardening test suites.
