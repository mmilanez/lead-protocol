// Friendly pre-check for the `.lead-protocol-source` sentinel that gates the
// package smoke test to the real Lead Protocol source checkout. A raw
// `statSync` throws a bare ENOENT when the sentinel is missing; this wraps it
// so the failure reads as actionable guidance instead of a filesystem stack.
import { statSync } from "node:fs";
import path from "node:path";

export function assertSourceSentinel(sourceRoot, sentinelName = ".lead-protocol-source") {
  const sentinelPath = path.join(sourceRoot, sentinelName);
  let isFile = false;
  try {
    isFile = statSync(sentinelPath).isFile();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (!isFile) {
    throw new Error(
      `run the package smoke test from the Lead Protocol source checkout (missing sentinel file: ${sentinelPath})`,
    );
  }
}
