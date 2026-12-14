#!/usr/bin/env node
/*
 * Parity guard: docs/ is committed, so it can drift from its sources
 * (site/ and .agents/skills/rage-translate). This rebuilds into a temporary
 * directory and fails if any file differs, which is what keeps a hand edit to
 * the published copy from silently outliving the source.
 *
 *   npm run check:docs
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite, hashTree } from "./build-site.mjs";

const SOURCE_LABEL = "site/ + .agents/skills/rage-translate";

const temp = mkdtempSync(join(tmpdir(), "rage-translate-docs-"));
try {
  buildSite({ out: temp, allowEmpty: false });
  const fresh = hashTree(temp);
  const committed = hashTree(join(import.meta.dirname, "..", "docs"));

  const added = [...fresh.keys()].filter((key) => !committed.has(key));
  const removed = [...committed.keys()].filter((key) => !fresh.has(key));
  const changed = [...fresh.keys()].filter((key) => committed.has(key) && committed.get(key) !== fresh.get(key));

  if (!added.length && !removed.length && !changed.length) {
    process.stdout.write(`docs/ matches ${SOURCE_LABEL}\n`);
    process.exit(0);
  }

  process.stderr.write(`docs/ is out of date with ${SOURCE_LABEL}. Run: npm run build:site\n`);
  for (const key of added) process.stderr.write(`  missing from docs/: ${key}\n`);
  for (const key of removed) process.stderr.write(`  stale in docs/: ${key}\n`);
  for (const key of changed) process.stderr.write(`  differs: ${key}\n`);
  process.exit(1);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
