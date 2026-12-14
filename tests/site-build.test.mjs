import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSite } from "../scripts/build-site.mjs";

let work;

const skillDir = () => join(work, ".agents", "skills", "rage-translate");

function writeSkill() {
  mkdirSync(skillDir(), { recursive: true });
  writeFileSync(
    join(skillDir(), "SKILL.md"),
    "---\nname: rage-translate\ndescription: fixture\n---\n\n# rage-translate\n",
  );
  writeFileSync(
    join(skillDir(), "dictionary.json"),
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
}

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "site-build-"));
});

afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

describe("static site build", () => {
  it("copies the skill and its dictionary into the published root", () => {
    writeSkill();
    const out = join(work, "docs");
    const result = buildSite({ out, skillDir: skillDir() });

    expect(result.entries).toBe(2);
    expect(JSON.parse(readFileSync(join(out, "content", "dictionary.json"), "utf8"))).toHaveLength(2);
    expect(readFileSync(join(out, "downloads", "rage-translate", "SKILL.md"), "utf8")).toContain("name: rage-translate");

    const zip = readFileSync(join(out, "downloads", "rage-translate.zip"));
    expect(zip.subarray(0, 2).toString()).toBe("PK");
    expect(zip.includes(Buffer.from("rage-translate/SKILL.md"))).toBe(true);
    expect(zip.includes(Buffer.from("rage-translate/dictionary.json"))).toBe(true);
  });

  it("publishes a page with relative asset paths and no backend", () => {
    writeSkill();
    const out = join(work, "docs");
    buildSite({ out, skillDir: skillDir() });

    const html = readFileSync(join(out, "index.html"), "utf8");
    expect(html).toContain('href="styles.css"');
    expect(html).not.toMatch(/(src|href)="\//);
    expect(html).not.toMatch(/mcp/i);
    expect(readFileSync(join(out, ".nojekyll"), "utf8")).toBe("");
  });

  it("refuses to publish without the skill unless explicitly allowed", () => {
    expect(() => buildSite({ out: join(work, "docs"), skillDir: skillDir() })).toThrow(/missing/);

    const out = join(work, "docs-empty");
    const result = buildSite({ out, skillDir: skillDir(), allowEmpty: true });
    expect(result.hasSkill).toBe(false);
    expect(JSON.parse(readFileSync(join(out, "content", "dictionary.json"), "utf8"))).toEqual([]);
  });

  it("rejects a dictionary that is not an array of entries", () => {
    writeSkill();
    writeFileSync(join(skillDir(), "dictionary.json"), JSON.stringify([{ phrase: "only a phrase" }]));
    expect(() => buildSite({ out: join(work, "docs"), skillDir: skillDir() })).toThrow(/"phrase" and "meaning"/);
  });
});
