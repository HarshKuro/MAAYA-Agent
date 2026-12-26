# MAAYA ↔ Freefall Feature Parity Matrix

Every feature in Freefall plus MAAYA's own brain features is tracked here. A row is marked `DONE` only after implementation and verification with passing tests/commands.

| ID | Feature | Freefall Source | Platform | Strategy | Target Branch | Status |
|----|---------|-----------------|----------|----------|---------------|--------|
| F01 | Line-command grammar & streaming parser (`<think>` strip, smart quotes, bullets, aliases) | `commands.py` | Cross-platform | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F02 | Drawing grammar (`box`, `circle`, `ellipse`, `line`, `arrow`, `stroke`, `step`, `label`, `card`, `text`, `pen`, `marker`, `erase`, `clear`, `answer`, `ink`) | `draw.py` | Cross-platform | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F03 | Accessibility element table & `#N` reference resolution | `elements.py`, `commands.py` | Windows/Cross | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F04 | Instant commands (~1ms no-LLM: scroll, tabs, zoom, press, click, type, open, "again"/"a little more") | `instant.py` | Cross-platform | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F05 | Key normalization, combo parser & platform modifier mapping (`ctrl` on Win/Linux, `cmd` on macOS) | `act/keys.py`, `act/mapping.py` | Cross-platform | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F06 | Safe URL/link & open-target validation + typed-text memory | `open_links.py`, `typed_text.py` | Cross-platform | Port | `ff/02-command-grammar` | DONE (`tests/computer-grammar.test.mjs`) |
| F07 | Windows native `ComputerController` (Win32 `SendInput`, mouse, keyboard, open app, clipboard crop) | `act/executor.py`, `act/windows.py` | Windows | Rewrite | `ff/03-computer-control` | DONE (`tests/computer-control.test.mjs`) |
| F08 | 4 Control modes: `dry-run` (default), `background`, `drive`, `guide` (show-only, never clicks) | `act/executor.py`, `protocol/v1` | Windows/Cross | Port | `ff/03-computer-control` | DONE (`tests/computer-control.test.mjs`) |
| F09 | Action verification from real screen/app state (never trust model self-report) | `brain/settle.py`, `act/focus.py` | Windows/Cross | Port | `ff/03-computer-control` | DONE (`tests/computer-control.test.mjs`) |
| F10 | Guide overlay renderer (highlight, circle, arrow, box, label, card, step, answer) | `draw.py`, `app/` | Windows | Rewrite | `ff/03-computer-control` | DONE (`tests/computer-control.test.mjs`) |
| F11 | Computer-use Safety Gate (confirm send/delete/pay/credentials/close/shell, deny rules, unified with `PermissionEngine`) | `safety/gate.py`, `safety/acting.py`, `safety/terminal.py`, `safety/system_items.py` | Cross-platform | Port & Unify | `ff/04-safety-privacy` | DONE (`tests/safety-privacy.test.mjs`) |
| F12 | Global Esc-twice killswitch & user mouse/keyboard pause detector | `safety/killswitch.py`, `act/interrupt_win.py` | Windows/Cross | Port | `ff/04-safety-privacy` | DONE (`tests/safety-privacy.test.mjs`) |
| F13 | Egress disclosure & explicit consent gate (nothing sent before consent) | `safety/egress.py`, `clients/core/src/consent.rs` | Cross-platform | Port | `ff/04-safety-privacy` | DONE (`tests/safety-privacy.test.mjs`) |
| F14 | Privacy & redaction: password-field/manager blocking, untrusted screen-text prompt-injection defense, mode isolation | `privacy.py`, `redact.py`, `safety/permission_prompts.py` | Cross-platform | Port | `ff/04-safety-privacy` | DONE (`tests/safety-privacy.test.mjs`) |
| F15 | Loopback-only binding (`127.0.0.1`) with bearer token & HMAC owner proof | `server/`, `protocol/v1` | Cross-platform | Port | `ff/04-safety-privacy` | DONE (`tests/safety-privacy.test.mjs`) |
| F16 | Continuous change-gated, timestamped screen capture (`ChangeGate`, `FrameRing`) | `capture/capturer.py`, `capture/gate.py`, `capture/ring.py` | Windows/Cross | Rewrite | `ff/05-screen-capture` | DONE (`tests/screen-capture.test.mjs`) |
| F17 | Multi-monitor & DPI-aware display discovery | `capture/displays_win.py` | Windows | Rewrite | `ff/05-screen-capture` | DONE (`tests/screen-capture.test.mjs`) |
| F18 | App exclusion (`--exclude-app`) & Private single-app capture mode (`--private`) | `capture/`, `privacy.py` | Windows/Cross | Port | `ff/05-screen-capture` | DONE (`tests/screen-capture.test.mjs`) |
| F19 | Windows UIA accessibility tree inspection & pre-action re-check | `act/ax.py`, `clients/windows/src/uia.rs` | Windows | Rewrite | `ff/05-screen-capture` | DONE (`tests/screen-capture.test.mjs`) |
| F20 | Fast Decision Engine (`is_for_me`, `is_done`, `is_risky`, `is_stale`: local heuristic, structured, OpenAI, Gemini, fake) | `decide/*.py` | Cross-platform | Port | `ff/06-planner-decisions` | DONE (`tests/planner-decisions.test.mjs`) |
| F21 | Streaming Planner Loop (line-by-line execution as tokens arrive, `StreamGuard`, `SettleDetector`) | `brain/loop.py`, `brain/prompt.py`, `brain/settle.py`, `brain/stream_guard.py` | Cross-platform | Port | `ff/06-planner-decisions` | DONE (`tests/planner-decisions.test.mjs`) |
| F22 | Task Queue & Saved Routines (`task add/activate/dismiss/done`, `routines`) | `tasks/queue.py`, `tasks/routines.py` | Cross-platform | Port | `ff/06-planner-decisions` | DONE (`tests/planner-decisions.test.mjs`) |
| F23 | Any-model providers (`vendor:model`): OpenAI Responses, Anthropic, Gemini, Gemini Computer Use, OpenRouter, DeepSeek, Vercel, Ollama, LM Studio, vLLM, Demo | `providers/*.py` | Cross-platform | Port | `ff/07-providers-catalog` | PENDING |
| F24 | Model Catalog, first-launch best-model picker & per-provider cost tracking | `catalog.py`, `first_model.py`, `tested_models.json` | Cross-platform | Port | `ff/07-providers-catalog` | PENDING |
| F25 | Push-to-talk (key-hold mic only), partial utterance early check, ISO 639-1 language selection | `audio/utterance.py`, `audio/early.py`, `audio/languages.py` | Windows/Cross | Port | `ff/08-voice-pipeline` | PENDING |
| F26 | Local loopback-only Whisper STT (`127.0.0.1`/`::1`, no redirects/proxies) & checksum-verified model download | `audio/stt.py`, `audio/local_speech.py` | Cross-platform | Port | `ff/08-voice-pipeline` | PENDING |
| F27 | Streaming spoken replies (female default, configurable), instant interruption & echo suppression | `audio/voice.py`, `live/echo.py` | Cross-platform | Enhance | `ff/08-voice-pipeline` | PENDING |
| F28 | Full-duplex Live mode (Gemini Live, OpenAI Realtime, Qwen Omni, Fake; tools `act`/`find`/`check`/`say`/`task`, missed-audio warning, off by default) | `live/*.py` | Cross-platform | Port | `ff/09-live-and-extras` | PENDING |
| F29 | Optional Pointer / Dexter gesture lane (`point "Click Apply"`) | `point/*.py` | Cross-platform | Port | `ff/09-live-and-extras` | PENDING |
| F30 | Per-app notes (up to 10 apps, 5 notes each, sent only when target app is active, `maaya notes`) | `app_notes.py` | Cross-platform | Port | `ff/09-live-and-extras` | PENDING |
| F31 | Six Clocks telemetry (JSONL), `maaya replay`, `maaya bench` (`capture`, `provider`, `live`) | `clock.py`, `telemetry.py`, `bench_live.py` | Cross-platform | Port | `ff/10-server-mcp-telemetry` | PENDING |
| F32 | `maaya doctor` with `--ping`, `--ping-spec`, `--stt`, permissions & readiness check | `cli.py`, `app_status.py` | Windows/Cross | Enhance | `ff/10-server-mcp-telemetry` | PENDING |
| F33 | Local Brain WebSocket Server (`ws://127.0.0.1:8765/v1/session`, Protocol v1 JSON + `>BdI` binary media) | `server/*.py`, `protocol/v1` | Cross-platform | Port | `ff/10-server-mcp-telemetry` | PENDING |
| F34 | MCP Server (`maaya mcp`: screen watch, tasks, safe commands through unified gate) | `mcp/__init__.py` | Cross-platform | Port | `ff/10-server-mcp-telemetry` | PENDING |
| F35 | MAAYA Brain Integration (persistent memory, work/personal/study isolation, voice capture, business briefing + spoken corrections, proactive reminders + quiet hours, cost analytics) | MAAYA Core | Cross-platform | Integrate | `ff/11-companion-and-brain` | PENDING |
| F36 | Windows Companion UI, tray, flying target pill, countdown confirm, Stop/Mute, no focus steal, OS Credential Manager, onboarding dry-run, 3 original SVG logos | `app/`, MAAYA | Windows | Build | `ff/11-companion-and-brain` | PENDING |
| F37 | Packaging (Windows installer, Linux/macOS preview scripts, CI workflow, `SHA256SUMS`, SPDX SBOM, `docs/voice.md`) | `packaging/`, `.github/` | Win/Linux/Mac | Build | `ff/12-packaging-hardening` | PENDING |
| F38 | Hardening tests (unplugged mic, network loss, bad key, rate limit, locked screen, prompt injection, soak/race checks) | `tests/` | Cross-platform | Build | `ff/12-packaging-hardening` | PENDING |
