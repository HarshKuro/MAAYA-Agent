# Security Policy

## Reporting Security Issues

If you discover a security vulnerability in MAAYA, please do **not** open a public issue. Email security reports to `security@maaya.local` (or file a private security advisory). We will respond within 48 hours.

## Security Model Overview

MAAYA is designed to operate on the user's host machine with strict security boundaries:

### 1. Three-Tier Permission Classes
Every tool execution falls into one of three permission classes:
- **`AUTO`**: Read-only safe operations (e.g., retrieving memory within the active domain, reading file status).
- **`ASK`**: Modifying operations (e.g., creating a task, writing a note, file edits). Requires interactive terminal confirmation.
- **`ALWAYS_ASK`**: Potentially destructive operations (e.g., database schema changes, volume drops, terminal shell command execution). Unconditionally requires explicit user confirmation.

### 2. Secret Redaction
- All secrets, API keys, and passwords must come from `.env` or the OS keychain.
- Automatic redaction prevents secrets from appearing in terminal output, logs, memory vectors, or git commits.

### 3. Domain Isolation
- Memory and entity storage are domain-isolated (`work`, `personal`, `study`, `global`).
- Sessions in `personal` mode cannot read business CRM records or work domain memories without an explicit, user-specified flag.
