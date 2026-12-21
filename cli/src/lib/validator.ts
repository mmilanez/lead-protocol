import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { parseHandoffMd, isPristineHandoff } from "./handoff-parser.js";

export interface ValidationResult {
  file: string;
  type: "handoff" | "decisions" | "log" | "sessions";
  errors: string[];
  skipped?: boolean;
  skipReason?: string;
}

// Git writes conflict markers as exactly seven marker characters at the
// start of a line: `<<<<<<< <label>`, `=======`, `>>>>>>> <label>`, and
// (diff3 style) `||||||| <label>`. Requiring the full seven-character run
// anchored at column 0 excludes inline prose. Markdown fences are handled below.
const CONFLICT_MARKER_RE = /^(<{7}( .*)?|={7}|>{7}( .*)?|\|{7}( .*)?)$/;

// Preserve source line numbers while excluding valid Markdown fences only.
function* visibleLines(text: string, markdown = false): Generator<[number, string]> {
  let fenceChar = "";
  let fenceLength = 0;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (markdown) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fenceChar) {
        if (match && match[1][0] === fenceChar && match[1].length >= fenceLength
          && /^[ \t]*$/.test(match[2])) fenceChar = "";
        continue;
      }
      if (match && (match[1][0] !== "`" || !match[2].includes("`"))) {
        fenceChar = match[1][0];
        fenceLength = match[1].length;
        continue;
      }
    }
    yield [i + 1, line];
  }
}

function findConflictMarkers(text: string, markdown = false): number[] {
  return [...visibleLines(text, markdown)]
    .filter(([, line]) => CONFLICT_MARKER_RE.test(line)).map(([lineno]) => lineno);
}

// An empty file is fine; a non-empty file must end with a newline,
// otherwise the next append glues onto the last line (and corrupts
// JSONL structurally).
function hasFinalNewline(text: string): boolean {
  return text === "" || text.endsWith("\n");
}

// Top-level `# ` headers beyond the first one, ignoring fenced code blocks.
// More than one H1 in JOURNAL.md or LESSONS.md is the classic symptom of a
// badly resolved merge that duplicated the file header.
function findDuplicateH1(text: string): number[] {
  return [...visibleLines(text, true)].filter(([, line]) => line.startsWith("# "))
    .map(([lineno]) => lineno).slice(1);
}

interface IntegrityOptions {
  markdown?: boolean;
  checkNewline?: boolean;
  checkH1?: boolean;
}

// Structural integrity checks shared by every state file type
// (PROTOCOL_RULES §P3 append-at-tail invariants).
export function integrityErrors(text: string, opts: IntegrityOptions = {}): string[] {
  const errors: string[] = [];
  for (const lineno of findConflictMarkers(text, opts.markdown)) {
    errors.push(
      `line ${lineno}: unresolved merge conflict marker (resolve the merge before appending new entries)`,
    );
  }
  if (opts.checkNewline && !hasFinalNewline(text)) {
    errors.push(
      "missing final newline (the next append would glue onto the last line)",
    );
  }
  if (opts.checkH1) {
    for (const lineno of findDuplicateH1(text)) {
      errors.push(
        `line ${lineno}: duplicated top-level header (symptom of a badly resolved merge; keep a single \`# \` header)`,
      );
    }
  }
  return errors;
}

// Three accepted handoff timestamp shapes (issue #62):
//   - legacy minute precision, no timezone (pre-existing, ambiguous timezone —
//     a value written by this CLI before the fix was always UTC, but a
//     manually edited one has no proven timezone; see PROTOCOL_RULES.md §P3)
//   - legacy minute precision, explicit UTC suffix
//   - canonical ISO 8601 UTC, with optional fractional seconds — written by
//     the CLI since this fix
// Each regex only confirms shape; isValidHandoffTimestamp() below also
// requires the captured fields to form a real calendar date and clock time
// (round-tripping through setUTCFullYear/setUTCHours is the reliable way to
// reject e.g. 2026-02-30 or 2026-99-99 without hand-rolling calendar rules).
const LEGACY_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const LEGACY_UTC_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) UTC$/;
const ISO_UTC_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?Z$/;

// Shown with every rejected timestamp; keep identical to HANDOFF_TIMESTAMP_HINT
// in .agents/scripts/validate_state.py.
export const HANDOFF_TIMESTAMP_HINT =
  "expected canonical ISO 8601 UTC 'YYYY-MM-DDTHH:MM:SSZ' (fractional seconds optional), " +
  "'YYYY-MM-DD HH:MM UTC', or legacy 'YYYY-MM-DD HH:MM', with a real calendar date and clock time";

/**
 * True when `value` is a handoff Timestamp field Lead Protocol accepts.
 *
 * Validates both shape (one of the three documented forms) and calendar
 * correctness (real month/day combination, including leap years; hour,
 * minute and second within range). A string that merely looks like a
 * timestamp — e.g. '2026-99-99 99:99', which matches the old digits-only
 * regex — is rejected. Keep in sync with is_valid_handoff_timestamp() in
 * .agents/scripts/validate_state.py.
 */
export function isValidHandoffTimestamp(value: string): boolean {
  for (const pattern of [LEGACY_TIMESTAMP_RE, LEGACY_UTC_TIMESTAMP_RE, ISO_UTC_TIMESTAMP_RE]) {
    const m = pattern.exec(value);
    if (!m) continue;
    const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
    const hour = Number(m[4]), minute = Number(m[5]);
    const second = m[6] === undefined ? 0 : Number(m[6]);
    if (year < 1 || year > 9999) return false;
    if (month < 1 || month > 12) return false;
    if (hour > 23 || minute > 59 || second > 59) return false;
    const dt = new Date(0);
    dt.setUTCFullYear(year, month - 1, day);
    dt.setUTCHours(hour, minute, second, 0);
    return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
  }
  return false;
}

function createValidator() {
  const ajv = new Ajv({ allErrors: true, strict: false, validateSchema: false });
  addFormats(ajv);
  ajv.addFormat("lead-protocol-timestamp", {
    type: "string",
    validate: isValidHandoffTimestamp,
  });
  return ajv;
}

function loadSchema(schemasDir: string, name: string): object {
  const schemaPath = path.join(schemasDir, name);
  if (!existsSync(schemaPath)) {
    throw new Error(`schema not found: ${schemaPath}`);
  }
  return JSON.parse(readFileSync(schemaPath, "utf-8"));
}

export function findSchemasDir(agentsDir: string): string {
  const schemasDir = path.join(agentsDir, "schemas");
  if (!existsSync(schemasDir)) {
    throw new Error(
      `could not locate schemas directory at ${schemasDir}`,
    );
  }
  return schemasDir;
}

export function validateDecisionsJsonl(
  filePath: string,
  schemasDir: string,
): ValidationResult {
  const result: ValidationResult = {
    file: filePath,
    type: "decisions",
    errors: [],
  };

  if (!existsSync(filePath)) {
    result.errors.push("file not found");
    return result;
  }

  const schema = loadSchema(schemasDir, "decisions.entry.schema.json");
  const ajv = createValidator();
  const validate = ajv.compile(schema);

  const text = readFileSync(filePath, "utf-8");

  // Structural integrity first: a file holding unresolved conflict markers
  // is corrupted and skips the schema pass (marker lines are not JSON, and
  // per-line schema noise would bury the real problem).
  const structural = integrityErrors(text, { checkNewline: true });
  if (structural.some((e) => e.includes("conflict marker"))) {
    result.errors.push(...structural);
    return result;
  }
  result.errors.push(...structural);

  const lines = text.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch (e) {
      result.errors.push(`line ${i + 1}: invalid JSON — ${(e as Error).message}`);
      continue;
    }

    if (!validate(entry)) {
      for (const err of validate.errors ?? []) {
        const loc = err.instancePath || "<root>";
        result.errors.push(`line ${i + 1}: ${loc} — ${err.message}`);
      }
    }
  }

  return result;
}

export function validateHandoff(
  filePath: string,
  schemasDir: string,
): ValidationResult {
  const result: ValidationResult = {
    file: filePath,
    type: "handoff",
    errors: [],
  };

  if (!existsSync(filePath)) {
    result.errors.push("file not found");
    return result;
  }

  const text = readFileSync(filePath, "utf-8");

  // A handoff holding conflict markers is corrupted regardless of whether
  // it looks pristine; parsing it would only add noise.
  const markerErrors = integrityErrors(text, { markdown: true });
  if (markerErrors.length > 0) {
    result.errors.push(...markerErrors);
    return result;
  }

  if (isPristineHandoff(text)) {
    result.skipped = true;
    result.skipReason = "pristine template";
    return result;
  }

  let data: unknown;
  try {
    data = parseHandoffMd(text);
  } catch (e) {
    result.errors.push(`parse error — ${(e as Error).message}`);
    return result;
  }

  const schema = loadSchema(schemasDir, "handoff.schema.json");
  const ajv = createValidator();
  const validate = ajv.compile(schema);

  if (!validate(data)) {
    for (const err of validate.errors ?? []) {
      const loc = err.instancePath || "<root>";
      const isTimestampFormat = err.keyword === "format" && (err.params as { format?: string }).format === "lead-protocol-timestamp";
      result.errors.push(`${loc} — ${err.message}${isTimestampFormat ? ` (${HANDOFF_TIMESTAMP_HINT})` : ""}`);
    }
  }

  return result;
}

// Integrity checks for the append-only markdown logs (JOURNAL.md,
// LESSONS.md). No schema applies; entries are free-form.
export function validateMarkdownLog(filePath: string): ValidationResult {
  const result: ValidationResult = { file: filePath, type: "log", errors: [] };

  if (!existsSync(filePath)) {
    result.errors.push("file not found");
    return result;
  }

  const text = readFileSync(filePath, "utf-8");
  result.errors.push(...integrityErrors(text, { markdown: true, checkNewline: true, checkH1: true }));
  return result;
}

// Integrity checks for sessions/active_sessions.md. Only conflict markers
// are checked: rows are legitimately removed on session close, so this file
// is not append-only and neither the final-newline invariant nor the
// single-header invariant applies here.
export function validateActiveSessions(filePath: string): ValidationResult {
  const result: ValidationResult = { file: filePath, type: "sessions", errors: [] };

  if (!existsSync(filePath)) {
    result.errors.push("file not found");
    return result;
  }

  const text = readFileSync(filePath, "utf-8");
  result.errors.push(...integrityErrors(text, { markdown: true }));
  return result;
}
