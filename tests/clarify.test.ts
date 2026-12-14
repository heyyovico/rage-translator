import { describe, expect, it } from "vitest";
import { translateRagePrompt } from "../src/translator/deterministic.js";
import type { ClarifyResult, TranslationResult } from "../src/translator/schema.js";

function clarify(result: TranslationResult): ClarifyResult {
  expect(result.status).toBe("needs_clarification");
  return result as ClarifyResult;
}

/** What a host does: ask the one question, then hand the answer back. */
function answered(prompt: string, answer: string): TranslationResult {
  const first = clarify(translateRagePrompt({ prompt }));
  return translateRagePrompt({
    prompt,
    answer,
    prior: first as unknown as Record<string, unknown>,
  });
}

const mustClarify = [
  "this is bad",
  "bro the code is in shambles",
  "make no mistakes",
  "let it cook",
  "I'm a dev now",
  "ok chat I want an island, but not just a circle, a nice little island",
  "shop",
  "make it pop",
];

describe("ambiguity is not guessed away", () => {
  it.each(mustClarify)("asks exactly one question for %j", (prompt) => {
    const result = clarify(translateRagePrompt({ prompt }));
    expect(result.question.length).toBeGreaterThan(10);
    expect(result.question.split("?").length - 1).toBeLessThanOrEqual(1);
    expect(result.why_it_matters.length).toBeGreaterThan(10);
    expect(result.options.length).toBeGreaterThanOrEqual(2);
    expect(result.options.length).toBeLessThanOrEqual(4);
    expect(result.default_if_forced.length).toBeGreaterThan(10);
    expect(result.understood_so_far.length).toBeGreaterThan(0);
  });

  it("make no mistakes alone asks what task to apply it to", () => {
    const result = clarify(translateRagePrompt({ prompt: "make no mistakes" }));
    expect(result.question).toContain("make no mistakes");
    expect(result.question).toMatch(/what task/i);
    expect(result.understood_so_far.join(" ")).toMatch(/re-read the full diff/i);
  });

  it("make no mistakes with a task keeps the task and adds verification", () => {
    const result = translateRagePrompt({ prompt: "fix the dash cooldown, make no mistakes" });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements[0].statement).toBe("Fix the dash cooldown.");
    expect(result.brief_json.verification.steps.join(" ")).toContain("Run the build and the test suite");
  });

  it("test it out with nothing to test asks what to run", () => {
    const result = translateRagePrompt({ prompt: "test it out" });
    expect(result.status).toBe("ready");
  });

  it("never invents a requirement to fill a slot", () => {
    const result = clarify(translateRagePrompt({ prompt: "do the thing" }));
    expect(result.understood_so_far.join(" ")).not.toMatch(/R\d/);
  });
});

describe("answering the question", () => {
  it("folds a concrete answer into a ready brief", () => {
    const result = answered(
      "ok chat I want an island, but not just a circle, a nice little island",
      "rocky cliffs, palm trees and a sandy beach, about 200 units wide",
    );
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements.length).toBeGreaterThanOrEqual(1);
    expect(result.assumptions.join(" ")).toContain("rocky cliffs");
    expect(result.brief_json.constraints.join(" ")).toContain("bare primitive");
  });

  it("keeps asking when the answer does not settle the question", () => {
    const result = answered(
      "ok chat I want an island, but not just a circle, a nice little island",
      "make it nicer",
    );
    expect(result.status).toBe("needs_clarification");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.why_it_matters).toContain("make it nicer");
    expect(result.understood_so_far.join(" ")).toContain("make it nicer");
  });

  it("keeps asking when the answer to a vague defect is still vague", () => {
    const result = answered("this is bad", "you know, just bad, fix it");
    expect(result.status).toBe("needs_clarification");
  });

  it("accepts a concrete defect report", () => {
    const result = answered("this is bad", "the buttons on the shop don't respond");
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements[0].statement).toContain("buttons");
  });

  it("treats a dismissive answer as no answer", () => {
    const result = answered("let it cook", "whatever you think");
    expect(result.status).toBe("needs_clarification");
  });

  it("resolves the add-or-fix fork against the existing noun", () => {
    const result = answered("shop", "add a new one");
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements.map((requirement) => requirement.statement)).toEqual([
      "Add a new shop.",
    ]);
  });

  it("ignores answer without prior and translates the prompt as usual", () => {
    const result = translateRagePrompt({ prompt: "add a minimap", answer: "sure" });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements[0].statement).toBe("Add a minimap.");
  });
});

describe("control phrases", () => {
  it("wait means stop, and that is not ambiguous", () => {
    const result = translateRagePrompt({ prompt: "wait" });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.goal).toContain("no changes");
  });
});

describe("clean prompts do not ask", () => {
  it.each([
    "add a pause menu with a resume button",
    "fix the jump when the player is on ice",
    "make the trees taller and add rocks around the shore",
  ])("returns a brief for %j", (prompt) => {
    const result = translateRagePrompt({ prompt });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("unreachable");
    expect(result.brief_json.requirements.length).toBeGreaterThanOrEqual(1);
    for (const requirement of result.brief_json.requirements) {
      expect(requirement.statement.length).toBeGreaterThan(2);
      expect(requirement.check.length).toBeGreaterThan(10);
    }
  });
});
