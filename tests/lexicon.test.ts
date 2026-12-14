import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEXICON_ENTRIES } from "../src/lexicon/generated.js";
import { allEntries, detectIdioms, lexiconEntrySchema, lookup } from "../src/lexicon/index.js";
import { LEXICON_CATEGORIES } from "../src/lexicon/types.js";

const entriesDir = join(__dirname, "..", "src", "lexicon", "entries");
const files = readdirSync(entriesDir).filter((name) => name.endsWith(".json")).sort();

function loadFiles(): { file: string; entries: unknown[] }[] {
  return files.map((file) => ({
    file,
    entries: JSON.parse(readFileSync(join(entriesDir, file), "utf8")) as unknown[],
  }));
}

describe("lexicon integrity", () => {
  it("loads at least the seed phrases", () => {
    expect(allEntries().length).toBeGreaterThanOrEqual(12);
  });

  it("every entry satisfies the documented entry shape", () => {
    for (const entry of LEXICON_ENTRIES) {
      const parsed = lexiconEntrySchema.safeParse(entry);
      expect(parsed.success, `${entry.id}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`).toBe(true);
      expect(entry.literal_problem.length).toBeGreaterThan(20);
      expect(entry.instruction.length).toBeGreaterThan(20);
      expect(entry.not_to_be_read_as.length).toBeGreaterThanOrEqual(1);
      expect(entry.example.prompt.length).toBeGreaterThan(0);
      expect(entry.example.translation.length).toBeGreaterThan(0);
    }
  });

  it("keeps ids unique", () => {
    const ids = LEXICON_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("compiles every pattern", () => {
    for (const entry of LEXICON_ENTRIES) {
      for (const pattern of entry.patterns) {
        expect(() => new RegExp(pattern, "gi"), `${entry.id}: ${pattern}`).not.toThrow();
      }
    }
  });

  it("declares a known category that matches its file name", () => {
    const byFile = new Map<string, string[]>();
    for (const { file, entries } of loadFiles()) {
      byFile.set(file, entries.map((entry) => (entry as { id: string }).id));
    }
    for (const entry of LEXICON_ENTRIES) {
      expect(LEXICON_CATEGORIES).toContain(entry.category);
      const owners = [...byFile.entries()].filter(([, ids]) => ids.includes(entry.id));
      expect(owners.length, `${entry.id} appears in exactly one file`).toBe(1);
      const fileCategory = owners[0][0].replace(/\.json$/, "");
      if (!["single-shot"].includes(fileCategory)) {
        expect(entry.category).toBe(fileCategory);
      }
    }
  });

  it("never matches its own counter-examples", () => {
    for (const entry of LEXICON_ENTRIES) {
      for (const negative of entry.must_not_match ?? []) {
        const ids = detectIdioms(negative).map((match) => match.entry.id);
        expect(ids, `${entry.id} must not match "${negative}"`).not.toContain(entry.id);
      }
    }
  });

  it("detects itself in its own example prompt", () => {
    for (const entry of LEXICON_ENTRIES) {
      const ids = detectIdioms(entry.example.prompt).map((match) => match.entry.id);
      expect(ids, `${entry.id} example prompt`).toContain(entry.id);
    }
  });

  it("has a generated index that is up to date with the JSON files", () => {
    const expected = loadFiles().flatMap(({ entries }) => entries);
    const generated = readFileSync(join(__dirname, "..", "src", "lexicon", "generated.ts"), "utf8");
    const marker = "export const LEXICON_ENTRIES: LexiconEntry[] = ";
    const start = generated.indexOf(marker) + marker.length;
    const end = generated.lastIndexOf("];");
    const inlined = JSON.parse(generated.slice(start, end + 1));
    expect(inlined).toEqual(expected);
  });
});

describe("idiom lookup", () => {
  it("finds an entry by exact phrase", () => {
    expect(lookup("make no mistakes")[0]?.id).toBe("make-no-mistakes");
  });

  it("finds an entry by id", () => {
    expect(lookup("dont-overcook")[0]?.id).toBe("dont-overcook");
  });

  it("returns nothing for a phrase outside the lexicon", () => {
    expect(lookup("please rotate the camera ninety degrees")).toEqual([]);
  });

  it("prefers the longest overlapping idiom", () => {
    const ids = detectIdioms("swarm it hard").map((match) => match.entry.id);
    expect(ids).toEqual(["swarm-it"]);
  });
});
