# Changelog

All notable changes to Lead Protocol are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases prior to `v1.8.0` are summarized in
[`README.md` §Version history](README.md#version-history) — archival only, not
re-stated here.

---

## [Unreleased]

## [2.6.0] — 2026-12-20

Kernel 2.3.0 (new takeover guidance for handoff timestamps); git-substrate
module 1.4.1 (README-sync clarification). Run `update` before using the new
CLI's session commands in an existing project; see Compatibility.

### Fixed

- The framework tests installed into a project now run in consumer projects.
  Checks of the Lead Protocol release source and its canonical seeds run only
  in the source checkout marked by `.lead-protocol-source`, and report explicit
  skips elsewhere. Portable kernel, module, validator, migration and fixture
  checks still run everywhere. Every previously shipped test file path is
  kept, so `update` replaces the old copies (issue #63).
- Handoff timestamps accept the explicit `YYYY-MM-DD HH:MM UTC` form and
  canonical ISO 8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`, optional fractional
  seconds) in both the CLI and the Python validator. Both also check that the
  value is a real calendar date and time, and name the accepted forms when
  they reject one (issue #62).
- The CLI writes handoff timestamps in the canonical ISO 8601 UTC form,
  independent of the host time zone (issue #62).
- `update` checks for symbolic links only in the two `.agents` installation
  trees and below them. A symbolic link in a directory above the project no
  longer stops the update; links at or inside the installation roots are
  still refused before anything is written.
- `checkpoint` refuses evidence content problems in the checkpoint body with
  exit code 2, matching the other evidence refusals: a duplicate section, a
  section without a JSON fence, invalid JSON, extra envelope keys, or a schema
  violation. Messages are unchanged, nothing is written, and I/O or
  infrastructure failures still exit 1.
- `checkpoint` and `session close` refuse an `--evidence` file that was read
  but holds invalid JSON or content that fails the evidence schema with exit
  code 2, like the checkpoint body refusals. A file that cannot be read, such
  as a missing path or a directory, and internal failures, such as a missing
  or unparsable evidence schema, still exit 1. Messages are unchanged and
  nothing is written.
- `init` and `update` report what they did to `CLAUDE.md` and `AGENTS.md`:
  created, block added at the top, block replaced, block moved to the top, or
  unchanged. Before, a file that was not rewritten, or an existing file that
  received a new block, was reported as created (PR #60).

### Added

- `.agents/scripts/requirements-test.txt` pins the Python dependencies for the
  framework tests, and the scripts README explains how to run them.
- The kernel's takeover rule explains how to compute elapsed time from each
  timestamp form. The legacy form without a time zone is treated as ambiguous,
  not assumed to be UTC.
- The CLI README explains why a checkpoint body with an unclosed code fence
  cannot take `--evidence`, and how to fix it. The schemas README requires the
  fence-aware evidence parser instead of a regular expression.
- The git-substrate module includes an opt-in GitHub Actions example for its
  README-sync rule. No workflow file ships with the template.
- `init` and `update` warn when `CLAUDE.md` or `AGENTS.md` holds a complete
  Laravel Boost block (`<laravel-boost-guidelines>` …
  `</laravel-boost-guidelines>`). The warning names the file and the Laravel
  Boost setting that sends its guidelines to another file:
  `boost.agents.claude_code.guidelines_path` for `CLAUDE.md`, or
  `boost.agents.<agent>.guidelines_path` for each Boost agent that writes
  `AGENTS.md`. It is advisory: the exit code is unchanged, the Boost block is
  neither moved nor extracted, and the CLI does not edit `config/boost.php`
  or run Artisan. This is the minimum asked in issue #59; automatic
  extraction or redirection is not included.

### Changed

- The git-substrate README-sync rule no longer claims that the template ships
  a CI check. The rule binds authors and reviewers whether or not a project
  automates it.
- The package install smoke runs on Linux, Windows and macOS, and reads the
  packed tarball with Node built-ins instead of a system `tar`. The per-OS job
  names replace the single `Package install smoke / Node 20` check.
- `init` and `update` keep the `<lead-protocol>` block at the top of
  `CLAUDE.md` and `AGENTS.md` instead of appending it after existing content.
  A new block is added at the top, and a block found lower down, for example
  below another tool's guidelines, is moved to the top. The boot procedure is
  then read first and is the part least exposed to instruction size limits,
  such as the byte limit after which Codex stops reading `AGENTS.md`
  (PR #60, related to issue #59).

### Security

- The CLI development lockfile resolves the transitive `fast-uri` dependency
  to 3.1.9 (PR #61). The published package does not bundle the lockfile.

### Compatibility

- No handoff timestamp that is a real date and time in a previously accepted
  form is rejected, and historical timestamps are not rewritten. Values that
  only matched the old shape are now refused by both validators: impossible
  dates or times such as `2026-99-99 99:99`, non-ASCII digits, and a trailing
  newline.
- Run `update` with the new CLI before you use its `session open` or
  `session close` in a project installed by CLI 2.5.0 or earlier. Until
  `update` replaces the project's handoff schema and `validate_state.py`, the
  ISO 8601 timestamp that the new CLI writes fails those older files:
  `session close` still reports success, but `lead-protocol validate` and
  `validate_state.py` then exit 1.
- An older CLI still works in an updated project. It keeps writing the legacy
  `YYYY-MM-DD HH:MM` form, which stays valid but is ambiguous under the
  takeover rule. Its `validate` warns
  `unknown format "lead-protocol-timestamp" ignored` and checks only the shape
  of the timestamp, not the calendar date; the updated `validate_state.py`
  checks both.
- Scripts that expected exit code 1 from `checkpoint` for evidence content
  problems in the body must accept exit code 2.
- Scripts that expected exit code 1 from `checkpoint` or `session close` for
  an `--evidence` file with invalid JSON or schema-invalid content must accept
  exit code 2. Exit code 1 still means that the file could not be read or that
  an internal failure occurred.
- The first `update` of a project whose `CLAUDE.md` or `AGENTS.md` has the
  `<lead-protocol>` block below other content moves the block to the top once;
  later runs leave the files unchanged. Bytes outside the block are kept,
  including other tools' tagged blocks, which stay in their order below it.
  The only bytes removed are the `===` separator and final newline that
  earlier CLI versions wrote around an appended block. A UTF-8 BOM stays at
  the start of the file. Whitespace that CLI versions before 2.2.0 trimmed or
  collapsed when they appended the block is not restored. The CLI neither
  reads nor writes any other tool's configuration.
- `init` and `update` print extra warning lines on standard output, on every
  run, for each of `CLAUDE.md` and `AGENTS.md` that holds a Laravel Boost
  block. Nothing goes to standard error and exit codes are unchanged.

## [2.5.0] — 2026-09-15

Kernel 2.2.0; existing framework rule and schema revisions remain unchanged.

### Fixed

- The bundled helper documentation links to this release's migration guide,
  avoiding a relative link to a directory absent from initialized projects.
- First-run regression checks track the current package identity while retaining
  the historical v2.4.0 setup contract.

### Added

- An optional, read-only Git working-directory check reports uncommitted
  `decisions.jsonl`, `JOURNAL.md` and `LESSONS.md` on the configured default
  branch. It includes staged, unstaged, deleted, untracked and ignored logs.
- Explicit default-branch selection or local `origin/HEAD` discovery, with
  distinct clean, skipped, pending-state and inspection-error outcomes.
- Existing v2.x adoption guidance for history preservation, union attribute
  integration, active-branch reconciliation and semantic merge limitations.

### Compatibility

- Portable state validation remains independent of Git. The optional helper
  uses Python's standard library and invokes Git only when explicitly run.
- Non-default branches, detached HEAD and environments without Git report an
  explicit skip; a skip does not prove that another default-branch working
  directory is clean. The helper performs no writes, commits, stashes or fetches.
- Use it at local session close or in an existing pre-push hook. Fresh CI
  checkouts cannot inspect uncommitted work left on another machine.
- Existing project configuration, logs and actor-local state are preserved
  by the released updater; no handoff or decision schema migration is required.

## [2.4.0] — 2026-09-15

Kernel 2.2.0; CORE 1.7.0; meta-repo 1.2.0; PROJECT_RULES 2.1.0.

### Added

- Project-owned root `INDEX.md` maps questions to canonical files and sections.
  Discovery is on demand, supports bounded historical searches and legacy
  projects without a map, and requires same-session pointer maintenance (PR #55,
  issue #18). The persisted handoff checklist remains eight items.
- Create-only INDEX installation preserves existing regular maps, including
  empty and CRLF files, with source/destination preflight and exclusive creation.
- Instruction-only first-run setup (`§P10`) runs before module loading, preserves
  configured values, clarifies missing required answers, and supports session-only
  deferral and non-interactive warnings without configuration writes (PR #57,
  issue #21; successor to PR #22). The source sentinel never ships to consumers.

### Fixed

- New consumers receive pristine JOURNAL and LESSONS seeds while source histories
  and existing consumer histories remain unchanged. Invalid seed boundaries refuse.
- Quick-start and source-archive installation use sanitized build output rather
  than copying source operational history. Existing installations use update.
- JSONL lookup preserves Unicode separators inside records and later physical-line
  locators while keeping bounded pagination and complete-entry retrieval.
- Native Windows CRLF seed content passes the reviewed package gate with exact
  installed bytes preserved; Python regression fixtures explicitly use UTF-8.

### Compatibility and credits

- The setup gate is an agent instruction contract, not mandatory CLI runtime
  enforcement. Knowledge maps remain project-owned and optional for legacy boot.
- Contributions by @leadsolutions-mike (Mike); first-run setup builds on Leonardo
  Buares's original PR #22. Maintainer corrections retain the original PRs and credit.

## [2.3.0] — 2026-09-14

Kernel 2.1.1; git-substrate module 1.4.0.

### Added

- Optional execution evidence for checkpoints and session-close receipts, with portable schema validation, explicit execution statuses, legacy omission support, and LF/CRLF preservation (PR #51).
- Installed product version becomes the primary status heading; kernel information remains secondary and the JSON contract stays compatible (PR #53).
- Optional Git guidance separates branch ownership from working-directory isolation, preserves serial handoffs, and documents safe cleanup and shared-resource limits (PR #54).
- Append-only integrity validation catches unresolved conflict markers, missing final newlines, and duplicate log headers. Optional Git union attributes cover JOURNAL, LESSONS, and decisions; mutable sessions remain excluded (PR #56, successor to PR #27).
- Union merging remains line-based: identical records may deduplicate and matching Markdown headings may lose entry boundaries. It provides no locking, atomic-entry, or lossless-merge guarantee.

### Compatibility and credits

- State-preserving updates, safe initialization, and installed updater regression coverage from PR #50 remain included.
- Contributions by @leadsolutions-mike (Mike); PR #56 builds on Leonardo Buares's PR #27.

## [2.2.0] — 2026-09-13

Adds state-preserving CLI updates and safer initialization. Kernel remains 2.0.2.

### Added

- Layer-aware CLI `update` with manifest refresh, missing project seeds, preserved
  project/actor state, orphan reporting and a no-write dry-run (PR #26; #25).
  Based on Leonardo Buares's contribution, integrated and hardened by @leadsolutions-mike (PR #50).

### Fixed

- Refuse existing, partial or malformed installs in `init` unless `--force` is
  explicit; force preserves actor-local state, including example-seed collisions (#40).
- Preflight init/update path hazards before writes and refuse symbolic links
  without removing them. Preserve guideline bytes outside managed tags and avoid
  rewriting identical content.

## [2.1.5] — 2026-09-12

Maintenance release correcting CLI validation and strengthening release delivery.
Kernel remains 2.0.2; no migration is required.

### Fixed

- Validate populated handoffs even when prose or fenced examples contain
  pristine-template placeholders. Preserve genuine template skipping and
  existing malformed-file reporting (#49, contributed by @leadsolutions-mike;
  addresses #44).
- All distributable framework Python scripts now carry the consistent
  `SPDX-License-Identifier: Apache-2.0` header, with regression coverage for
  future scripts and the bundled CLI template copy.

### Changed

- Update the repository lockfile to fast-uri 3.1.7 (#48).
- Clarify README positioning and preserve contributor attribution (#41, #42).
- Verify npm publication against the exact release commit and signed provenance,
  then exercise the installed package. Publication retries reuse an existing
  version only after verifying its identity and never replace published contents.
- Document the product's owner-approved stable release workflow: prepare and
  validate contributions before public merge, preserve original PR attribution,
  and verify GitHub/npm delivery before closing related issues. Clarify that
  source version metadata and merged PRs are not proof of completed publication.

## [2.1.4] — 2026-07-20

Correctness patch separating product release identity from independently
versioned framework components and restoring one coherent eight-item handoff
checklist contract.

### Added

- A versioned `.agents/manifest.json` identifies the exact installed product
  release and shipped kernel in both the source and bundled CLI scaffolds.
- Release metadata tooling derives the manifest from canonical package and
  kernel sources and rejects drift across package, lockfile, README, changelog,
  source manifest, and bundled manifest.
- Cross-surface tests keep kernel prose, schema, validator, CLI parser, and
  lifecycle output aligned to the same eight persisted checklist items.

### Fixed

- Human and JSON `status` now report Product Version and Kernel Version
  separately. The legacy JSON `protocolVersion` field remains as a deprecated
  kernel alias for patch compatibility.
- Pre-manifest installations report product version `unknown` and parse the
  kernel explicitly from `PROTOCOL_RULES.md`; `CORE_RULES.md` revision `1.5.0`
  is never reported as protocol identity.
- Branch ordering remains required by the git-substrate workflow but is
  verified from git/PR evidence instead of being misdocumented as a ninth
  persisted handoff field. Existing v2.1.3 handoffs remain valid without
  migration.

## [2.1.3] — 2026-07-20

Corrective patch ensuring the agent-neutral branch convention reaches both the
source scaffold and projects initialized by the npm CLI.

### Fixed

- Generic AI branch guidance now uses the mapped
  `<agent-slug>/<description>` convention instead of treating `claude/*` as
  the default for every agent. A targeted regression test protects the
  scaffold examples from reintroducing a vendor-specific prefix.
- The CLI package now rebuilds and ships those corrected scaffold files in
  `dist/templates/`, so registry-installed `npx ... init` produces the same
  agent-neutral guidance as the repository scaffold.
- Template bundling and package smoke validation now exclude and reject Python
  bytecode/cache artifacts, including repeated-build scenarios.

### Changed

- CLI lifecycle and exact-package smoke checks now run when root scaffold
  inputs change, not only when files already under `cli/` change.

## [2.1.2] — 2026-07-20

Transactional-safety patch publishing the post-v2.1.1 lifecycle hardening from
the public Codex and GPT-5.6 adversarial review.

### Fixed

- `session close` now validates and builds every terminal-handoff field before
  mutating `active_sessions.md`. Invalid multiline or table-unsafe input leaves
  the registry and handoff byte-identical, so a corrected close can be retried.
- Open, checkpoint, and close operations use a fail-closed per-repository
  transaction guard, stronger receipt ownership checks, complete compensation,
  and exact preservation of unrelated peer rows.
- Failed optimistic checkpoint and close mutations no longer leave orphaned
  artifacts, partially closed sessions, or misleading success receipts.
- Packaged templates are sanitized so live source-repository sessions,
  decisions, checkpoints, and pair-local state cannot leak into new consumers.

### Build Week evidence

- The fixes were produced by the public Codex/GPT-5.6 review recorded in
  `docs/build-week-2026/gpt-5.6-lifecycle-review.md` and merged in public PR #34.
- Release `v2.1.1` remains immutable and does not contain these fixes; `v2.1.2`
  is the first npm and GitHub release that includes them.

## [2.1.1] — 2026-07-18

Acceptance-completion patch for public issue #28. The v2.1.0 source release is
preserved; this patch closes the gaps found by a post-merge audit.

### Added

- Human-readable `session open` output now prints the previous status, pending
  step, blockers, and open threads.
- Hosted Node 18 lifecycle CI on macOS in addition to Windows and Ubuntu.
- Deterministic tests for malformed existing handoffs and interrupted-close
  registry rollback. Lifecycle unit coverage is now 7 tests.
- The production tarball smoke test now opens a clean second session, verifies
  the previous terminal handoff, and closes that resumed session.
- README and CLI documentation include a reproducible two-session resume flow.

### Fixed

- Interrupted close restores the owned active-session row when terminal
  handoff replacement fails, and does not emit a misleading close receipt.
- Consecutive sessions from the same pair within one UTC minute retain the
  canonical ID as a base and receive deterministic `-2`, `-3` suffixes instead
  of colliding with preserved receipt filenames.

## [2.1.0] — 2026-07-18

OpenAI Build Week extension. Lead Protocol itself predates the July 13, 2026
submission-period start; this release isolates the new executable lifecycle so
the added work can be evaluated independently.

### Added

- `lead-protocol session open` with actor/agent resolution, safe duplicate-pair
  failure, pair-local `IN_PROGRESS` handoff transition, active-session
  registration, and a JSON boot receipt containing canonical ordered files and
  SHA-256 hashes.
- `lead-protocol checkpoint` with UTC filenames, exclusive creation, active
  session ownership, stdin/file input, and exact-row checkpoint pointer update.
- `lead-protocol session close` with explicit JOURNAL significance, terminal
  handoff fields, checklist confirmation, handoff/decision validation, exact-row
  removal, and a machine-readable close receipt.
- Node test coverage for the full lifecycle, duplicate sessions, peer-row
  preservation, malformed duplicate IDs, CRLF preservation, and JOURNAL guard.
- Production tarball smoke coverage that installs the package into a clean
  project and runs `open -> checkpoint -> close` without rebuilding.

### Safety

- Existing registry prose, newline style, and unrelated peer rows are
  preserved.
- State replacements use byte comparison before sibling-temp replacement and
  fail rather than overwrite concurrent changes.
- Multi-file failures use conditional rollback where safe; partial receipt
  failures are reported and never presented as success.

### Build Week boundary

- Public issue: #28.
- PRs #22, #26, and #27 and their commits predate the submission period and are
  intentionally excluded from this release branch. They require rebase and
  renumbering after 2.1.0.

## [2.0.3] — 2026-06-01

Security patch and public-repo polish. No kernel or schema changes — the
framework `PROTOCOL_RULES.md` version stays at `2.0.0`.

### Fixed

- **Path traversal in `migrate_to_v2.py`** (security): `--actor`, `--agent`,
  `LEAD_PROTOCOL_ACTOR_ID`, and `LEAD_PROTOCOL_AGENT_ID` values are now
  validated against path traversal before being used to construct
  `.agents/local/<actor>/<agent>/`. Values containing `/`, `\`, `:`, `..`,
  or absolute path forms are rejected with a clear error message. A
  belt-and-suspenders destination check verifies the resolved path stays
  under `.agents/local/`. New `TestSlugValidator` and `TestCheckSlugDestination`
  test classes added to `test_migrate_to_v2.py`.

### Changed

- `README.md` Quick Start now clones `v2.0.3` (was `v2.0.1`) and includes a
  comment directing users to the Releases page for the current version number.
  PowerShell `Copy-Item` block added alongside the existing `cp` block for
  Windows users. Version history updated to include `2.0.2` and `2.0.3`.
- `SECURITY.md` scope corrected: supported surface is now the scaffold, JSON
  Schemas, docs, validator, and migration tool. CLI and MCP server are noted
  as planned, not shipped. Supported versions table updated (`Latest published
  release` → Supported; `main` → Development, best effort).
- `CONTRIBUTING.md` "We welcome" section updated: CLI/MCP noted as planned
  surfaces accepting design input via issues, not code contributions yet.
- CI workflow `permissions: contents: read` added at workflow scope to both
  `state-validation.yml` and `readme-sync.yml`.

---

## [2.0.2] — 2026-05-31

Documentation overhaul of the consumer-facing `README.md`. No kernel, schema,
or tooling changes — the framework `PROTOCOL_RULES.md` version stays at `2.0.0`.
This release only restructures and clarifies how the protocol is presented to
new users.

### Changed

- `README.md` opening rewritten for non-technical readers. The tagline is now
  the plain-language analogy ("a shift-change logbook for your AI coding
  assistants"); "The problem" opens with a concrete, relatable scenario instead
  of a list of engineering verbs. Vendor/tooling jargon (mem0, LangGraph, the
  agent-stack diagram) moved into collapsible `<details>` blocks labeled "For
  developers" so beginners are not blocked while developers still find it.
- `README.md` solution section now describes each state file by everyday use
  (handoff = current state, decisions = why, lessons = mistakes not to repeat)
  and embeds the folder-layout diagram immediately, so the product is visible
  before the install instructions.
- "Checking which version you have" now explains that `PROTOCOL_RULES.md` records
  the **kernel** version (a floor, not the release number) — e.g. release
  `2.0.1` ships kernel `2.0.0`. The installed release is the top entry of
  `CHANGELOG.md`. (Partial pre-work for the documentation acceptance criterion
  of #6; the verification tooling remains scoped to v2.1.0.)

### Fixed

- Removed an orphaned "Option 2" heading left over after the duplicate
  `git clone` block was merged into Quick start (now "Alternative").
- "Read the operational manual" link now points to `.agents/CORE_RULES.md`
  (how agents use the protocol) instead of `.agents/modules/README.md` (a
  narrower module index).
- Collapsed the pre-`v1.8.0` version history into a `<details>` block rather
  than moving it out, preserving the `CHANGELOG.md → README.md#version-history`
  back-reference.

## [2.0.1] — 2026-04-23

Bugfix patch from the first external consumer migration. No kernel
changes — the framework `PROTOCOL_RULES.md` version stays at `2.0.0`; this
release patches `migrate_to_v2.py` and tightens `docs/MIGRATION-v2.md`.

### Added

- `migrate_to_v2.py` now accepts `--dry-run` as an explicit no-op alias
  for the default (no `--apply`) behavior. Documented in `MIGRATION-v2.md`
  but previously rejected by argparse.
- Mutual-exclusion check: `--dry-run --apply` errors out cleanly with a
  targeted message instead of silently running one of them.

### Fixed

- `check_rerun_safety()` no longer false-positives on a pristine
  `LESSONS.md` that was copied from the v2 template scaffold. The previous
  heuristic detected the example heading inside the scaffold's code block
  and incorrectly refused the first-ever migration. Replaced with a
  byte-for-byte comparison against the known template scaffold.
- `MIGRATION-v2.md` Step 3 now leads with a prominent callout telling
  AI-agent-driven sessions to always pass `--yes` (the interactive
  confirmation prompt assumes a human at the keyboard and aborts in
  automated contexts).
- `MIGRATION-v2.md` Step 3 now warns that the `--agent` slug seeds the
  per-pair continuity path (`local/<actor>/<agent>/`) permanently — using
  the wrong slug during migration means future sessions read from the
  wrong pair. Fix is a simple `mv`, but the consequence is easy to miss.
- `MIGRATION-v2.md` Step 4 now cross-references the `--yes` callout for
  consumers who skimmed Step 3 and hit the hang.

### References

- Patch PR: #58

---

## [2.0.0] — 2026-04-23

**Three-layer state model** — structural major. Breaking changes to the
on-disk layout. Consumers on `v1.x` must migrate — see
[`docs/MIGRATION-v2.md`](docs/MIGRATION-v2.md).

### Added

- **Three-layer state model** (`PROTOCOL_RULES.md §P3`). Every file under
  `.agents/` belongs to exactly one of: **Framework** (shipped with the
  release), **Project** (versioned with the project), or **Actor × Agent**
  (per-pair, gitignored).
- **`(actor, agent)` as the unit of concurrency.** Claude, Codex, Gemini, and
  Cursor operated by the same human each get their own
  `local/<actor>/<agent>/` — zero overwrite.
- **`JOURNAL.md`** — curated project biography, append-at-tail, for
  structurally significant deliveries only.
- **`LESSONS.md`** — project-level lessons, append-at-tail, grep-by-tag.
- **`AGENTS_MAP.md`** — tool-signature → agent-slug map, maintainer-managed
  (agents propose additions; humans commit).
- **`decisions.jsonl`** — append-only JSONL (one object per line) replaces the
  v1 JSON array form of `decisions.json`.
- **Six-step baseline boot order** — `CORE_RULES.md` → `PROJECT_RULES.md` →
  `modules/<scope>.md` (per `§J8`) → `AGENTS_MAP.md` →
  `sessions/active_sessions.md` → `local/<actor>/<agent>/handoff.md`.
- **`§P-Access` load-on-demand contract** — `PROTOCOL_RULES.md` itself is not
  in the baseline; it loads on demand when `CORE_RULES.md` points there.
- **`modules/meta-repo.md §M-meta-6`** — formal promotion lifecycle
  (IDE ↔ template version invariant, when/how to promote, anti-patterns).
- **`migrate_to_v2.py`** — structural migration tool. Dry-run default,
  interactive lessons split, three-signal rerun guard.
- **8-item session-close checklist** embedded in `handoff.md` (grew from 7).
- **`schemas/decisions.entry.schema.json`** — per-entry schema for
  `decisions.jsonl` (replaces `decisions.schema.json`, which validated the v1
  array form).

### Changed

- **`handoff.md` location** moves from `.agents/agent_log/handoff.md` to
  `.agents/local/<actor>/<agent>/handoff.md`. The file is now per-pair and
  gitignored.
- **`decisions.json` (JSON array) → `decisions.jsonl` (JSONL, append-only).**
  Append at the tail; never rewrite the top; never maintain a manual top-of-file
  index.
- **Append-at-tail rule** is now explicit in `§P3` — applies to `JOURNAL.md`,
  `LESSONS.md`, `decisions.jsonl`, and personal `activity.log`.
- **Checkpoints** (`.agents/checkpoints/`) are shared project-layer state, not
  per-pair. Primary use case: cross-agent second opinion.
- **`CLAUDE.md` / `AGENTS.md`** boot procedure rewritten to the six-step order.

### Removed

- **`.agents/agent_log/`** directory — replaced by the
  `.agents/local/<actor>/<agent>/` layout. `migrate_to_v2.py` handles the move.
- **`decisions.schema.json`** (the array-wrapper schema) — superseded by
  `decisions.entry.schema.json`.
- **Flat, actor-agnostic state** under `.agents/` — incompatible with the
  three-layer model.

### Migration

Automated path:

```bash
python .agents/scripts/migrate_to_v2.py --dry-run
python .agents/scripts/migrate_to_v2.py --apply --actor <id> --agent <slug> --yes
```

Full consumer migration guide: [`docs/MIGRATION-v2.md`](docs/MIGRATION-v2.md).

### References

- Phase 1 (template skeleton + migration tool): PR #44
- Phase 2 (test hardening + CI split): PR #45
- Phase 3 (IDE promotion): PR #51
- Phase 4 (this release): PR #53

---

## [1.9.1] — 2026-04-20

### Changed

- Template cosmetic pass — clarifies opt-in nature of pre-commit tooling
  (header comment + cross-reference in `modules/git-substrate.md`).
- `.agents/scripts/README.md` added, distinguishing framework files
  (validator, tests) from distribution files (pre-commit hook manifest).
- "Validating state files" section reframed so local ad-hoc validation is the
  default path; pre-commit (requires pre-commit.com) and CI (requires GitHub
  Actions) are presented as opt-in layers.

No framework rules changed. Closed via PR #36.

---

## [1.9.0] — 2026-04-20

**Substrate-agnostic kernel + opt-in modules.**

### Added

- `§P9` — module contract in the kernel.
- `modules/git-substrate.md §M-git-1..4` — git / PR / README-sync rules
  extracted from the kernel.
- `modules/meta-repo.md §M-meta-1..6` — meta-repo rules (former `§P8`).
- `PROJECT_RULES.md §J8` fields `Active substrate` and `Active modules`
  (renames the prior `Active optional modules` field).

### Changed

- `PROTOCOL_RULES.md` rewritten as a substrate-neutral kernel (`§P1`–`§P7`).
- Promotion copy list expanded to include `modules/`.

---

## [1.8.3] — earlier

### Added

- CI state validation workflow — GitHub Action runs `validate_state.py` on
  every PR that touches state, schemas, or scripts. Two jobs: IDE root state
  and template pristine baseline.

---

## [1.8.2] — earlier

### Added

- Pre-commit hook integration — Python validator (`validate_state.py`)
  enforces the JSON Schemas against `handoff.md` and `decisions.json`. Ships
  as `.pre-commit-hooks.yaml` for external adoption and a ready
  `.pre-commit-config.yaml` scaffold in the template.
- `§P8` copy list expanded to include `scripts/`.

---

## [1.8.1] — earlier

### Added

- Formal JSON Schemas (`handoff.schema.json`, `decisions.schema.json`) —
  source of truth for the upcoming CLI, pre-commit hook, and CI validator.

### Changed

- `§P8` promotion procedure updated to treat `schemas/` as framework (copied
  verbatim on promotion).

---

## [1.8.0] — earlier

**`§P8` — Meta-repo promotion lifecycle.**

### Added

- Formalized the IDE ↔ template dual-copy model introduced in PR #17.
- Version invariant: `template ≥ IDE` per paired file.
- When/how to promote a tested template version into the IDE.
- Anti-patterns documented (no ad-hoc IDE edits, no multi-minor gaps).
- Scope clause: `§P8` governs meta-repos only, not consumer repos.

Complements the README split (PR #21) and CI dual-sync (PR #22).

---

## Earlier versions

See [`README.md` §Version history](README.md#version-history) for v1.0.0
through v1.7.1. Those releases pre-date the current release model formalized
in `v1.8.0`; their highlights are retained in the README for archival
reference and are not restated here.
