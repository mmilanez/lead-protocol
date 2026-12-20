import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { assertSourceSentinel } from "../scripts/source-sentinel.mjs";

function tmpRoot() {
  return mkdtempSync(path.join(os.tmpdir(), "lp-source-sentinel-"));
}

test("passes silently when the sentinel file exists at the source root", () => {
  const root = tmpRoot();
  try {
    writeFileSync(path.join(root, ".lead-protocol-source"), "source checkout marker\n");
    assert.doesNotThrow(() => assertSourceSentinel(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("throws a friendly, non-ENOENT error when the sentinel is missing", () => {
  const root = tmpRoot();
  try {
    assert.throws(
      () => assertSourceSentinel(root),
      (error) => {
        assert.ok(error instanceof Error);
        assert.doesNotMatch(error.message, /ENOENT/);
        assert.match(error.message, /run the package smoke test from the Lead Protocol source checkout/);
        return true;
      },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("throws a friendly error when the sentinel path is a directory, not a file", () => {
  const root = tmpRoot();
  try {
    mkdirSync(path.join(root, ".lead-protocol-source"));
    assert.throws(
      () => assertSourceSentinel(root),
      /run the package smoke test from the Lead Protocol source checkout/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
