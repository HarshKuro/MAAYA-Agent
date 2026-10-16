# MAAYA — Phase 8: Modes, Capture, Memory Review, Obsidian & Study

> **START PROTOCOL — do this first, in order**
> 1. Read `CLAUDE.md`, `prompts/00-master-context.md`, `PROGRESS.md` and `DECISIONS.md`.
> 2. Run `node scripts/phase-status.mjs --require 7`. **If it fails, STOP.** An earlier phase is not truly complete —
>    tell the user which one and why. Do not skip ahead and do not quietly "fix" the earlier phase.
> 3. Run `node scripts/phase-status.mjs --start 8` (marks Phase 8 IN_PROGRESS).
> 4. Create/switch to branch `phase/8-modes-capture-obsidian-study` and work **only on Phase 8**.
>    Commit after every logical step (conventional commits). Do not start Phase 9.

## Objective

Turn the mode foundation from Phase 1 into real behaviour, and add the features that make MAAYA feel personal
and trustworthy: quick capture, a memory review loop, an Obsidian view of memory, and a study mode.
After this phase the three modes (`work`, `personal`, `study`) behave as described in the master context,
memory stays isolated per mode, and the user can see and curate what MAAYA remembers.

## Part A — Mode system (make it real)

- Implement `maaya mode` (show), `maaya mode <work|personal|study>` (set the default), and per-session override.
- Apply `ModeConfig` everywhere it was stubbed: tone overlay in the Context Builder, opposition/insight flags (Phase 5), memory write policy (Phase 3), tool groups (Phase 7), proactive flag (Phase 11 hook).
- **Work mode** — Chief-of-Staff tone. Business updates and briefings come from the Phase 6 entities: overdue receivables, commitments due, stalled projects, clients needing contact. Opposition + Insight on. MAAYA reports what it *knows*; where business data is missing it says so and asks, rather than inventing. (Read-only calendar/email enrichment arrives in Phase 12.)
- **Personal mode** — relaxed, informal, short. No unsolicited critique or insight blocks, no business data, no proactive nudges. It remembers only on request or for clearly important facts. Casual chat must not pollute work memory.
- **Study mode** — patient tutor:
  - Subjects: `maaya study <subject>` starts or resumes a subject; subjects are stored with notes and progress.
  - Every explanation contains a precise **fact**, a concrete **example**, and (where relevant) a common **misconception**.
  - Grounding: prefer the user's ingested study material (Phase 4, `study` domain) and cite it. If an answer is from general model knowledge, label it clearly as unverified. Never invent sources or quotes.
  - Check understanding: `maaya study quiz` (questions on what was covered) and an "explain it back to me" check where the user restates the idea and MAAYA corrects gaps.
  - Flashcards with simple spaced repetition (SM-2 or a documented equivalent): `maaya study review` shows cards due today, records the user's rating, and reschedules.
  - `maaya study progress` shows per-subject coverage, quiz accuracy and what is due.
- Cross-mode access is explicit and visible (see master context). Provide the explicit flag/command and show a clear banner when it is used.

## Part B — Quick capture inbox

- `maaya note "…"` works from **any** mode and returns immediately: it writes the raw text, mode, timestamp and source (cli/voice) to an `inbox_items` table (status `unsorted`) with **no model call on the hot path**.
- If the database is unreachable, append to a local queue file (inside the app data directory, not the repo); flush it into the table when the database returns, with no duplicates and no lost notes. The CLI tells the user plainly which path was used.
- `maaya inbox` lists unsorted items. Triage suggests a destination for each (task, commitment, memory, study fact/flashcard, discard) and the **user confirms** before anything is filed. Filing creates the real entity in the correct domain and marks the item `filed` (keeping a link to what it became); `discard` marks it `discarded`, never hard-deletes.
- Voice capture (Phase 10) must reuse this exact path.

## Part C — Memory review & corrections

- `maaya review` produces a **memory digest** for a period (default: last 7 days): memories created or changed, grouped by mode and type, with confidence, source, and flags for low confidence, contradictions and recent corrections.
- For each item the user can **confirm**, **edit**, **correct**, or **forget**. Use the Phase 3 correction flow; forgetting follows the Phase 3 ownership rules (user-visible, auditable).
- The digest is generated on demand and asynchronously; scheduling it as a reminder is an opt-in Phase 11 feature.

## Part D — Obsidian integration (one-way export)

- Config: `OBSIDIAN_VAULT_PATH` (or config equivalent). MAAYA writes **only inside `<vault>/MAAYA/`**, never anywhere else in the vault, and never outside the vault.
- Layout: `MAAYA/<domain>/<type>/<slug>-<shortid>.md`; study notes under `MAAYA/study/<subject>/`; an `MAAYA/Index.md` linking the sections.
- Each file has YAML frontmatter (`id`, `type`, `domain`, `importance`, `confidence`, `source`, `created`, `updated`, `tags`) and the memory text. People, clients, projects and subjects are written as `[[wikilinks]]` so Obsidian's graph shows the relationships.
- Commands: `maaya obsidian sync` and `maaya obsidian status` (last sync, files written/updated/removed, drift).
- **Sync is idempotent**: a content hash per file means a second run changes nothing. If a memory is forgotten, its file is removed only after the same confirmation rule as Phase 3 and the removal is logged.
- **Excluded types:** configurable list, defaulting to excluding sensitive types such as `FINANCIAL`. Excluded content is never written, not even in frontmatter.
- **PostgreSQL stays the source of truth.** Edits made inside the vault are not synced back in this phase. Detect and report drift (a file whose hash no longer matches what MAAYA wrote) instead of overwriting silently, and offer to re-sync.
- Works with Windows, Linux and macOS paths. Writing into the vault is a filesystem write: enabling the sync is gated by the Phase 7 permission engine (ASK on first enable, recorded in the audit log).
- Sync runs asynchronously after memory changes or on demand; it must never block a reply.

## Deliverables

- Mode behaviour wired through Core, memory, retrieval, reasoning, permissions.
- Packages for study (subjects, quiz, flashcards, scheduler), capture (inbox + offline queue), review (digest), and obsidian (exporter) with clear interfaces.
- Migrations (with `down`) for `inbox_items`, study subjects/cards/reviews, correction events if not already present, and obsidian sync state.
- CLI commands: `maaya mode`, `maaya note`, `maaya inbox`, `maaya review`, `maaya study …`, `maaya obsidian …`.
- Docs: modes, capture, review, Obsidian, study.

## Constraints

- No web UI. No two-way Obsidian sync. No hard-coded vault path or study subjects.
- No model call on the `maaya note` hot path.
- Study content must be grounded or labelled unverified; never fabricate citations.
- Never write secrets or excluded types to the vault.
- Do not widen any Phase 7 permission floor.

## Definition of Done

Every item below is mirrored as a checklist in `PROGRESS.md` and must be ticked with evidence.

- `maaya mode` shows/sets the default mode and a per-session override works; each mode applies its `ModeConfig` (tone, opposition/insight, write policy, tool groups)
- Work mode produces a business briefing from Phase 6 data and says so plainly when data is missing; personal mode never reads business data
- Study mode: `study <subject>`, explanation with fact + example (+ misconception), citations or an "unverified" label, `quiz`, `review` (spaced repetition reschedules), `progress` all work (tests)
- `maaya note` returns without a model call, stores to `inbox_items`, and works in every mode (test)
- Offline queue: with the database stopped, `maaya note` still succeeds, and the note appears exactly once after the database returns (test)
- `maaya inbox` triage requires user confirmation before filing; filed items are linked to the created entity; discard never hard-deletes (test)
- `maaya review` digest lists changed memories with confidence/source flags; confirm, edit, correct and forget all work (test)
- `maaya obsidian sync` writes only inside `<vault>/MAAYA/`, with frontmatter and wikilinks; second sync changes nothing; excluded types are never written (tests)
- Vault drift is detected and reported, not silently overwritten; enabling the sync went through the permission engine and the audit log (test)
- Cross-mode leakage tests from Phases 3–4 still pass with the new mode behaviour
- Tests for this phase's code exist and pass (`npm test`); no regressions in earlier phases
- Typecheck and lint are clean
- Work was committed in small conventional commits throughout the phase (`git log` shows it); no secrets or `.env` committed
- `DECISIONS.md` updated with every non-obvious decision made in this phase
- The End-of-Phase Report is written into this phase's section of `PROGRESS.md`

## Completion Protocol (mandatory — this is how Phase 8 becomes COMPLETE)

1. Run the full checks: `npm test`, `npm run typecheck`, `npm run lint` (and any phase-specific commands). Fix failures; never skip or weaken tests.
2. Open `PROGRESS.md`, section **Phase 8**. For every Definition-of-Done item: verify it by actually running or inspecting something, then change `- [ ]` to `- [x]` and append the evidence (command + result, file, or commit hash). Do not tick anything you have not verified. If an item cannot be met, leave it unticked, record why in `DECISIONS.md`, and tell the user.
3. Fill in the **End-of-Phase Report** in that section: what was created, what changed, what remains, how to run it, how to test it, what Phase 9 should do next.
4. Append any new decisions to `DECISIONS.md`.
5. Run `node scripts/phase-status.mjs --finish 8`. It refuses if any checkbox is unticked.
6. Commit: `git add -A && git commit -m "chore(progress): complete phase 8"`.
7. Run `node scripts/phase-status.mjs --tag 8` (needs a clean working tree) to create the tag `phase-8-complete`.
8. Tell the user the phase is complete (paste the report summary), then **STOP**. Do not begin the next phase. The user will start it in a new run.

Phase 8 counts as complete only when `node scripts/phase-status.mjs --require 8` passes.
