import { describe, expect, it } from "vitest";
import { translateRagePrompt } from "../src/translator/deterministic.js";
import { briefSchema, translationResultWireSchema } from "../src/translator/schema.js";

const prompts = [
  "add the shop and the inventory, swarm it hard, make no mistakes",
  "fix the jump when the player is on ice, test it out",
  "build the whole shop in one prompt, don't overcook",
  "add a boss fight when the player reaches the volcano",
];

describe("brief shape", () => {
  it.each(prompts)("validates brief_json and the wire shape for %j", (prompt) => {
    const result = translateRagePrompt({ prompt });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");

    const brief = briefSchema.safeParse(result.brief_json);
    expect(brief.success, JSON.stringify(brief.success ? "" : brief.error.issues)).toBe(true);
    const wire = translationResultWireSchema.safeParse(result);
    expect(wire.success, JSON.stringify(wire.success ? "" : wire.error.issues)).toBe(true);
  });

  it("gives every requirement an id, a statement and a check", () => {
    const result = translateRagePrompt({ prompt: prompts[0] });
    if (result.status !== "ready") throw new Error("expected ready");
    const ids = result.brief_json.requirements.map((requirement) => requirement.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const requirement of result.brief_json.requirements) {
      expect(requirement.id).toMatch(/^R\d+$/);
      expect(requirement.check.length).toBeGreaterThan(20);
    }
  });

  it("renders the same content as the brief_json into markdown", () => {
    const result = translateRagePrompt({ prompt: prompts[0] });
    if (result.status !== "ready") throw new Error("expected ready");
    const markdown = result.brief_markdown;
    expect(markdown).toContain("# Brief");
    expect(markdown).toContain("## Goal");
    expect(markdown).toContain(result.brief_json.goal);
    expect(markdown).toContain("## Requirements");
    expect(markdown).toContain("**Check:**");
    expect(markdown).toContain("## Before reporting done");
    expect(markdown).toContain("## Swarm");
    expect(markdown).toContain("## Rage prompt decoded");
    for (const requirement of result.brief_json.requirements) {
      expect(markdown).toContain(requirement.statement);
      expect(markdown).toContain(requirement.check);
    }
    for (const step of result.brief_json.verification.steps) {
      expect(markdown).toContain(step);
    }
  });

  it("keeps the original prompt in the brief for traceability", () => {
    const result = translateRagePrompt({ prompt: "add a shop and make no mistakes" });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.brief_markdown).toContain("add a shop and make no mistakes");
  });

  it("has swarm null unless swarming was asked for", () => {
    const result = translateRagePrompt({ prompt: prompts[3] });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.brief_json.swarm).toBeNull();
  });

  it("a brief with no requirements is impossible", () => {
    for (const prompt of prompts) {
      const result = translateRagePrompt({ prompt });
      if (result.status !== "ready") continue;
      expect(result.brief_json.requirements.length).toBeGreaterThan(0);
    }
  });
});
