// Unit tests for the handoff timestamp format (issue #62): the CLI's
// TypeScript/Ajv validator must accept the three documented timestamp
// shapes and reject shape-only matches that are not a real calendar date
// and clock time. Mirrors is_valid_handoff_timestamp() in
// .agents/scripts/validate_state.py — keep the two in sync.
import assert from "node:assert/strict";
import test from "node:test";
import { isValidHandoffTimestamp } from "../dist/lib/validator.js";

test("accepts legacy minute precision", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31 00:16"), true);
});

test("accepts legacy minute precision with explicit UTC suffix", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31 00:16 UTC"), true);
});

test("accepts canonical ISO 8601 UTC", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31T00:16:00Z"), true);
});

test("accepts canonical ISO 8601 UTC with fractional seconds", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31T00:16:00.000Z"), true);
});

test("rejects ISO form with no timezone marker at all", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31T00:16:00"), false);
});

test("rejects a numeric UTC offset (unsupported timezone form)", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31T00:16:00+00:00"), false);
});

test("rejects the exact issue #62 impossible-shape reproduction", () => {
  assert.equal(isValidHandoffTimestamp("2026-99-99 99:99"), false);
});

test("rejects February 29 on a non-leap year", () => {
  assert.equal(isValidHandoffTimestamp("2026-02-29 12:00"), false);
});

test("accepts February 29 on a leap year", () => {
  assert.equal(isValidHandoffTimestamp("2024-02-29 12:00"), true);
});

test("rejects hour 24", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31 24:00"), false);
});

test("rejects minute 60", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31 00:60"), false);
});

test("rejects trailing junk after a valid UTC suffix", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31 00:16 UTC trailing"), false);
});

test("rejects a date-only value", () => {
  assert.equal(isValidHandoffTimestamp("2026-10-31"), false);
});

test("rejects an empty string", () => {
  assert.equal(isValidHandoffTimestamp(""), false);
});

// Parity with is_valid_handoff_timestamp() in validate_state.py: both
// validators must reject non-ASCII decimal digits and a trailing newline.
for (const timestamp of [
  "\u0662\u0660\u0662\u0666-10-31 00:16",
  "2026-1\u0660-31 00:16",
  "2026-10-31 \uff10\uff10:16 UTC",
  "2026-10-31T00:16:0\u0660Z",
  "2026-10-31T00:16:00.\u0660\u0660\u0660Z",
]) {
  test(`rejects non-ASCII digits: ${JSON.stringify(timestamp)}`, () => {
    assert.equal(isValidHandoffTimestamp(timestamp), false);
  });
}

for (const timestamp of [
  "2026-10-31 00:16\n",
  "2026-10-31 00:16 UTC\n",
  "2026-10-31T00:16:00Z\n",
  "2026-10-31T00:16:00.000Z\n",
]) {
  test(`rejects a trailing newline: ${JSON.stringify(timestamp)}`, () => {
    assert.equal(isValidHandoffTimestamp(timestamp), false);
  });
}
