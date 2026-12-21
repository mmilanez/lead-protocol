import assert from "node:assert/strict";
import test from "node:test";
import { assertSentinelOnlySkips } from "../scripts/pytest-skip-summary.mjs";

const REASON = "requires the Lead Protocol source checkout (.lead-protocol-source)";

function pytestOutput(skipLines, summaryTail) {
  const body = skipLines.map(({ count, file, line, reason }) => `SKIPPED [${count}] ${file}:${line}: ${reason}`).join("\n");
  return (
    ".ss.......................................................s............. [ 22%]\n" +
    "=========================== short test summary info ============================\n" +
    `${body}\n` +
    summaryTail
  );
}

test("passes when every skip is the sentinel-only reason and the count matches exactly", () => {
  const output = pytestOutput(
    [
      { count: 12, file: ".agents/scripts/test_a.py", line: 16, reason: REASON },
      { count: 7, file: ".agents/scripts/test_b.py", line: 28, reason: REASON },
    ],
    "299 passed, 19 skipped in 10.62s\n",
  );
  assert.doesNotThrow(() => assertSentinelOnlySkips(output, { expectedTotal: 19, expectedReason: REASON }));
});

test("passes when zero skips are expected and none occurred", () => {
  const output = "................................................................ [100%]\n318 passed in 9.40s\n";
  assert.doesNotThrow(() => assertSentinelOnlySkips(output, { expectedTotal: 0, expectedReason: REASON }));
});

test("throws when a skip has a reason other than the sentinel", () => {
  const output = pytestOutput(
    [
      { count: 18, file: ".agents/scripts/test_a.py", line: 16, reason: REASON },
      { count: 1, file: ".agents/scripts/test_check_git_state.py", line: 25, reason: "Git unavailable" },
    ],
    "299 passed, 19 skipped in 10.62s\n",
  );
  assert.throws(
    () => assertSentinelOnlySkips(output, { expectedTotal: 19, expectedReason: REASON }),
    /unexpected reason/,
  );
});

test("throws when the skip count differs from the expected total", () => {
  const output = pytestOutput(
    [{ count: 20, file: ".agents/scripts/test_a.py", line: 16, reason: REASON }],
    "298 passed, 20 skipped in 10.62s\n",
  );
  assert.throws(
    () => assertSentinelOnlySkips(output, { expectedTotal: 19, expectedReason: REASON }),
    /expected exactly 19/,
  );
});

test("throws when the run summary skip count disagrees with the per-location lines", () => {
  // Simulates a pytest format change: the per-location lines no longer add up to
  // the number pytest itself reports as skipped, so the count can't be trusted.
  const output = pytestOutput(
    [{ count: 19, file: ".agents/scripts/test_a.py", line: 16, reason: REASON }],
    "298 passed, 20 skipped in 10.62s\n",
  );
  assert.throws(
    () => assertSentinelOnlySkips(output, { expectedTotal: 19, expectedReason: REASON }),
    /summary mismatch/,
  );
});

test("throws instead of silently passing when skips are reported but none matched the parser", () => {
  const output = "................................... [100%]\n297 passed, 2 skipped in 10.62s\n";
  assert.throws(
    () => assertSentinelOnlySkips(output, { expectedTotal: 19, expectedReason: REASON }),
    /cannot verify/,
  );
});
