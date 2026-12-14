#!/usr/bin/env node
/*
 * Validates the rage-translate skill without any dependency:
 *
 *   node scripts/check-skill.mjs
 *
 * Checks the SKILL.md frontmatter, the dictionary entry shape, unique phrases,
 * that every example uses its own phrase, and that the inline table in SKILL.md
 * lists exactly the dictionary's phrases. Exits non-zero on the first failure.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skillDir = join(root, ".agents", "skills", "rage-translate");
const skillPath = join(skillDir, "SKILL.md");
const dictionaryPath = join(skillDir, "dictionary.json");

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const missingFiles = [skillPath, dictionaryPath].filter((file) => !existsSync(file));
if (missingFiles.length > 0) {
  for (const file of missingFiles) console.error(`FAIL missing ${file}`);
  process.exit(1);
}

const skill = readFileSync(skillPath, "utf8");
const dictionary = JSON.parse(readFileSync(dictionaryPath, "utf8"));

function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) return {};
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):\s*(.+)$/.exec(line);
    if (pair) fields[pair[1]] = pair[2].trim();
  }
  return fields;
}

const fields = frontmatter(skill);
check(fields.name === "rage-translate", "SKILL.md frontmatter name must be rage-translate");
check(
  typeof fields.description === "string" && fields.description.length > 40,
  "SKILL.md frontmatter needs a description",
);
check(
  typeof fields.description === "string" && fields.description.length <= 1024,
  "SKILL.md description must be 1024 characters or fewer",
);
check(
  typeof fields.description === "string" && /use when/i.test(fields.description),
  "SKILL.md description should start with when to use it",
);

check(Array.isArray(dictionary), "dictionary.json must be a JSON array");
check(Array.isArray(dictionary) && dictionary.length >= 25, "dictionary needs at least 25 entries");

const allowed = new Set(["phrase", "meaning", "example", "translation", "source"]);
const seen = new Set();
for (const [index, entry] of (Array.isArray(dictionary) ? dictionary : []).entries()) {
  const where = `entry ${index} (${entry?.phrase ?? "no phrase"})`;
  check(entry && typeof entry === "object" && !Array.isArray(entry), `${where} must be an object`);
  check(
    Object.keys(entry ?? {}).every((key) => allowed.has(key)),
    `${where} has an unknown field`,
  );
  for (const field of ["phrase", "meaning", "example", "translation"]) {
    check(typeof entry?.[field] === "string" && entry[field].trim() !== "", `${where} needs ${field}`);
    check(entry?.[field] === entry?.[field]?.trim(), `${where} ${field} has outer whitespace`);
  }
  check(
    typeof entry?.example === "string" &&
      typeof entry?.phrase === "string" &&
      entry.example.toLowerCase().includes(entry.phrase.toLowerCase()),
    `${where} example does not use its phrase`,
  );
  check(!seen.has(entry?.phrase), `${where} is a duplicate phrase`);
  seen.add(entry?.phrase);
  if (entry?.source !== undefined) {
    check(/^https:\/\/\S+$/.test(entry.source), `${where} source must be an https URL`);
  }
}

const tablePhrases = skill
  .split(/\r?\n/)
  .map((line) => /^\|\s*`([^`]+)`\s*\|/.exec(line))
  .filter(Boolean)
  .map((match) => match[1]);

const missing = [...seen].filter((phrase) => !tablePhrases.includes(phrase));
const extra = tablePhrases.filter((phrase) => !seen.has(phrase));
check(missing.length === 0, `SKILL.md table is missing: ${missing.join(", ")}`);
check(extra.length === 0, `SKILL.md table lists phrases not in the dictionary: ${extra.join(", ")}`);

report();

function report() {
  if (failures.length > 0) {
    for (const failure of failures) console.error(`FAIL ${failure}`);
    process.exit(1);
  }
  const count = Array.isArray(dictionary) ? dictionary.length : 0;
  console.log(`OK ${fields.name}: ${count} dictionary entries, ${tablePhrases.length} table rows`);
}
