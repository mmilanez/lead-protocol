// Parses pytest's `-rfs` short summary so a consumer smoke run can assert the
// *exact* reason and count of its skips instead of only checking the exit code.
// Without this, a skip for an unrelated reason (missing Git, a renamed fixture,
// a new skip someone adds later) would pass silently as long as nothing failed.

const SKIP_LINE = /^SKIPPED \[(\d+)\] ([^\n:]+):(\d+): (.*)$/gm;
const SUMMARY_SKIPPED = /(\d+) skipped\b/;

export function parseSkippedTests(pytestOutput) {
  const entries = [];
  for (const match of pytestOutput.matchAll(SKIP_LINE)) {
    entries.push({
      count: Number(match[1]),
      location: `${match[2]}:${match[3]}`,
      reason: match[4].trim(),
    });
  }
  return entries;
}

export function totalSkippedFromSummary(pytestOutput) {
  const match = pytestOutput.match(SUMMARY_SKIPPED);
  return match ? Number(match[1]) : 0;
}

/**
 * Asserts that a pytest consumer run skipped exactly `expectedTotal` tests,
 * every one of them for `expectedReason`. Throws a descriptive error otherwise.
 */
export function assertSentinelOnlySkips(pytestOutput, { expectedTotal, expectedReason }) {
  const entries = parseSkippedTests(pytestOutput);
  const summaryTotal = totalSkippedFromSummary(pytestOutput);

  if (entries.length === 0 && summaryTotal > 0) {
    throw new Error(
      `consumer pytest run reported ${summaryTotal} skipped test(s) but none matched the expected ` +
      `"SKIPPED [n] file:line: reason" format; cannot verify the reason`,
    );
  }

  const offending = entries.filter((entry) => entry.reason !== expectedReason);
  if (offending.length > 0) {
    const detail = offending.map((entry) => `${entry.location}: ${entry.reason}`).join("; ");
    throw new Error(`consumer pytest run skipped for an unexpected reason (expected only "${expectedReason}"): ${detail}`);
  }

  const countedTotal = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (countedTotal !== summaryTotal) {
    throw new Error(
      `consumer pytest skip summary mismatch: counted ${countedTotal} from per-location "SKIPPED [n]" lines ` +
      `but the run summary reports ${summaryTotal} skipped`,
    );
  }

  if (countedTotal !== expectedTotal) {
    throw new Error(
      `consumer pytest run skipped ${countedTotal} test(s), expected exactly ${expectedTotal} (all for: ${expectedReason})`,
    );
  }
}
