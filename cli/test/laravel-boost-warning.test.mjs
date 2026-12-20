import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Issue #59 minimum: init/update warn when CLAUDE.md or AGENTS.md holds a real
// laravel/boost guideline block, and never touch that block or Boost's config.
const bin = process.env.LEAD_PROTOCOL_TEST_BIN ?? fileURLToPath(new URL('../dist/index.js', import.meta.url));
const templates = path.join(path.dirname(bin), 'templates');
const boost = '<laravel-boost-guidelines>\n=== foundation rules ===\n\n- Follow Laravel conventions.\n</laravel-boost-guidelines>\n';

function fixture(t) {
  const root = mkdtempSync(path.join(realpathSync(tmpdir()), 'lp-boost-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function run(root, ...args) {
  return spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
}
function block(name) {
  return `<lead-protocol>\n${readFileSync(path.join(templates, name), 'utf8').trimEnd()}\n\n</lead-protocol>`;
}
function seed(root, files) {
  for (const [name, content] of Object.entries(files)) writeFileSync(path.join(root, name), content);
}
function warnings(stdout) {
  return stdout.split('\n').filter((line) => line.startsWith('⚠') && line.includes('Laravel Boost'));
}

test('init warns when CLAUDE.md holds a Laravel Boost block and points at its Claude Code destination key', t => {
  const root = fixture(t);
  seed(root, { 'CLAUDE.md': boost });
  const result = run(root, 'init', '--yes');
  assert.equal(result.status, 0, result.stderr);
  const lines = warnings(result.stdout);
  assert.equal(lines.length, 1, result.stdout);
  assert.match(lines[0], /CLAUDE\.md contains a Laravel Boost guideline block/);
  assert.match(result.stdout, /boost\.agents\.claude_code\.guidelines_path/);
  assert.equal(readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), block('CLAUDE.md') + '\n\n' + boost);
});

test('init warns about AGENTS.md alone and names the per-agent Boost key for the agents that write it', t => {
  const root = fixture(t);
  seed(root, { 'AGENTS.md': boost });
  const result = run(root, 'init', '--yes');
  assert.equal(result.status, 0, result.stderr);
  const lines = warnings(result.stdout);
  assert.equal(lines.length, 1, result.stdout);
  assert.match(lines[0], /AGENTS\.md contains a Laravel Boost guideline block/);
  assert.match(result.stdout, /boost\.agents\.<agent>\.guidelines_path/);
  assert.match(result.stdout, /codex/);
  assert.doesNotMatch(result.stdout, /claude_code/);
  assert.equal(readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), block('AGENTS.md') + '\n\n' + boost);
});

test('no warning without a block Boost would match: missing files, plain notes, a lone tag, or tags in reverse order', t => {
  const cases = [
    {},
    { 'CLAUDE.md': '# Notes\n', 'AGENTS.md': '# Notes\r\n' },
    { 'CLAUDE.md': 'We use `<laravel-boost-guidelines>` elsewhere.\n', 'AGENTS.md': 'Closing tag only: </laravel-boost-guidelines>\n' },
    { 'CLAUDE.md': '</laravel-boost-guidelines>\nthen\n<laravel-boost-guidelines>\n' },
  ];
  for (const files of cases) {
    const root = fixture(t);
    seed(root, files);
    const init = run(root, 'init', '--yes');
    assert.equal(init.status, 0, init.stderr);
    const update = run(root, 'update', '--yes');
    assert.equal(update.status, 0, update.stderr);
    for (const out of [init.stdout, update.stdout]) {
      assert.deepEqual(warnings(out), [], JSON.stringify(files));
      assert.doesNotMatch(out, /guidelines_path|boost:update/, JSON.stringify(files));
    }
  }
});

test('update warns on every run for both files and keeps LF, CRLF and BOM bytes and the exit code', t => {
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const crlfBoost = boost.replaceAll('\n', '\r\n');
  const seeded = {
    'CLAUDE.md': Buffer.from('# Acme\n\n' + boost),
    'AGENTS.md': Buffer.concat([BOM, Buffer.from('# Acme\r\n\r\n' + crlfBoost)]),
  };
  const root = fixture(t);
  seed(root, seeded);
  const init = run(root, 'init', '--yes');
  assert.equal(init.status, 0, init.stderr);
  const expected = {
    'CLAUDE.md': Buffer.from(block('CLAUDE.md') + '\n\n# Acme\n\n' + boost),
    'AGENTS.md': Buffer.concat([BOM, Buffer.from(block('AGENTS.md') + '\n\n# Acme\r\n\r\n' + crlfBoost)]),
  };
  for (const run_ of [1, 2]) {
    const result = run(root, 'update', '--yes');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.match(result.stdout, /CLAUDE\.md unchanged/);
    assert.match(result.stdout, /AGENTS\.md unchanged/);
    const lines = warnings(result.stdout);
    assert.equal(lines.length, 2, `run ${run_}: ${result.stdout}`);
    assert.match(lines[0], /^⚠ CLAUDE\.md contains a Laravel Boost guideline block/);
    assert.match(lines[1], /^⚠ AGENTS\.md contains a Laravel Boost guideline block/);
    for (const name of ['CLAUDE.md', 'AGENTS.md']) {
      assert.deepEqual(readFileSync(path.join(root, name)), expected[name], `run ${run_}: ${name}`);
    }
  }
  assert.equal(existsSync(path.join(root, 'config')), false, 'Boost configuration is never created');
});

test('a legacy block appended after Boost moves to the top and the warning still names the file', t => {
  const root = fixture(t);
  seed(root, { 'CLAUDE.md': boost + '\n\n===\n\n<lead-protocol>old</lead-protocol>\n' });
  const result = run(root, 'init', '--yes');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /CLAUDE\.md updated \(<lead-protocol> block moved to the top\)/);
  assert.deepEqual(warnings(result.stdout).map((line) => line.split(' ')[1]), ['CLAUDE.md']);
  assert.equal(readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), block('CLAUDE.md') + '\n\n' + boost);
});
