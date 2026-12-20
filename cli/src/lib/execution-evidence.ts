import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";

export type EvidenceResult = "passed" | "failed" | "not_run" | "blocked";
export interface ExecutionEvidence {
  git?: { branch?: string; commit?: string; files_changed?: number };
  environment?: { runtime?: string; package_manager?: string; cwd?: string; ci_run?: string };
  checks?: { command: string; cwd?: string; result: EvidenceResult; reason?: string; artifact?: string; ci_run?: string }[];
  browser_validation?: { performed: boolean; result: EvidenceResult; reason?: string; flow?: string; evidence?: string };
  unresolved?: string[];
}

/** The evidence content was refused; schema loading and other I/O failures are plain errors. */
export class EvidenceRefusal extends Error {}

/** Structural validation only: a valid record is not proof that commands ran. */
export function validateEvidence(data: unknown, schemasDir: string): ExecutionEvidence {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
  let validate: ReturnType<typeof ajv.compile>;
  try { validate = ajv.compile(JSON.parse(readFileSync(path.join(schemasDir, "execution-evidence.schema.json"), "utf8"))); }
  catch (error) { throw new Error(`Invalid execution evidence: ${(error as Error).message}`); }
  if (!validate(data)) throw new EvidenceRefusal(`Invalid execution evidence: ${ajv.errorsText(validate.errors, { dataVar: "execution_evidence" })}`);
  return data as ExecutionEvidence;
}

/** A file that cannot be read is a plain error; a file that was read but is not JSON is refused. */
export function loadEvidence(file: string): unknown {
  const invalid = (error: unknown) => `Invalid execution evidence JSON at ${file}: ${(error as Error).message}`;
  let text: string;
  try { text = readFileSync(file, "utf8"); }
  catch (error) { throw new Error(invalid(error)); }
  try { return JSON.parse(text); }
  catch (error) { throw new EvidenceRefusal(invalid(error)); }
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, sorted(item)]));
  }
  return value;
}

/** Escape fence/HTML characters without changing the JSON value. No parallel human table. */
export function renderEvidenceMarkdown(data: ExecutionEvidence): string {
  const json = JSON.stringify(sorted({ execution_evidence: data }), null, 2)
    .replace(/[`<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `\n## Execution Evidence\n\n\`\`\`json\n${json}\n\`\`\`\n`;
}

/** Read the reserved canonical section; legacy bodies without it remain untouched. */
export function parseEvidenceMarkdown(markdown: string, schemasDir: string): ExecutionEvidence | undefined {
  const headings: number[] = [];
  let fence: { marker: string; length: number } | undefined;
  let offset = 0;
  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      // Only a matching, sufficiently long fence with no info string closes the span.
      if (delimiter && delimiter[1][0] === fence.marker && delimiter[1].length >= fence.length && /^[ \t]*$/.test(delimiter[2])) fence = undefined;
    } else if (delimiter && (delimiter[1][0] === "~" || !delimiter[2].includes("`"))) {
      fence = { marker: delimiter[1][0], length: delimiter[1].length };
    } else if (/^## Execution Evidence[ \t]*$/.test(line)) {
      headings.push(offset + rawLine.length);
    }
    offset += rawLine.length + 1;
  }
  if (headings.length === 0) return undefined;
  if (headings.length !== 1) throw new EvidenceRefusal("Duplicate execution evidence sections");
  const section = markdown.slice(headings[0]);
  const match = /^\s*```json\r?\n([\s\S]*?)\r?\n```[ \t]*(?:\r?\n|$)/.exec(section);
  if (!match) throw new EvidenceRefusal("Malformed execution evidence JSON section");
  const invalid = (reason: string) => `Invalid execution evidence section: ${reason}`;
  let envelope: unknown;
  try { envelope = JSON.parse(match[1]); }
  catch (error) { throw new EvidenceRefusal(invalid((error as Error).message)); }
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope) || Object.keys(envelope).length !== 1 || !Object.hasOwn(envelope, "execution_evidence")) throw new EvidenceRefusal(invalid("expected only execution_evidence in envelope"));
  try { return validateEvidence((envelope as { execution_evidence: unknown }).execution_evidence, schemasDir); }
  catch (error) { throw new (error instanceof EvidenceRefusal ? EvidenceRefusal : Error)(invalid((error as Error).message)); }
}

export function parseCloseReceiptEvidence(receipt: unknown, schemasDir: string): ExecutionEvidence | undefined {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) throw new Error("Invalid execution evidence receipt object");
  if (!Object.hasOwn(receipt, "execution_evidence")) return undefined;
  return validateEvidence((receipt as { execution_evidence: unknown }).execution_evidence, schemasDir);
}
