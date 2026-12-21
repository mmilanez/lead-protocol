# SPDX-License-Identifier: Apache-2.0
"""Unit tests for validate_state.py (v2.0.0 layout).

Run from the repo root:
    pytest .agents/scripts/ -v

Covers parse_handoff_md, is_pristine_handoff, validate_decisions_jsonl,
validate_handoff, and discover_pair_handoffs against the real schemas
shipped in .agents/schemas/.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from validate_state import (
    discover_pair_handoffs,
    find_conflict_markers,
    find_duplicate_h1,
    has_final_newline,
    integrity_errors,
    is_pristine_handoff,
    is_valid_handoff_timestamp,
    parse_handoff_md,
    validate_active_sessions,
    validate_decisions_jsonl,
    validate_handoff,
    validate_markdown_log,
)


# --------------------------------------------------------------------------
# parse_handoff_md
# --------------------------------------------------------------------------


class TestParseHandoffMd:
    def test_valid_handoff_returns_full_dict(self, valid_handoff_md: str) -> None:
        result = parse_handoff_md(valid_handoff_md)
        assert result["version"] == "2.0"
        assert result["updated"] == "2026-04-21"
        assert result["last_agent"] == "[Claude Code / claude-opus-4-7]"
        assert result["timestamp"] == "2026-04-21 23:55"
        assert result["status"] == "STABLE"
        assert result["last_action"] == "Shipped validator unit tests."
        assert result["pending_step"] == "None."
        assert result["blockers_context"] == "None."
        assert "Item A" in result["open_threads"]
        assert len(result["session_close_checklist"]) == 8

    def test_missing_version_line_raises(self, valid_handoff_md: str) -> None:
        broken = valid_handoff_md.replace(
            "> Version: 2.0 | Updated: 2026-04-21\n", ""
        )
        with pytest.raises(ValueError, match="Version/Updated"):
            parse_handoff_md(broken)

    def test_missing_canonical_field_raises(self, valid_handoff_md: str) -> None:
        broken = valid_handoff_md.replace("**Status:** STABLE\n", "")
        with pytest.raises(ValueError, match="Status"):
            parse_handoff_md(broken)

    def test_fewer_than_eight_checkboxes_raises(
        self, valid_handoff_md: str
    ) -> None:
        lines = valid_handoff_md.splitlines(keepends=True)
        kept = 0
        out = []
        for ln in lines:
            if ln.startswith("- ["):
                if kept < 3:
                    out.append(ln)
                    kept += 1
            else:
                out.append(ln)
        broken = "".join(out)
        with pytest.raises(ValueError, match="checklist"):
            parse_handoff_md(broken)

    def test_checkbox_states_x_X_space(self) -> None:
        md = (
            "> Version: 2.0 | Updated: 2026-04-21\n\n"
            "**Last Agent:** [A]\n"
            "**Timestamp:** 2026-04-21 12:00\n"
            "**Status:** STABLE\n"
            "**Last Action:** x\n"
            "**Pending Step:** None.\n"
            "**Blockers/Context:** None.\n"
            "**Open Threads:** None.\n\n"
            "- [x] one\n"
            "- [X] two\n"
            "- [ ] three\n"
            "- [x] four\n"
            "- [x] five\n"
            "- [x] six\n"
            "- [x] seven\n"
            "- [x] eight\n"
        )
        result = parse_handoff_md(md)
        checklist = result["session_close_checklist"]
        values = list(checklist.values())
        assert values[0]["checked"] is True
        assert values[1]["checked"] is True  # [X] uppercase
        assert values[2]["checked"] is False  # [ ] unchecked

    def test_na_in_note_is_detected(self, valid_handoff_md: str) -> None:
        result = parse_handoff_md(valid_handoff_md)
        assert (
            result["session_close_checklist"]["activity_log_updated"].get("na")
            is True
        )

    def test_na_in_body_is_detected(self) -> None:
        md = (
            "> Version: 2.0 | Updated: 2026-04-21\n\n"
            "**Last Agent:** [A]\n"
            "**Timestamp:** 2026-04-21 12:00\n"
            "**Status:** STABLE\n"
            "**Last Action:** x\n"
            "**Pending Step:** None.\n"
            "**Blockers/Context:** None.\n"
            "**Open Threads:** None.\n\n"
            "- [x] item N/A body\n"
            "- [x] two\n"
            "- [x] three\n"
            "- [x] four\n"
            "- [x] five\n"
            "- [x] six\n"
            "- [x] seven\n"
            "- [x] eight\n"
        )
        result = parse_handoff_md(md)
        first = list(result["session_close_checklist"].values())[0]
        assert first.get("na") is True

    def test_note_preserved_verbatim(self, valid_handoff_md: str) -> None:
        result = parse_handoff_md(valid_handoff_md)
        item = result["session_close_checklist"]["activity_log_updated"]
        assert item["note"] == "N/A"

    def test_multiline_open_threads_captured(self, valid_handoff_md: str) -> None:
        result = parse_handoff_md(valid_handoff_md)
        assert "Item A" in result["open_threads"]
        assert "Item B" in result["open_threads"]


# --------------------------------------------------------------------------
# is_pristine_handoff
# --------------------------------------------------------------------------


class TestIsPristineHandoff:
    def test_yyyy_mm_dd_marker(self) -> None:
        assert is_pristine_handoff("> Version: 1.0 | Updated: YYYY-MM-DD") is True

    def test_placeholder_agent_marker(self) -> None:
        assert is_pristine_handoff("**Last Agent:** [Your Agent Signature]") is True

    def test_filled_handoff_is_not_pristine(self, valid_handoff_md: str) -> None:
        assert is_pristine_handoff(valid_handoff_md) is False


# --------------------------------------------------------------------------
# is_valid_handoff_timestamp — issue #62
#
# Three accepted shapes: legacy minute precision (no timezone, ambiguous),
# legacy minute precision with explicit UTC marker, and canonical ISO 8601
# UTC (with or without fractional seconds). Shape alone is not enough —
# every accepted value must also be a real calendar date and clock time.
# --------------------------------------------------------------------------


class TestIsValidHandoffTimestamp:
    def test_legacy_minute_precision_is_valid(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31 00:16") is True

    def test_legacy_minute_precision_with_explicit_utc_is_valid(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31 00:16 UTC") is True

    def test_canonical_iso_utc_is_valid(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31T00:16:00Z") is True

    def test_canonical_iso_utc_with_fractional_seconds_is_valid(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31T00:16:00.000Z") is True

    def test_iso_without_z_is_rejected(self) -> None:
        # No timezone marker at all — ambiguous and unsupported, unlike the
        # legacy space-separated form which is grandfathered explicitly.
        assert is_valid_handoff_timestamp("2026-10-31T00:16:00") is False

    def test_offset_timezone_is_rejected(self) -> None:
        # Only 'Z' and the legacy ' UTC' suffix are accepted — a numeric
        # offset is an unsupported timezone form per the issue's acceptance
        # criteria ("malformed or unsupported timezone forms").
        assert is_valid_handoff_timestamp("2026-10-31T00:16:00+00:00") is False

    def test_impossible_month_and_time_are_rejected(self) -> None:
        # The exact reproduction from issue #62: shape matches digit-only
        # placeholders but the calendar date and clock time do not exist.
        assert is_valid_handoff_timestamp("2026-99-99 99:99") is False

    def test_nonleap_february_29_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("2026-02-29 12:00") is False

    def test_leap_year_february_29_is_valid(self) -> None:
        assert is_valid_handoff_timestamp("2024-02-29 12:00") is True

    def test_hour_24_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31 24:00") is False

    def test_minute_60_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31 00:60") is False

    def test_trailing_junk_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31 00:16 UTC trailing") is False

    def test_date_only_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("2026-10-31") is False

    def test_empty_string_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp("") is False

    def test_non_string_is_rejected(self) -> None:
        assert is_valid_handoff_timestamp(None) is False
        assert is_valid_handoff_timestamp(20261031) is False

    # Parity with the TypeScript validator (cli/src/lib/validator.ts): JS
    # `\d` is ASCII-only and an unflagged `$` never matches before a
    # trailing newline. Python's `\d` matches any Unicode decimal digit and
    # `re.match(...$)` tolerates one trailing '\n', so both must be pinned.
    @pytest.mark.parametrize(
        "timestamp",
        [
            "\u0662\u0660\u0662\u0666-10-31 00:16",  # Arabic-Indic year
            "2026-1\u0660-31 00:16",  # one Arabic-Indic digit in the month
            "2026-10-31 \uff10\uff10:16 UTC",  # fullwidth digits in the hour
            "2026-10-31T00:16:0\u0660Z",  # Arabic-Indic digit in the seconds
            "2026-10-31T00:16:00.\u0660\u0660\u0660Z",  # non-ASCII fraction
        ],
    )
    def test_non_ascii_digits_are_rejected(self, timestamp: str) -> None:
        assert is_valid_handoff_timestamp(timestamp) is False

    @pytest.mark.parametrize(
        "timestamp",
        [
            "2026-10-31 00:16\n",
            "2026-10-31 00:16 UTC\n",
            "2026-10-31T00:16:00Z\n",
            "2026-10-31T00:16:00.000Z\n",
        ],
    )
    def test_trailing_newline_is_rejected(self, timestamp: str) -> None:
        assert is_valid_handoff_timestamp(timestamp) is False


# --------------------------------------------------------------------------
# validate_decisions_jsonl
# --------------------------------------------------------------------------


class TestValidateDecisionsJsonl:
    def test_valid_jsonl_no_errors(
        self,
        tmp_path: Path,
        decisions_entry_schema: dict,
        valid_decision_entry: dict,
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text(
            json.dumps(valid_decision_entry) + "\n", encoding="utf-8"
        )
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert errors == []

    def test_empty_file_is_valid(
        self, tmp_path: Path, decisions_entry_schema: dict
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text("", encoding="utf-8")
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert errors == []

    def test_blank_lines_are_skipped(
        self,
        tmp_path: Path,
        decisions_entry_schema: dict,
        valid_decision_entry: dict,
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text(
            "\n" + json.dumps(valid_decision_entry) + "\n\n",
            encoding="utf-8",
        )
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert errors == []

    def test_malformed_line_reports_error_with_lineno(
        self, tmp_path: Path, decisions_entry_schema: dict
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text("{not json\n", encoding="utf-8")
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert len(errors) == 1
        assert "invalid JSON" in errors[0]
        assert ":1:" in errors[0]

    def test_missing_required_field_reports_error(
        self,
        tmp_path: Path,
        decisions_entry_schema: dict,
        valid_decision_entry: dict,
    ) -> None:
        bad = dict(valid_decision_entry)
        del bad["rationale"]
        path = tmp_path / "decisions.jsonl"
        path.write_text(json.dumps(bad) + "\n", encoding="utf-8")
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert any("rationale" in e for e in errors)

    def test_multiple_lines_one_bad_reports_only_the_bad_one(
        self,
        tmp_path: Path,
        decisions_entry_schema: dict,
        valid_decision_entry: dict,
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        bad = dict(valid_decision_entry)
        del bad["rationale"]
        path.write_text(
            json.dumps(valid_decision_entry) + "\n"
            + json.dumps(bad) + "\n"
            + json.dumps(valid_decision_entry) + "\n",
            encoding="utf-8",
        )
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert len(errors) == 1
        assert ":2:" in errors[0]


# --------------------------------------------------------------------------
# Structural integrity checks (§P3 append-at-tail invariants)
# --------------------------------------------------------------------------


class TestFindConflictMarkers:
    def test_clean_text_has_no_markers(self) -> None:
        assert find_conflict_markers("# Title\n\nBody text.\n") == []

    def test_all_four_marker_kinds_detected(self) -> None:
        text = (
            "<<<<<<< HEAD\n"
            "ours\n"
            "||||||| merged common ancestors\n"
            "base\n"
            "=======\n"
            "theirs\n"
            ">>>>>>> feature-branch\n"
        )
        assert find_conflict_markers(text) == [1, 3, 5, 7]

    def test_marker_must_start_at_column_zero(self) -> None:
        assert find_conflict_markers("  <<<<<<< HEAD\n") == []

    def test_shorter_runs_are_not_markers(self) -> None:
        # Six characters is not a git conflict marker.
        assert find_conflict_markers("<<<<<<\n======\n>>>>>>\n") == []

    def test_longer_equals_run_is_not_a_marker(self) -> None:
        # A setext underline longer than seven equals must not trigger.
        assert find_conflict_markers("========\n") == []


class TestHasFinalNewline:
    def test_empty_file_is_fine(self) -> None:
        assert has_final_newline("") is True

    def test_trailing_newline_is_fine(self) -> None:
        assert has_final_newline('{"a":1}\n') is True

    def test_missing_newline_detected(self) -> None:
        assert has_final_newline('{"a":1}') is False


class TestFindDuplicateH1:
    def test_single_h1_is_fine(self) -> None:
        assert find_duplicate_h1("# JOURNAL.md\n\n## 2026-07-07 | entry\n") == []

    def test_duplicated_h1_reports_second_occurrence(self) -> None:
        text = "# JOURNAL.md\n\nbody\n\n# JOURNAL.md\n"
        assert find_duplicate_h1(text) == [5]

    def test_h1_inside_fenced_block_ignored(self) -> None:
        text = "# LESSONS.md\n\n```\n# example header inside a fence\n```\n"
        assert find_duplicate_h1(text) == []

    def test_h2_entries_do_not_count(self) -> None:
        text = "# JOURNAL.md\n\n## 2026-07-06 | a\n\n## 2026-07-07 | b\n"
        assert find_duplicate_h1(text) == []


class TestValidateMarkdownLog:
    def test_pristine_template_passes(self, tmp_path: Path) -> None:
        path = tmp_path / "JOURNAL.md"
        path.write_text(
            "# JOURNAL.md (Project biography)\n\nBody.\n", encoding="utf-8"
        )
        assert validate_markdown_log(path) == []

    def test_conflict_marker_reported_with_lineno(self, tmp_path: Path) -> None:
        path = tmp_path / "LESSONS.md"
        path.write_text(
            "# LESSONS.md\n<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> b\n",
            encoding="utf-8",
        )
        errors = validate_markdown_log(path)
        assert any("conflict marker" in e and ":2:" in e for e in errors)

    def test_missing_final_newline_reported(self, tmp_path: Path) -> None:
        path = tmp_path / "JOURNAL.md"
        path.write_text("# JOURNAL.md\n\n## entry", encoding="utf-8")
        errors = validate_markdown_log(path)
        assert any("final newline" in e for e in errors)

    def test_duplicated_h1_reported(self, tmp_path: Path) -> None:
        path = tmp_path / "JOURNAL.md"
        path.write_text("# JOURNAL.md\n\nbody\n\n# JOURNAL.md\n", encoding="utf-8")
        errors = validate_markdown_log(path)
        assert any("duplicated top-level header" in e for e in errors)


class TestValidateActiveSessions:
    def test_clean_registry_passes(self, tmp_path: Path) -> None:
        path = tmp_path / "active_sessions.md"
        path.write_text(
            "# active_sessions.md (sessions currently live)\n\n| a |\n",
            encoding="utf-8",
        )
        assert validate_active_sessions(path) == []

    def test_conflict_marker_reported(self, tmp_path: Path) -> None:
        path = tmp_path / "active_sessions.md"
        path.write_text("<<<<<<< HEAD\n| row |\n", encoding="utf-8")
        errors = validate_active_sessions(path)
        assert any("conflict marker" in e for e in errors)

    def test_missing_final_newline_is_not_an_error_here(
        self, tmp_path: Path
    ) -> None:
        # active_sessions.md is not append-only (rows are removed on close),
        # so the final-newline invariant is deliberately not enforced.
        path = tmp_path / "active_sessions.md"
        path.write_text("# header\n| row |", encoding="utf-8")
        assert validate_active_sessions(path) == []


class TestDecisionsIntegrity:
    def test_conflict_markers_short_circuit_schema_pass(
        self, tmp_path: Path, decisions_entry_schema: dict
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text(
            '<<<<<<< HEAD\n{"not": "validated"}\n=======\n>>>>>>> b\n',
            encoding="utf-8",
        )
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert errors
        assert all("conflict marker" in e for e in errors)

    def test_missing_final_newline_reported_alongside_schema_pass(
        self,
        tmp_path: Path,
        decisions_entry_schema: dict,
        valid_decision_entry: dict,
    ) -> None:
        path = tmp_path / "decisions.jsonl"
        path.write_text(json.dumps(valid_decision_entry), encoding="utf-8")
        errors = validate_decisions_jsonl(decisions_entry_schema, path)
        assert len(errors) == 1
        assert "final newline" in errors[0]

    def test_integrity_errors_helper_composes_all_checks(self) -> None:
        text = "# H\n\n# H\n<<<<<<< HEAD\nbody"
        errors = integrity_errors(
            Path("f.md"), text, check_newline=True, check_h1=True
        )
        kinds = "\n".join(errors)
        assert "conflict marker" in kinds
        assert "final newline" in kinds
        assert "duplicated top-level header" in kinds


class TestHandoffIntegrity:
    def test_conflict_marker_beats_pristine_skip(
        self, tmp_path: Path, handoff_schema: dict
    ) -> None:
        # Even a template-looking handoff is corrupted if markers are present.
        path = tmp_path / "handoff.md"
        path.write_text(
            "<<<<<<< HEAD\n> Version: 1.0 | Updated: YYYY-MM-DD\n",
            encoding="utf-8",
        )
        errors = validate_handoff(handoff_schema, path)
        assert any("conflict marker" in e for e in errors)


# --------------------------------------------------------------------------
# validate_handoff
# --------------------------------------------------------------------------


class TestValidateHandoff:
    def test_valid_handoff_no_errors(
        self, tmp_path: Path, handoff_schema: dict, valid_handoff_md: str
    ) -> None:
        path = tmp_path / "handoff.md"
        path.write_text(valid_handoff_md, encoding="utf-8")
        errors = validate_handoff(handoff_schema, path)
        assert errors == []

    def test_pristine_handoff_skipped(
        self,
        tmp_path: Path,
        handoff_schema: dict,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        path = tmp_path / "handoff.md"
        path.write_text(
            "> Version: 1.0 | Updated: YYYY-MM-DD\n"
            "**Last Agent:** [Your Agent Signature]\n",
            encoding="utf-8",
        )
        errors = validate_handoff(handoff_schema, path)
        assert errors == []
        captured = capsys.readouterr()
        assert "pristine template" in captured.err

    def test_parse_error_reported(
        self, tmp_path: Path, handoff_schema: dict
    ) -> None:
        path = tmp_path / "handoff.md"
        path.write_text("no version line here at all\n", encoding="utf-8")
        errors = validate_handoff(handoff_schema, path)
        assert len(errors) == 1
        assert "parse error" in errors[0]

    @pytest.mark.parametrize(
        "timestamp",
        [
            "2026-10-31 00:16",
            "2026-10-31 00:16 UTC",
            "2026-10-31T00:16:00Z",
            "2026-10-31T00:16:00.000Z",
        ],
    )
    def test_accepts_every_documented_timestamp_form(
        self, tmp_path: Path, handoff_schema: dict, valid_handoff_md: str, timestamp: str
    ) -> None:
        # Issue #62 reproduction table: the UTC-suffixed and ISO forms were
        # rejected by the pre-fix schema even through a real parsed handoff.
        handoff = valid_handoff_md.replace(
            "**Timestamp:** 2026-04-21 23:55\n", f"**Timestamp:** {timestamp}\n"
        )
        path = tmp_path / "handoff.md"
        path.write_text(handoff, encoding="utf-8")
        assert validate_handoff(handoff_schema, path) == []

    @pytest.mark.parametrize(
        "timestamp",
        [
            "2026-99-99 99:99",
            "2026-02-29 12:00",
            "2026-10-31T00:16:00",
            "2026-10-31T00:16:00+00:00",
            "2026-10-31",
            # Python/TypeScript parity: the CLI rejects non-ASCII digits.
            "\u0662\u0660\u0662\u0666-10-31 00:16",
            "2026-1\u0660-31 00:16",
        ],
    )
    def test_rejects_impossible_or_unsupported_timestamp_forms(
        self, tmp_path: Path, handoff_schema: dict, valid_handoff_md: str, timestamp: str
    ) -> None:
        # Issue #62: the pre-fix schema accepted shape-only garbage like
        # '2026-99-99 99:99' because the pattern never checked the calendar.
        handoff = valid_handoff_md.replace(
            "**Timestamp:** 2026-04-21 23:55\n", f"**Timestamp:** {timestamp}\n"
        )
        path = tmp_path / "handoff.md"
        path.write_text(handoff, encoding="utf-8")
        errors = validate_handoff(handoff_schema, path)
        assert errors != []
        assert any("timestamp" in e for e in errors)
        # The rejection names every accepted form, so a user knows how to fix it.
        assert any(
            "YYYY-MM-DDTHH:MM:SSZ" in e and "YYYY-MM-DD HH:MM UTC" in e for e in errors
        )


# --------------------------------------------------------------------------
# discover_pair_handoffs
# --------------------------------------------------------------------------


class TestDiscoverPairHandoffs:
    def test_no_local_dir_returns_empty(self, tmp_path: Path) -> None:
        agents = tmp_path / ".agents"
        agents.mkdir()
        assert discover_pair_handoffs(agents) == []

    def test_walks_actor_and_agent_subdirs(self, tmp_path: Path) -> None:
        agents = tmp_path / ".agents"
        (agents / "local" / "alice@laptop" / "claude").mkdir(parents=True)
        (agents / "local" / "alice@laptop" / "claude" / "handoff.md").write_text(
            "stub", encoding="utf-8"
        )
        (agents / "local" / "alice@laptop" / "codex").mkdir(parents=True)
        (agents / "local" / "alice@laptop" / "codex" / "handoff.md").write_text(
            "stub", encoding="utf-8"
        )
        (agents / "local" / "joao@laptop" / "claude").mkdir(parents=True)
        (agents / "local" / "joao@laptop" / "claude" / "handoff.md").write_text(
            "stub", encoding="utf-8"
        )
        found = discover_pair_handoffs(agents)
        assert len(found) == 3
        # deterministic ordering by actor then agent
        names = [p.parent.parent.name + "/" + p.parent.name for p in found]
        assert names == [
            "alice@laptop/claude",
            "alice@laptop/codex",
            "joao@laptop/claude",
        ]

    def test_skips_actor_dirs_without_agent_handoffs(
        self, tmp_path: Path
    ) -> None:
        agents = tmp_path / ".agents"
        (agents / "local" / "alice@laptop" / "claude").mkdir(parents=True)
        # no handoff.md → not discovered
        assert discover_pair_handoffs(agents) == []


# --------------------------------------------------------------------------
# Pre-commit hook file regex — Phase 3 closeout gap
#
# .pre-commit-config.yaml gates the hook on
#   ^\.agents/(decisions\.jsonl|local/[^/]+/[^/]+/handoff\.md)$
# Phase 2 only exercised the decisions.jsonl branch directly. The handoff
# branch is important because per-pair handoffs are the state file that
# contributors touch most often — if the regex rejects them silently, the
# hook never fires and bad schema lands on main.
# --------------------------------------------------------------------------

import re


class TestPreCommitFileRegex:
    """Mirror the regex from .pre-commit-config.yaml's `files:` key
    (kept in sync by hand — there is no shared constant). The assertion
    enumerates exactly what the hook will and will not match."""

    # Keep this literal byte-identical to the one in the YAML (the YAML
    # double-escapes the backslashes because they sit inside a double-quoted
    # scalar, so `\.` in regex is written `\\.` on disk).
    PRE_COMMIT_FILES_REGEX_YAML_LITERAL = (
        r"^\\.agents/(decisions\\.jsonl|JOURNAL\\.md|LESSONS\\.md"
        r"|sessions/active_sessions\\.md|local/[^/]+/[^/]+/handoff\\.md)$"
    )
    # What `re.compile()` sees after the YAML parser un-escapes one layer.
    PRE_COMMIT_FILES_REGEX = (
        r"^\.agents/(decisions\.jsonl|JOURNAL\.md|LESSONS\.md"
        r"|sessions/active_sessions\.md|local/[^/]+/[^/]+/handoff\.md)$"
    )

    @pytest.fixture
    def regex(self) -> re.Pattern[str]:
        return re.compile(self.PRE_COMMIT_FILES_REGEX)

    def test_yaml_regex_matches_source_of_truth(self, source_root: Path) -> None:
        """If the YAML ever changes, this test fails and forces an update.
        The source of truth is `.pre-commit-config.yaml` — the
        optional file consumers can copy or customize."""
        yaml_path = source_root / ".pre-commit-config.yaml"
        text = yaml_path.read_text(encoding="utf-8")
        # Match the exact `files:` line (no quotes-agnostic matching — if the
        # YAML rewrites the line, the test should notice).
        assert (
            f'files: "{self.PRE_COMMIT_FILES_REGEX_YAML_LITERAL}"' in text
        ), ".pre-commit-config.yaml regex drifted from the unit test constant"

    def test_decisions_jsonl_matches(self, regex: re.Pattern[str]) -> None:
        assert regex.match(".agents/decisions.jsonl")

    def test_append_only_logs_and_sessions_registry_match(
        self, regex: re.Pattern[str]
    ) -> None:
        assert regex.match(".agents/JOURNAL.md")
        assert regex.match(".agents/LESSONS.md")
        assert regex.match(".agents/sessions/active_sessions.md")

    def test_pair_handoff_matches(self, regex: re.Pattern[str]) -> None:
        assert regex.match(".agents/local/alice@laptop/claude/handoff.md")
        assert regex.match(".agents/local/bob@workstation/codex/handoff.md")

    def test_bare_handoff_at_legacy_path_does_not_match(
        self, regex: re.Pattern[str]
    ) -> None:
        # v1 path — must not trigger the hook in v2 projects.
        assert regex.match(".agents/agent_log/handoff.md") is None
        # v2 path missing the actor or agent segment.
        assert regex.match(".agents/local/handoff.md") is None
        assert regex.match(".agents/local/alice@laptop/handoff.md") is None

    def test_too_many_segments_does_not_match(self, regex: re.Pattern[str]) -> None:
        # Extra nesting below <agent>/handoff.md — [^/]+ forbids slashes.
        assert (
            regex.match(".agents/local/alice@laptop/claude/sub/handoff.md") is None
        )

    def test_sibling_files_do_not_match(self, regex: re.Pattern[str]) -> None:
        # Common near-miss candidates the hook deliberately ignores.
        for path in [
            ".agents/AGENTS_MAP.md",
            ".agents/PROJECT_RULES.md",
            ".agents/sessions/other.md",
            ".agents/local/alice@laptop/claude/activity.log",
            ".agents/local/alice@laptop/claude/lessons.md",
            ".agents/local/alice@laptop/claude/tasks/TASK.md",
            "decisions.jsonl",  # outside .agents/
        ]:
            assert regex.match(path) is None, f"unexpected match: {path}"

# Shared acceptance cases exercise the actual file validators in both runtimes.
INTEGRITY_CASES = json.loads(
    (Path(__file__).parent / 'fixtures' / 'integrity-cases.json').read_text()
)


@pytest.mark.parametrize('newline', ['\n', '\r\n'], ids=['LF', 'CRLF'])
@pytest.mark.parametrize('case', INTEGRITY_CASES, ids=lambda case: case['name'])
def test_successor_markdown_parity(tmp_path, case, newline):
    file = tmp_path / 'LESSONS.md'
    file.write_bytes(case['text'].replace('\n', newline).encode())
    errors = validate_markdown_log(file)
    import re
    for label, expected in [('conflict marker', case['markers']),
                            ('duplicated top-level header', case['h1'])]:
        actual = [int(re.search(r':(\d+):', e)[1]) for e in errors if label in e]
        assert actual == expected, errors
    assert len(errors) == len(case['markers']) + len(case['h1'])


@pytest.mark.parametrize('newline', ['\n', '\r\n'], ids=['LF', 'CRLF'])
@pytest.mark.parametrize('filename', ['handoff.md', 'active_sessions.md'])
@pytest.mark.parametrize('fence', ['```', '~~~'], ids=['backticks', 'tildes'])
@pytest.mark.parametrize('real_markers', [False, True], ids=['example', 'real-conflict'])
def test_successor_state_fence_parity(
    tmp_path, handoff_schema, valid_handoff_md, filename, fence, newline, real_markers
):
    prefix = valid_handoff_md if filename == 'handoff.md' else '# Active sessions\n'
    markers = '<<<<<<< HEAD\n||||||| base\n=======\n>>>>>>> incoming\n'
    text = prefix + f'{fence}diff\n{markers}{fence}\n'
    expected = []
    if real_markers:
        start = len(text.splitlines()) + 1
        expected = list(range(start, start + 4))
        text += markers
    file = tmp_path / filename
    file.write_bytes(text.replace('\n', newline).encode())
    errors = (validate_handoff(handoff_schema, file) if filename == 'handoff.md'
              else validate_active_sessions(file))
    assert errors == [
        f'{file}:{line}: unresolved merge conflict marker '
        '(resolve the merge before appending new entries)' for line in expected
    ]


@pytest.mark.parametrize('text,label', [
    ('```\n<<<<<<< HEAD\n```\n', 'conflict marker'),
    ('```\nnot json\n```\n', 'invalid JSON'),
    ('{}{}\n', 'invalid JSON'),
])
def test_successor_jsonl_never_skips_fences(tmp_path, decisions_entry_schema, text, label):
    file = tmp_path / 'decisions.jsonl'
    file.write_text(text)
    assert any(label in e for e in validate_decisions_jsonl(decisions_entry_schema, file))


def test_successor_without_git(tmp_path, schemas_dir):
    import os
    import shutil
    import subprocess
    import sys
    agents = tmp_path / '.agents'
    shutil.copytree(schemas_dir, agents / 'schemas')
    file = agents / 'JOURNAL.md'
    env = {**os.environ, 'PATH': str(tmp_path / 'no-executables')}
    assert shutil.which('git', path=env['PATH']) is None
    assert not (tmp_path / '.git').exists()
    for content, expected in [('# Journal\n```\n<<<<<<< HEAD\n```\n', 0),
                              ('# Journal\n<<<<<<< HEAD\n', 1)]:
        file.write_text(content)
        result = subprocess.run([sys.executable, str(Path(__file__).with_name('validate_state.py').resolve())],
                                cwd=tmp_path, env=env, capture_output=True, text=True)
        assert result.returncode == expected, result.stdout + result.stderr
