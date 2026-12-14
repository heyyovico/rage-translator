import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const skillDir = new URL("../.agents/skills/rage-translate/", import.meta.url);
const skill = readFileSync(new URL("SKILL.md", skillDir), "utf8");
const dictionary = JSON.parse(readFileSync(new URL("dictionary.json", skillDir), "utf8")) as unknown;

interface Entry {
  phrase: string;
  meaning: string;
  example: string;
  translation: string;
  source?: string;
}

const entries = dictionary as Entry[];

function frontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) throw new Error("SKILL.md has no frontmatter block");
  const fields: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):\s*(.+)$/.exec(line);
    if (pair) fields[pair[1]] = pair[2].trim();
  }
  return fields;
}

describe("rage-translate skill", () => {
  it("has frontmatter with a valid name and a usable description", () => {
    const fields = frontmatter(skill);
    expect(fields.name).toBe("rage-translate");
    expect(fields.description.length).toBeGreaterThan(40);
    expect(fields.description.length).toBeLessThanOrEqual(1024);
    expect(fields.description.toLowerCase()).toMatch(/use when/);
  });

  it("ships a dictionary array of complete, unique entries", () => {
    expect(Array.isArray(entries)).toBe(true);
    expect(entries.length).toBeGreaterThanOrEqual(25);

    const seen = new Set<string>();
    const allowed = new Set(["phrase", "meaning", "example", "translation", "source"]);
    for (const entry of entries) {
      expect(Object.keys(entry).every((key) => allowed.has(key))).toBe(true);
      for (const field of ["phrase", "meaning", "example", "translation"] as const) {
        expect(typeof entry[field]).toBe("string");
        expect(entry[field].trim()).not.toBe("");
        expect(entry[field]).toBe(entry[field].trim());
      }
      expect(entry.example.toLowerCase()).toContain(entry.phrase.toLowerCase());
      expect(seen.has(entry.phrase)).toBe(false);
      seen.add(entry.phrase);
      if (entry.source !== undefined) {
        expect(entry.source).toMatch(/^https:\/\/\S+$/);
      }
    }
  });

  it("lists every dictionary phrase in the inline table, and nothing else", () => {
    const rows = skill
      .split(/\r?\n/)
      .map((line) => /^\|\s*`([^`]+)`\s*\|/.exec(line))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => match[1]);

    expect(new Set(rows)).toEqual(new Set(entries.map((entry) => entry.phrase)));
  });
});
