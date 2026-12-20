# modules/git-substrate.md — Git / pull-request substrate rules

> Version: 1.4.1 | Updated: 2026-12-20 | Protocol: Lead Protocol v2.0.1+
> Scope: Opt-in module. Activate via `PROJECT_RULES.md §J8 Active modules: git-substrate`.
> Applies to: repositories hosted on a git platform with pull-request support (GitHub, GitLab, Bitbucket, etc.).

---

This module extends `PROTOCOL_RULES.md` with rules specific to projects whose substrate is git and whose review/approval surface is a pull-request platform. A project that is not on git, or is on git but has no remote, or is on a git remote without PR support, should **not** list this module in `§J8 Active modules`.

## §M-git-1 — Branching (risk-based)

| File type | Branch required? |
|---|---|
| Executable code (`.py`, `.js`, `.ts`, `.html`, `.css`) | Yes |
| Agent configuration (`CORE_RULES.md`, `CLAUDE.md`, `AGENTS.md`, workflow YAML) | Yes |
| Framework files (`PROTOCOL_RULES.md`, `modules/*.md`, `schemas/*`, `scripts/*`) | Yes |
| `AGENTS_MAP.md` (shared, maintainer-managed) | Yes |
| Documentation, logs | No — direct commit allowed |
| Project state files (`JOURNAL.md`, `LESSONS.md`, `decisions.jsonl`, `checkpoints/*`, `sessions/active_sessions.md`) | No — operational project state, direct commit |
| Per-pair state (`local/<actor>/<agent>/*`) | **Never committed** — gitignored per the template `.gitignore` |

Branch names follow the project's convention declared in `PROJECT_RULES.md §J8` (e.g., `<agent-slug>/<description>` for AI-authored work, with the slug resolved through `AGENTS_MAP.md`; `feat/<description>` / `fix/<description>` for human work).

## §M-git-2 — Pull request required

All changes that require branching per §M-git-1 **must use the platform's pull-request workflow**. Direct local merges to the default branch are not allowed for branched work.

Expected flow: `branch → commit → push → PR → merge via platform → delete branch`.

This rule does not apply to:

- Changes with direct commit allowed per §M-git-1 (project state files, docs).
- Repositories without a remote.
- Repositories whose hosting platform does not support pull requests (for those, drop this module from `§J8`).

**Platform branch protection overrides this clause.** When the hosting platform enforces branch protection requiring a pull request for *all* changes to the default branch (including project state files), the platform rule wins — open a short-lived PR even for JOURNAL/decisions updates. The §M-git-1 risk-based table is the module's recommendation, not a hard override of platform policy.

## §M-git-3 — Public-facing documentation sync

When a pull request modifies `.agents/PROTOCOL_RULES.md` (the kernel that shapes the public surface of the protocol), the **same PR** must include an updated `README.md` reflecting the change — no separate follow-up PR.

Rationale: the README is the entry point for external users evaluating the protocol. A merged change to the framework with a stale README misrepresents the project. Keeping both in one PR means one approval covers both, and the author (agent or human) edits the README while context is still fresh.

Enforcement: the rule binds authors and reviewers whenever this module is active, whether or not anything automates it. The template does not ship a README-sync CI check, and `lead-protocol init` / `update` install no `.github/` files, so do not assume such a check exists unless your project added one. Without automation, the reviewer confirms that a PR touching `.agents/PROTOCOL_RULES.md` also updates `README.md`. A project that wants CI enforcement can add the opt-in example workflow described under *Optional tooling that ships with the template* below; it fails the PR when `.agents/PROTOCOL_RULES.md` is touched but `README.md` is not. Override for genuinely internal-only changes: with the example workflow, add the label `readme-sync-not-required` to the PR; without it, state the reason in the PR description (use sparingly — typo fixes, internal clarifications with no external-visible effect).

Scope: this rule applies only to `.agents/PROTOCOL_RULES.md`. Changes to `PROJECT_RULES.md`, operational state files, module files, and docs do not trigger it. A meta-repo may extend this to the template copy — see `modules/meta-repo.md §M-meta-6`.

## §M-git-4 — Commit convention

The `PROTOCOL_RULES §P3` commit convention (`[Agent] <type>: <summary>`) applies verbatim in git. No substrate-specific additions.

## §M-git-5 — `.gitignore` baseline

The template ships a `.gitignore` that ignores `.agents/local/`. This is non-negotiable for git-substrate projects: committing per-pair state leaks personal context and creates spurious merge conflicts on every session. If a project using this module lacks the line `.agents/local/` in its `.gitignore`, treat the omission as a bug and fix it before any session close that would commit state.

## §M-git-6 — Session close ordering before PR merge *(v1.2.0+)*

All session-close state must be committed on the **feature branch** before the pull request is opened. Writing operational state to the default branch after merge is not permitted.

**Rationale:** the default branch is typically protected (all writes require a PR). State committed after merge requires a follow-up PR for files that carry no meaningful code diff, splitting the audit trail from the work it documents and creating noise in the review history.

**Agent rule:** before opening or merging the PR, verify from git and the PR that the applicable close-state commit is on the feature branch and included in the PR head. This is derived workflow evidence, not a ninth persisted checkbox. A session that intentionally spans multiple PRs may remain active between them; its final close state must be present on the final feature branch before that PR is opened. See PROTOCOL_RULES §P3 branch ordering rule for the substrate-neutral statement.

**Reviewer signal:** if a PR modifies only project-layer state files (`JOURNAL.md`, `LESSONS.md`, `decisions.jsonl`) and the description explains it as a post-merge closeout, flag the PR. The correct fix is to reopen the feature branch with the state files included and re-merge.

**Interaction with §M-git-1:** project-layer state files (`JOURNAL.md`, `LESSONS.md`, `decisions.jsonl`) normally allow direct commit without branching. §M-git-6 does not override that — it restricts **when** that direct commit may happen relative to PR lifecycle. When a PR is open for branched work, write your state to the feature branch before merge, not directly to the default branch after.

## §M-git-7 — Concurrent writers: branch and directory isolation

**Prerequisites:** a Git repository and an explicit common `<integration-base>` (prefer a fixed commit ID available to every writer). This guidance is opt-in with this module; it adds no activation requirement for other substrates.

Each concurrent writer must resolve `<agent-slug>` through `.agents/AGENTS_MAP.md`, follow the branch convention in `.agents/PROJECT_RULES.md §J8`, and own a distinct branch and a distinct working directory via Git worktree or separate clone. Different branches in one shared checkout do not isolate concurrent filesystem edits: switching branches changes the same directory beneath every process using it. Writers with the same mapped slug still need distinct branch names when working concurrently.

Treat the default branch as integration-only **only when** project policy, branch protection, or the PR requirements in §M-git-2 require it. Preserve the direct-commit exceptions in §M-git-1 and §M-git-2 where those requirements do not apply.

For one writer, serial handoffs, and non-Git projects, this section adds **no mandatory overhead**. Planning → checkpoint → review → implementation, or implementer → reviewer for the same task, may remain in the same branch/worktree if the handoff is serial, the prior writer pauses, the reviewed state remains stable, and generated files from test runs are coordinated. Never require a worktree per agent, tool, checkpoint, or task merely because identities differ. An optional detached, fixed-commit review worktree can preserve the reviewed state if implementation continues concurrently; coordinate shared resources even then.

### Examples (substitute placeholders before running)

Choose `<branch-a>` and `<branch-b>` as distinct names under §J8 (for example, `<agent-slug>/<description>` with different descriptions). Choose distinct, unused `<directory-a>` and `<directory-b>` paths outside the current checkout. From the existing repository, create both branches from the same explicit base:

```text
git worktree add -b "<branch-a>" "<directory-a>" "<integration-base>"
git worktree add -b "<branch-b>" "<directory-b>" "<integration-base>"
```

Run each writer and its commands in its assigned directory. Alternatively, use two separate clones at distinct, unused paths; the same `<integration-base>` commit must be available in both clones:

```text
git clone "<repository-url>" "<clone-a>"
git -C "<clone-a>" switch -c "<branch-a>" "<integration-base>"
git clone "<repository-url>" "<clone-b>"
git -C "<clone-b>" switch -c "<branch-b>" "<integration-base>"
```

For the optional concurrent review, use an unused directory and the exact commit being reviewed:

```text
git worktree add --detach "<review-directory>" "<review-commit>"
```

### Isolation limits and cleanup

Worktrees are **not locks**, do not make acquisition atomic, and provide no global presence or control plane. `.agents/sessions/active_sessions.md` on different branches is not automatically global or synchronized; coordinate explicitly rather than assuming one branch's registry sees all writers. Issue #5 concerns append-only merge/integrity; issue #19 concerns file locks. This section implements neither mechanism.

Worktrees share Git objects/refs but isolate uncommitted directory state. External files, services, ports, credentials, and storage may remain shared; coordinate their use separately. Separate clones also need this external-resource coordination.

Before cleanup, stop processes using the directory and verify status, including tracked, untracked, and ignored files. Preserve useful work and confirm nothing needed exists only there. Use no hard reset, broad clean, or forced removal. For each worktree, inspect first, then remove only after verification:

```text
git -C "<directory-a>" status --short --untracked-files=all --ignored
git worktree remove "<directory-a>"
```

Repeat for the other worktree or optional review directory after its own verification. If removal refuses, investigate; do not force it. For clones, apply the same status and preservation checks before removing only the intended directory through your platform's normal file operations.

## §M-git-8 — Merge handling for append-only logs *(v1.4.0+)*

`JOURNAL.md`, `LESSONS.md`, and `decisions.jsonl` are append-at-tail (`PROTOCOL_RULES §P3`). Concurrent branch appends can conflict at the tail. Leftover conflict markers must be repaired before further appends.

**Union merge attribute.** The template ships `.agents/.gitattributes` declaring `merge=union` for the three append-only logs. Git's built-in union driver combines conflicting lines without inserting conflict markers in those hunks. It requires no custom driver installation. Relative line order is arbitrary; this is line-based merging, not an entry-preservation or locking guarantee.

**Deliberately excluded from union merge:**

- `sessions/active_sessions.md`: rows are removed on session close, so this file is not append-only. A union merge would silently resurrect removed rows, making closed sessions reappear as live and poisoning the takeover rule. Conflicts here are rare (the file is small and short-lived) and must be resolved by hand.
- `local/**`: per-pair state is gitignored (§M-git-5) and never merged.
- Rules files (`PROTOCOL_RULES.md`, `PROJECT_RULES.md`, modules): edited in place by design; a union merge would concatenate divergent rule text. Normal conflict resolution applies.

**Post-merge validation.** After any merge (or rebase) that touched files under `.agents/`, run the validator before continuing work: `python .agents/scripts/validate_state.py` or `lead-protocol validate`. It detects leftover conflict markers, a missing final newline, and duplicated top-of-file headers. Treat a failure as blocking (fix the state before any new append, per §P3 *Integrity invariants*).

**Limitations (when human review is still required):** Two Markdown appends with the same heading can collapse into one heading followed by both bodies, losing the semantic boundary between entries. Byte-identical JSONL lines can appear only once after a merge; this can also happen when both resulting files are identical, without invoking union. Prefer distinguishable entry headings, such as a timestamp plus actor, agent, and session identifier, and distinct record identities where the schema permits. Unique headings reduce collisions but do not make whole entries atomic or guarantee lossless merges. `merge=union` is line-based and trusts that both sides only appended. If a branch violated §P3 and rewrote earlier lines, union merge can silently combine the rewrite with the original instead of surfacing a conflict. The validator catches structural symptoms, not semantic ones, so a merge that mixes two half-written entries into valid-looking text still needs a human eye. When in doubt, `git log -p` on the state file shows what each side actually changed.

## Optional tooling that ships with the template

These files are included in the template as conveniences for projects whose substrate is `git+github` and that use common Python-ecosystem tooling. They are **opt-in** — deleting them breaks nothing in the kernel or in this module's rules:

- `.pre-commit-config.yaml` (at template root) — pre-commit.com scaffold that wires `validate_state.py` as a pre-commit hook. Safe to delete if you use a different hook manager (husky, lefthook) or no hook manager.
- `.agents/scripts/.pre-commit-hooks.yaml` — hook manifest for publishing this repo as a reusable pre-commit source (so downstream projects can `- repo: https://github.com/…/lead-protocol`). Safe to delete if you are not distributing hooks.

**Opt-in example, not shipped — README-sync CI check (§M-git-3).** No workflow file for this check ships with the template, and the CLI installs no `.github/` files. A GitHub-hosted project that wants §M-git-3 enforced in CI can add a workflow such as `.github/workflows/readme-sync.yml` itself. The example below assumes the PR targets `main` and that `README.md` and `.agents/` sit at the repository root; adapt the branch, paths, and label to your project. Removing it later breaks nothing in the kernel or in this module's rules.

```yaml
name: README sync check
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, labeled, unlabeled]
permissions:
  contents: read
jobs:
  readme-sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - name: Require README.md when .agents/PROTOCOL_RULES.md changes
        if: ${{ !contains(github.event.pull_request.labels.*.name, 'readme-sync-not-required') }}
        env:
          BASE_SHA: ${{ github.event.pull_request.base.sha }}
          HEAD_SHA: ${{ github.event.pull_request.head.sha }}
        run: |
          changed=$(git diff --name-only "$BASE_SHA" "$HEAD_SHA")
          if echo "$changed" | grep -qxF '.agents/PROTOCOL_RULES.md' && ! echo "$changed" | grep -qxF 'README.md'; then
            echo "::error::.agents/PROTOCOL_RULES.md changed but README.md did not (git-substrate §M-git-3)."
            exit 1
          fi
```

The framework validator itself (`.agents/scripts/validate_state.py`) is **not** opt-in — it is part of the framework and runs independently of any hook tooling (e.g., invoked manually or from CI). The migration script `.agents/scripts/migrate_to_v2.py` is also part of the framework (one-time v1.x → v2.0.0 upgrade tool) and not opt-in.

## Relationship to the kernel

- `PROTOCOL_RULES §P3` defines the schema for handoff, decisions, session close — those are substrate-neutral and remain in the kernel.
- `PROTOCOL_RULES §P4` quality checklist references "Commit record follows `[Agent] <type>: <summary>` convention (§P3)" — in a git-substrate project, "commit record" means the git commit.
- When this module is active, the branching (§M-git-1) and PR (§M-git-2) gates apply before any operation that would trigger the session close ritual.
