# Freefall Reference Audit (Step 02)

Audited read-only reference repository at `C:\Users\harsh\Music\maaya-system\freefall\freefall` (version `0.3.1`, MIT License).

## 1. Architecture Summary

Freefall separates its **Brain** (Python 3.11+ in `src/freefall/`) from OS **Clients** (Swift on macOS, Rust on Windows `clients/windows/` and Linux `clients/linux/`) over a local WebSocket (`ws://127.0.0.1:8765/v1/session`) using `protocol/freefall-protocol.v1.json`.

## 2. Windows Capabilities & Limits in Freefall

| Capability | Freefall Reference Status on Windows | Strategy in MAAYA |
|------------|--------------------------------------|-------------------|
| Screen capture (multi-monitor, DPI-aware) | Preview in Rust (`clients/windows/src/win/capture.rs`) + Python `mss` | Native Windows capture in TypeScript + Win32/PowerShell/GDI+ (`@maaya/screen`) |
| Input injection (mouse/keyboard) | Preview in Rust (`clients/windows/src/win/input.rs`) + Python `act/windows.py` | Native Win32 `SendInput`/`SetCursorPos` bridge in `@maaya/computer` |
| Accessibility (UIA) element targeting | Preview in Rust (`clients/windows/src/uia.rs`, `win/ax.rs`) | Windows UI Automation (`System.Windows.Automation`) bridge in `@maaya/screen` |
| Push-to-talk global hotkey | macOS app only (`⌃Space`); Windows CLI is text-only | Windows global hotkey + keyboard hook in `@maaya/voice` & `@maaya/companion` |
| Esc-twice killswitch | `src/freefall/act/interrupt_win.py` + `clients/windows/src/hooks.rs` | Global Esc-twice killswitch & user-input pause in `@maaya/security` |
| On-screen drawing / Guide overlay | macOS only (`x-todo.windows` in protocol v1) | Windows transparent click-through WinForms overlay in `@maaya/computer` & `@maaya/companion` |
| Companion tray app & onboarding | macOS Swift app only; Windows has bare MSI launcher | Native Windows tray/companion + onboarding + OS Credential Manager in `@maaya/companion` |
| Local Whisper STT | `src/freefall/audio/local_speech.py` + `audio/stt.py` (loopback-only) | Ported to `@maaya/voice` with strict loopback enforcement |
| Brain WS Server & MCP Server | `src/freefall/server/` & `src/freefall/mcp/` (dry-run fallback when no client) | Native TypeScript WS Server & MCP Server in `@maaya/server` wired to `MaayaCore` |

## 3. Feature Inventory & Porting Strategy

| Subsystem | Reference Files | Windows Status | Decision |
|-----------|-----------------|----------------|----------|
| Line command grammar & streaming parser | `commands.py`, `draw.py`, `elements.py`, `open_links.py`, `typed_text.py` | Portable | Port to `@maaya/computer` |
| Instant commands (~1ms no-LLM) | `instant.py` | Portable | Port to `@maaya/computer` |
| OS action execution & 4 control modes | `act/executor.py`, `act/windows.py`, `act/keys.py`, `act/mapping.py`, `act/focus.py` | Partial (preview) | Rewrite cleanly in `@maaya/computer` |
| Screen capture, change-gate, ring buffer | `capture/capturer.py`, `capture/gate.py`, `capture/ring.py`, `capture/displays_win.py` | Partial | Rewrite cleanly in `@maaya/screen` |
| Safety gate, killswitch, egress, privacy | `safety/*.py`, `privacy.py`, `redact.py` | Portable | Port & unify with `@maaya/security` |
| Fast decision engine | `decide/*.py` | Portable | Port to `@maaya/planner` |
| Streaming planner loop, tasks, routines | `brain/*.py`, `tasks/*.py`, `app_notes.py` | Portable | Port to `@maaya/planner` |
| Pointer / Dexter gesture lane | `point/dexter.py`, `point/gestures.py`, `point/wire.py` | Portable | Port to `@maaya/planner` |
| Model providers & catalog | `providers/*.py`, `catalog.py`, `first_model.py`, `tested_models.json` | Portable | Port to `@maaya/models` |
| Voice STT/TTS, VAD, early utterance, lang | `audio/*.py` | Partial | Port & merge into `@maaya/voice` |
| Live full-duplex mode | `live/*.py` | Preview | Port to `@maaya/live` |
| Six clocks telemetry, replay, bench, doctor | `clock.py`, `telemetry.py`, `bench_live.py`, `cli.py` | Portable | Port to `@maaya/telemetry` & `apps/cli` |
| Brain WS server & MCP server | `server/*.py`, `mcp/__init__.py`, `protocol/freefall-protocol.v1.json` | Portable | Port to `@maaya/server` |
| Companion UI, onboarding, packaging | `app/`, `clients/windows/packaging/`, `packaging/` | macOS-first | Build Windows-first in `@maaya/companion` & `packaging/` |

## 4. License & Dependency Licenses

Freefall is **MIT Licensed** (`Copyright (c) 2026 Freefall contributors`). Its Python runtime dependencies (`mcp`, `httpx`, `pydantic`, `websockets`, `pillow`, `mss`, `click`, `starlette`, `uvicorn`) are MIT / BSD / Apache-2.0. MAAYA ports all logic cleanly to TypeScript with zero Python runtime requirement for core operation and records attribution in `THIRD_PARTY_NOTICES.md`.
