import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    "lib/updater": "src/lib/updater.ts",
    index: "src/index.ts",
    "lib/execution-evidence": "src/lib/execution-evidence.ts",
    "lib/session-lifecycle": "src/lib/session-lifecycle.ts",
    "lib/validator": "src/lib/validator.ts",
  },
  format: ["esm"],
  target: "node18",
  outDir: "dist",
  clean: true,
  splitting: false,
  banner: {
    js: "#!/usr/bin/env node",
  },
  // Mirror the repo-root templates into dist/templates/ after each build
  // (runs after clean, both for `build` and `dev --watch`).
  onSuccess: "node scripts/sync-templates.mjs",
});
