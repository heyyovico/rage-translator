#!/usr/bin/env node
/*
 * Checks for the static site build. Dependency-free on purpose: Node stdlib
 * only, so this runs on a bare clone with no install step.
 *
 *   node scripts/test-site.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite } from "./build-site.mjs";

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    process.stdout.write(`ok   ${name}\n`);
  } catch (error) {
    failures += 1;
    process.stdout.write(`FAIL ${name}\n     ${error.message}\n`);
  }
};

function fixture() {
  const work = mkdtempSync(join(tmpdir(), "site-build-"));
  const skillDir = join(work, ".agents", "skills", "rage-translate");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, "SKILL.md"), "---\nname: rage-translate\ndescription: fixture\n---\n\n# rage-translate\n");
  writeFileSync(
    join(skillDir, "dictionary.json"),
    JSON.stringify([
      {
        phrase: "make no mistakes",
        meaning: "An acceptance gate, not a task.",
        example: "add save/load and make no mistakes",
        translation: "Task: save and load. Verify with the build and one manual round-trip.",
      },
      {
        phrase: "it's still broken",
        meaning: "A symptom with no subject.",
        example: "it's still broken",
        translation: "Ask which thing is broken before diagnosing.",
        source: "https://example.com/thread",
      },
    ]),
  );
  return { work, skillDir };
}

const cases = [];

cases.push([
  "copies the skill and its dictionary into the published root",
  () => {
    const { work, skillDir } = fixture();
    try {
      const out = join(work, "docs");
      const result = buildSite({ out, skillDir });
      assert.equal(result.entries, 2);
      assert.equal(JSON.parse(readFileSync(join(out, "content", "dictionary.json"), "utf8")).length, 2);
      assert.match(readFileSync(join(out, "downloads", "rage-translate", "SKILL.md"), "utf8"), /name: rage-translate/);
      const zip = readFileSync(join(out, "downloads", "rage-translate.zip"));
      assert.equal(zip.subarray(0, 2).toString(), "PK");
      assert.ok(zip.includes(Buffer.from("rage-translate/SKILL.md")));
      assert.ok(zip.includes(Buffer.from("rage-translate/dictionary.json")));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
]);

cases.push([
  "publishes relative asset paths, no backend, and a .nojekyll marker",
  () => {
    const { work, skillDir } = fixture();
    try {
      const out = join(work, "docs");
      buildSite({ out, skillDir });
      const html = readFileSync(join(out, "index.html"), "utf8");
      assert.ok(html.includes('href="styles.css"'));
      assert.ok(!/(src|href)="\//.test(html), "absolute path found");
      assert.ok(!/mcp/i.test(html), "mcp reference found");
      assert.equal(readFileSync(join(out, ".nojekyll"), "utf8"), "");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
]);

cases.push([
  "refuses to publish without the skill unless explicitly allowed",
  () => {
    const work = mkdtempSync(join(tmpdir(), "site-build-"));
    const skillDir = join(work, ".agents", "skills", "rage-translate");
    try {
      assert.throws(() => buildSite({ out: join(work, "docs"), skillDir }), /missing/);
      const out = join(work, "docs-empty");
      const result = buildSite({ out, skillDir, allowEmpty: true });
      assert.equal(result.hasSkill, false);
      assert.deepEqual(JSON.parse(readFileSync(join(out, "content", "dictionary.json"), "utf8")), []);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
]);

cases.push([
  "rejects a dictionary whose entries are incomplete",
  () => {
    const { work, skillDir } = fixture();
    try {
      writeFileSync(join(skillDir, "dictionary.json"), JSON.stringify([{ phrase: "only a phrase" }]));
      assert.throws(() => buildSite({ out: join(work, "docs"), skillDir }), /"phrase" and "meaning"/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  },
]);

for (const [name, run] of cases) check(name, run);
process.stdout.write(`\n${cases.length - failures}/${cases.length} checks passed\n`);
process.exit(failures ? 1 : 0);
