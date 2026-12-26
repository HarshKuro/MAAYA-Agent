# MAAYA Voice, Screen & Computer Control Guide

## Quickstart (Zero API Key)

```powershell
npm ci
npm run build
node apps/cli/dist/index.js setup --model demo
node apps/cli/dist/index.js run --provider demo --text "scroll down"
```

## Control Modes

- `dry-run` (default): plans commands and logs exact OS events; injects zero input.
- `guide`: draws circles, boxes, arrows, labels, and answer cards; NEVER clicks or types.
- `background`: targets a specific app (`--target-app`) while leaving your cursor undisturbed.
- `drive`: full desktop control (requires `--drive-consent` or `--live`).

## Safety & Privacy Guarantees

1. **Unified Brain & Permissions:** Every voice, Live, MCP, and Brain Server command passes through `MaayaCore` + `PermissionEngine` + `SafetyGate`.
2. **Hard Denies:** Pipe-to-shell (`curl ... | sh`), PowerShell `iex (irm ...)`, recursive destructive deletes, and OS UAC/permission prompts are denied in code.
3. **Always Confirm:** Sending messages, deleting, paying, entering credentials, closing/quitting apps, and terminal typing require explicit confirmation. No answer = NO.
4. **Global Stop:** Press `Esc` once to clear drawings, `Esc` twice within 1 second to halt speech, planning, and input immediately.
5. **Egress Consent:** Zero screen frames or audio leave the machine before explicit user consent via `EgressConsentManager`.
6. **Local-Only Voice:** `whisper-local` sends audio strictly to `127.0.0.1` / `::1`, refuses redirects, sends no API keys, and refuses cloud Live mode.
7. **Password & Prompt-Injection Protection:** Password managers (1Password, Bitwarden, KeePass, etc.) and password fields are blocked from capture/overlay; all screen/UIA text is wrapped in `<UNTRUSTED_SCREEN_DATA>`.

## CLI Reference

- `maaya run --text "..." [--provider vendor:model] [--mode dry-run|guide|background|drive] [--live]`
- `maaya voice [local|cloud|sarvam|os|mock]`
- `maaya serve [--port 8765] [--provider demo]` (loopback `127.0.0.1` + bearer token)
- `maaya mcp [--mode dry-run]` (JSON-RPC 2.0 MCP server over stdio)
- `maaya notes add|list|remove|clear` (per-app instructions, max 10 apps, 5 notes/app)
- `maaya replay <run.jsonl>` (Six Clocks median/p95 table)
- `maaya bench [capture|provider]`
- `maaya diagnostics [--ping] [--ping-spec vendor:model]`
- `maaya setup [--model demo]`
- `maaya costs`
- `maaya companion`
