import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
test('CLI evidence JSON roundtrip, rejected inputs leave state intact and close retains checklist guard', () => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'lp-evidence-cli-')));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  try {
    cpSync(new URL('../dist/templates/.agents/', import.meta.url), path.join(root, '.agents'), { recursive: true });
    const rules = path.join(root, '.agents/PROJECT_RULES.md');
    writeFileSync(rules, readFileSync(rules, 'utf8').replace(/^- \*\*Active modules:\*\*.*$/m, '- **Active modules:** none'));
    assert.equal(run('session', 'open', '--actor', 'test', '--agent', 'codex', '--topic', 'evidence').status, 0);
    const pair = ['--actor', 'test', '--agent', 'codex'];
    const closing = ['session', 'close', ...pair, '--journal', 'not-significant', '--status', 'stable', '--last-action', 'Verified', '--pending-step', 'Review', '--json'];
    writeFileSync(path.join(root, 'body.md'), 'Executed checks.');
    const checkpoint = ['checkpoint', ...pair, '--title', 'evidence', '--file', 'body.md', '--json'];
    const state = () => [readFileSync(path.join(root, '.agents/sessions/active_sessions.md'), 'utf8'), readFileSync(path.join(root, '.agents/local/test/codex/handoff.md'), 'utf8'), readdirSync(path.join(root, '.agents/checkpoints')), readdirSync(path.join(root, '.agents/local/test/codex/receipts'))];
    for (const input of ['{malformed', '{"checks":[{"command":"test","result":"blocked","reason":" "}]}']) {
      writeFileSync(path.join(root, 'evidence.json'), input);
      const before = state();
      for (const args of [checkpoint, [...closing, '--confirm-checklist']]) {
        const result = run(...args, '--evidence', 'evidence.json');
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /execution evidence/i);
        assert.deepEqual(state(), before);
      }
    }
    const evidence = { checks: [{ command: 'test', result: 'not_run', reason: 'Illustrative CLI fixture' }] };
    writeFileSync(path.join(root, 'evidence.json'), JSON.stringify(evidence));
    const created = run(...checkpoint, '--evidence', 'evidence.json');
    assert.equal(created.status, 0, created.stderr);
    assert.match(readFileSync(JSON.parse(created.stdout).checkpoint, 'utf8'), /execution_evidence/);
    const unconfirmed = run(...closing, '--evidence', 'evidence.json');
    assert.notEqual(unconfirmed.status, 0);
    assert.match(unconfirmed.stderr, /confirm-checklist/);
    const closed = run(...closing, '--evidence', 'evidence.json', '--confirm-checklist');
    assert.equal(closed.status, 0, closed.stderr);
    assert.deepEqual(JSON.parse(closed.stdout).execution_evidence, evidence);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

function evidenceFixture() {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'lp-evidence-exit-')));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  cpSync(new URL('../dist/templates/.agents/', import.meta.url), path.join(root, '.agents'), { recursive: true });
  const rules = path.join(root, '.agents/PROJECT_RULES.md');
  writeFileSync(rules, readFileSync(rules, 'utf8').replace(/^- \*\*Active modules:\*\*.*$/m, '- **Active modules:** none'));
  assert.equal(run('session', 'open', '--actor', 'test', '--agent', 'codex', '--topic', 'evidence').status, 0);
  const checkpoint = (body, ...extra) => {
    writeFileSync(path.join(root, 'body.md'), body);
    return run('checkpoint', '--actor', 'test', '--agent', 'codex', '--title', 'evidence', '--file', 'body.md', ...extra);
  };
  const state = () => [readFileSync(path.join(root, '.agents/sessions/active_sessions.md'), 'utf8'), readFileSync(path.join(root, '.agents/local/test/codex/handoff.md'), 'utf8'), readdirSync(path.join(root, '.agents/checkpoints'))];
  return { root, checkpoint, state, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const validSection = '## Execution Evidence\n\n```json\n{"execution_evidence":{"checks":[{"command":"test","result":"not_run","reason":"Illustrative"}]}}\n```\n';

test('checkpoint body evidence refusals exit 2 with the parser message and leave state intact', () => {
  const { checkpoint, state, cleanup } = evidenceFixture();
  try {
    for (const [body, message] of [
      [`${validSection}\n${validSection}`, /Duplicate execution evidence sections/],
      ['## Execution Evidence\n\n```json\n{broken}\n```\n', /Invalid execution evidence section: .*JSON/],
      ['## Execution Evidence\nmissing JSON\n', /Malformed execution evidence JSON section/],
      ['## Execution Evidence\n\n```json\n{"execution_evidence":{},"extra":1}\n```\n', /Invalid execution evidence section: expected only execution_evidence in envelope/],
      ['## Execution Evidence\n\n```json\n{"execution_evidence":{"typo":1}}\n```\n', /Invalid execution evidence section: Invalid execution evidence: .*additional properties/],
    ]) {
      const before = state();
      const result = checkpoint(body);
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, message);
      assert.deepEqual(state(), before);
    }
  } finally { cleanup(); }
});

test('checkpoint evidence refusals that already exited 2 keep exiting 2 (regression guard)', () => {
  const { root, checkpoint, state, cleanup } = evidenceFixture();
  try {
    writeFileSync(path.join(root, 'evidence.json'), JSON.stringify({ checks: [{ command: 'test', result: 'not_run', reason: 'Illustrative' }] }));
    for (const [body, message] of [
      [validSection, /Supply execution evidence in the body or option, not both/],
      ['Unclosed fence hides the appended section.\n\n```\nquoted\n', /Execution evidence is not recoverable from the serialized checkpoint/],
    ]) {
      const before = state();
      const result = checkpoint(body, '--evidence', 'evidence.json');
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, message);
      assert.deepEqual(state(), before);
    }
  } finally { cleanup(); }
});

test('checkpoint refuses with exit 2 when trimming exposes a duplicate section in the serialized body', () => {
  const { root, checkpoint, state, cleanup } = evidenceFixture();
  try {
    writeFileSync(path.join(root, 'evidence.json'), JSON.stringify({ checks: [{ command: 'test', result: 'not_run', reason: 'Illustrative' }] }));
    const before = state();
    // Indented, the heading is not a section; the body trim makes it one next to the rendered --evidence section.
    const result = checkpoint('    ## Execution Evidence\n\n```json\n{broken}\n```\n', '--evidence', 'evidence.json');
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /Duplicate execution evidence sections/);
    assert.deepEqual(state(), before);
  } finally { cleanup(); }
});

function evidenceFileFixture() {
  const fixture = evidenceFixture();
  const { root } = fixture;
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  writeFileSync(path.join(root, 'body.md'), 'Executed checks.');
  const pair = ['--actor', 'test', '--agent', 'codex'];
  const commands = {
    checkpoint: (file) => run('checkpoint', ...pair, '--title', 'evidence', '--file', 'body.md', '--evidence', file, '--json'),
    close: (file) => run('session', 'close', ...pair, '--journal', 'not-significant', '--status', 'stable', '--last-action', 'Verified', '--pending-step', 'Review', '--confirm-checklist', '--evidence', file, '--json'),
  };
  const agents = path.join(root, '.agents');
  // Every file under .agents, byte for byte: a refusal must not write, rename or delete anything.
  const snapshot = () => readdirSync(agents, { recursive: true, withFileTypes: true })
    .map((entry) => path.relative(agents, path.join(entry.parentPath ?? entry.path, entry.name)) + (entry.isDirectory() ? '/' : `=${readFileSync(path.join(entry.parentPath ?? entry.path, entry.name)).toString('base64')}`))
    .sort();
  return { ...fixture, commands, snapshot };
}

test('--evidence <file> with malformed JSON exits 2 in checkpoint and session close, message and state unchanged', () => {
  const { root, commands, snapshot, cleanup } = evidenceFileFixture();
  try {
    for (const [name, command] of Object.entries(commands)) {
      for (const input of ['{malformed', '', '{"checks":[]']) {
        writeFileSync(path.join(root, 'evidence.json'), input);
        const before = snapshot();
        const result = command('evidence.json');
        assert.equal(result.status, 2, `${name} ${JSON.stringify(input)}: ${result.stderr}`);
        assert.match(result.stderr, /Invalid execution evidence JSON at evidence\.json: .*JSON/);
        assert.equal(result.stdout, '');
        assert.deepEqual(snapshot(), before);
      }
    }
  } finally { cleanup(); }
});

test('--evidence <file> with schema-invalid JSON exits 2 in checkpoint and session close, message and state unchanged', () => {
  const { root, commands, snapshot, cleanup } = evidenceFileFixture();
  try {
    for (const [name, command] of Object.entries(commands)) {
      for (const [input, message] of [
        ['{"checks":[{"command":"test","result":"blocked","reason":" "}]}', /^✖ Invalid execution evidence: execution_evidence\/checks\/0\/reason must match pattern/],
        ['{"typo":1}', /^✖ Invalid execution evidence: execution_evidence must NOT have additional properties/],
        ['[]', /^✖ Invalid execution evidence: execution_evidence must be object/],
        ['null', /^✖ Invalid execution evidence: execution_evidence must be object/],
      ]) {
        writeFileSync(path.join(root, 'evidence.json'), input);
        const before = snapshot();
        const result = command('evidence.json');
        assert.equal(result.status, 2, `${name} ${input}: ${result.stderr}`);
        assert.match(result.stderr, message);
        assert.equal(result.stdout, '');
        assert.deepEqual(snapshot(), before);
      }
    }
  } finally { cleanup(); }
});

test('--evidence <file> that cannot be read still exits 1 in checkpoint and session close, state unchanged', () => {
  const { root, commands, snapshot, cleanup } = evidenceFileFixture();
  try {
    // Portable read failures: a missing path (ENOENT) and a directory (EISDIR) behave the same on Linux, macOS and Windows, and as root.
    mkdirSync(path.join(root, 'evidence-dir.json'));
    for (const [name, command] of Object.entries(commands)) {
      for (const [file, code] of [['missing.json', 'ENOENT'], ['evidence-dir.json', 'EISDIR']]) {
        const before = snapshot();
        const result = command(file);
        assert.equal(result.status, 1, `${name} ${file}: ${result.stderr}`);
        assert.match(result.stderr, new RegExp(`^✖ Invalid execution evidence JSON at ${file.replace('.', '\\.')}: ${code}`));
        assert.equal(result.stdout, '');
        assert.deepEqual(snapshot(), before);
      }
    }
  } finally { cleanup(); }
});

test('--evidence <file> with an unreadable or broken evidence schema is an internal failure that exits 1', () => {
  const { root, commands, snapshot, cleanup } = evidenceFileFixture();
  try {
    writeFileSync(path.join(root, 'evidence.json'), JSON.stringify({ checks: [{ command: 'test', result: 'not_run', reason: 'Illustrative' }] }));
    const schema = path.join(root, '.agents/schemas/execution-evidence.schema.json');
    const schemaBytes = readFileSync(schema);
    for (const [label, breakSchema, message] of [
      ['missing schema', () => rmSync(schema), /^✖ Invalid execution evidence: ENOENT/],
      ['schema that is not JSON', () => writeFileSync(schema, '{not json'), /^✖ Invalid execution evidence: .*JSON/],
    ]) {
      breakSchema();
      for (const [name, command] of Object.entries(commands)) {
        const before = snapshot();
        const result = command('evidence.json');
        assert.equal(result.status, 1, `${name} ${label}: ${result.stderr}`);
        assert.match(result.stderr, message);
        assert.equal(result.stdout, '');
        assert.deepEqual(snapshot(), before);
      }
      writeFileSync(schema, schemaBytes);
    }
  } finally { cleanup(); }
});

test('a valid --evidence <file> still succeeds in checkpoint and session close (control)', () => {
  const { root, commands, cleanup } = evidenceFileFixture();
  try {
    const evidence = { checks: [{ command: 'test', result: 'not_run', reason: 'Illustrative' }] };
    writeFileSync(path.join(root, 'evidence.json'), JSON.stringify(evidence));
    const created = commands.checkpoint('evidence.json');
    assert.equal(created.status, 0, created.stderr);
    assert.match(readFileSync(JSON.parse(created.stdout).checkpoint, 'utf8'), /## Execution Evidence/);
    const closed = commands.close('evidence.json');
    assert.equal(closed.status, 0, closed.stderr);
    assert.deepEqual(JSON.parse(closed.stdout).execution_evidence, evidence);
  } finally { cleanup(); }
});

test('an unreadable evidence schema is an infrastructure failure, not an evidence refusal', () => {
  const { root, checkpoint, state, cleanup } = evidenceFixture();
  try {
    rmSync(path.join(root, '.agents/schemas/execution-evidence.schema.json'));
    const before = state();
    const result = checkpoint(validSection);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Invalid execution evidence section: Invalid execution evidence: ENOENT/);
    assert.deepEqual(state(), before);
  } finally { cleanup(); }
});
