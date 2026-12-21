import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { listTarballEntries } from "../scripts/tarball-entries.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.resolve(cliRoot, "..");
const workflowPath = path.join(sourceRoot, ".github", "workflows", "cli-lifecycle.yml");

test("lists every entry of a real npm pack tarball, including ustar-prefix and PAX long paths", () => {
  // A space in the directory name mirrors Windows/macOS temp paths with spaces.
  const root = mkdtempSync(path.join(os.tmpdir(), "lp tarball entries-"));
  try {
    const pkg = path.join(root, "fixture");
    const prefixPath = `${"a".repeat(60)}/${"b".repeat(60)}/prefix.txt`; // > 100 chars, splits into prefix + name
    const paxPath = `${"c".repeat(90)}/${"d".repeat(90)}/${"e".repeat(90)}/pax-only.txt`; // > 255 chars, needs PAX
    for (const relative of [".lead-protocol-source", "index.js", prefixPath, paxPath]) {
      mkdirSync(path.dirname(path.join(pkg, relative)), { recursive: true });
      writeFileSync(path.join(pkg, relative), "x\n");
    }
    writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "lp-tarball-fixture", version: "1.0.0" }));
    execSync(`npm pack --pack-destination "${root}"`, { cwd: pkg, stdio: "pipe" });
    const tgz = readdirSync(root).find((name) => name.endsWith(".tgz"));
    const entries = listTarballEntries(path.join(root, tgz));
    for (const expected of ["package/.lead-protocol-source", "package/index.js", "package/package.json",
      `package/${prefixPath}`, `package/${paxPath}`]) {
      assert.ok(entries.includes(expected), `missing ${expected}; got ${JSON.stringify(entries)}`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the package smoke inspects the tarball without shelling out to a system tar", () => {
  const script = readFileSync(path.join(cliRoot, "scripts", "test-pack.mjs"), "utf8");
  assert.doesNotMatch(script, /[`"']tar\s+-/, "system tar differs across runners (GNU tar reads C:\\ as a remote host)");
  assert.match(script, /listTarballEntries\(/);
});

// Returns the lines of one top-level job (two-space key under `jobs:`), with
// CRLF checkouts normalized so the assertion holds on every runner.
function jobBlock(workflow, jobId) {
  const lines = workflow.replace(/\r\n/g, "\n").split("\n");
  const start = lines.indexOf(`  ${jobId}:`);
  assert.notEqual(start, -1, `job ${jobId} not found in cli-lifecycle.yml`);
  const end = lines.findIndex((line, index) => index > start && /^ {2}\S/.test(line));
  return lines.slice(start, end === -1 ? undefined : end);
}

function matrixOs(block) {
  const line = block.find((entry) => /^\s+os:\s*\[/.test(entry));
  assert.ok(line, "job has no matrix.os list");
  return line.replace(/^\s+os:\s*\[|\]\s*$/g, "").split(",").map((value) => value.trim());
}

test("package-smoke runs the installed-tarball smoke on Linux, Windows and macOS", () => {
  const block = jobBlock(readFileSync(workflowPath, "utf8"), "package-smoke");
  assert.deepEqual(matrixOs(block).sort(), ["macos-latest", "ubuntu-latest", "windows-latest"]);
  assert.ok(block.includes("    runs-on: ${{ matrix.os }}"), "package-smoke must run on the matrix OS");
  assert.ok(block.some((line) => /^\s+fail-fast:\s*false\s*$/.test(line)), "one OS failing must not cancel the others");
  assert.match(block.find((line) => /^\s+name:/.test(line)) ?? "", /\$\{\{ matrix\.os \}\}/, "job name must identify the OS");
  assert.equal(block.filter((line) => /^\s+- run: npm run test:pack\s*$/.test(line)).length, 1);
});

test("the source test job keeps its three-OS matrix and does not run the package smoke", () => {
  const block = jobBlock(readFileSync(workflowPath, "utf8"), "test");
  assert.deepEqual(matrixOs(block).sort(), ["macos-latest", "ubuntu-latest", "windows-latest"]);
  assert.equal(block.some((line) => line.includes("test:pack")), false);
});
