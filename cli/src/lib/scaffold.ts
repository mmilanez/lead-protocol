import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { preflightPath } from "./safe-path.js";
import { writeGuidelines } from "./guideline-writer.js";
import { hasLaravelBoostBlock } from "./laravel-boost.js";
import * as ui from "./ui.js";

const GITIGNORE_PROTOCOL_ENTRIES = [
  ".agents/local/",
  "__pycache__/",
  ".pytest_cache/",
  "*.pyc",
];

export function ensureGitignoreEntries(targetDir: string): void {
  const gitignorePath = path.join(targetDir, ".gitignore");

  if (!existsSync(gitignorePath)) {
    const content = `# Lead Protocol\n${GITIGNORE_PROTOCOL_ENTRIES.join("\n")}\n`;
    writeFileSync(gitignorePath, content, "utf-8");
    return;
  }

  const existing = readFileSync(gitignorePath, "utf-8");
  const existingLines = new Set(
    existing.split("\n").map((l) => l.trim()).filter(Boolean),
  );

  const missing = GITIGNORE_PROTOCOL_ENTRIES.filter(
    (entry) => !existingLines.has(entry),
  );

  if (missing.length === 0) return;

  const suffix = existing.endsWith("\n") ? "" : "\n";
  const block = `\n# Lead Protocol\n${missing.join("\n")}\n`;
  writeFileSync(gitignorePath, existing + suffix + block, "utf-8");
}

// Keys checked in laravel/boost v2.3.4 (cited in public issue #59) and v2.11.2:
// each agent reads config('boost.agents.<agent>.guidelines_path'); Claude Code
// defaults to CLAUDE.md, and codex, cursor, copilot, opencode, junie, amp (and
// more in later versions) default to AGENTS.md.
const BOOST_DESTINATION: Record<string, string> = {
  "CLAUDE.md": "boost.agents.claude_code.guidelines_path",
  "AGENTS.md":
    "boost.agents.<agent>.guidelines_path, for each Boost agent that writes AGENTS.md\n" +
    "    (for example codex, cursor or copilot)",
};

/** Advisory only: the Boost block, Boost's config and the exit code are left alone. */
function warnLaravelBoost(name: string): void {
  ui.warn(`${name} contains a Laravel Boost guideline block (<laravel-boost-guidelines>); it was left unchanged.`);
  console.log(
    ui.dim(
      `  Lead Protocol works best when ${name} stays a thin pointer. To have Laravel Boost\n` +
        "  write its guidelines to another file, set in config/boost.php:\n" +
        `    ${BOOST_DESTINATION[name]}\n` +
        "  If config/boost.php is missing, publish it with\n" +
        "  `php artisan vendor:publish --tag=boost-config`, then run `php artisan boost:update`.\n" +
        `  Boost does not remove the existing block; delete it from ${name} yourself once\n` +
        "  Boost has written the new file.",
    ),
  );
}

export function generateGuidelines(
  templatesDir: string,
  targetDir: string,
): void {
  for (const name of ["CLAUDE.md", "AGENTS.md"]) {
    const dest = path.join(targetDir, name);
    const existed = existsSync(dest);
    const result = writeGuidelines(
      dest,
      readFileSync(path.join(templatesDir, name), "utf-8"),
    );

    if (result === "replaced") {
      ui.info(`${name} updated (existing <lead-protocol> block replaced)`);
    } else if (result === "relocated") {
      ui.info(`${name} updated (<lead-protocol> block moved to the top)`);
    } else if (result === "noop") {
      ui.info(`${name} unchanged`);
    } else if (existed) {
      ui.info(`${name} updated (<lead-protocol> block added at the top)`);
    } else {
      ui.success(`${name} created`);
    }

    if (hasLaravelBoostBlock(dest)) warnLaravelBoost(name);
  }
}

/** Validate every scaffold destination and source before framework mutations. */
export function preflightScaffold(templatesDir: string, targetDir: string): void {
  for (const name of ["CLAUDE.md", "AGENTS.md", ".gitignore"]) {
    const dest = path.join(targetDir, name);
    preflightPath(dest, "file");
    if (existsSync(dest)) readFileSync(dest);
    if (name !== ".gitignore") {
      const source = path.join(templatesDir, name);
      preflightPath(source, "file");
      readFileSync(source);
    }
  }
}
