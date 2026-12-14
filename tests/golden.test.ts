import { describe, expect, it } from "vitest";
import { translateRagePrompt } from "../src/translator/deterministic.js";
import type { ReadyResult, TranslationResult } from "../src/translator/schema.js";

function ready(result: TranslationResult): ReadyResult {
  expect(result.status).toBe("ready");
  return result as ReadyResult;
}

function entryIds(result: TranslationResult): string[] {
  return result.idioms_detected.map((idiom) => idiom.entry_id);
}

describe("golden cases: one per seed idiom", () => {
  it("make no mistakes -> verification contract, task preserved", () => {
    const result = ready(translateRagePrompt({ prompt: "add a health bar and make no mistakes" }));
    expect(entryIds(result)).toContain("make-no-mistakes");
    expect(result.brief_json.requirements).toHaveLength(1);
    expect(result.brief_json.requirements[0].statement).toBe("Add a health bar.");
    const steps = result.brief_json.verification.steps.join(" ");
    expect(steps).toContain("Re-read the full diff");
    expect(steps).toContain("Run the build and the test suite");
    expect(steps).toContain("Never claim a result that was not observed");
    expect(result.brief_markdown).toContain("## Before reporting done");
  });

  it("don't overcook -> scope limit, not a rewrite", () => {
    const result = ready(translateRagePrompt({ prompt: "add the dash ability but don't overcook" }));
    expect(entryIds(result)).toContain("dont-overcook");
    expect(result.brief_json.constraints).toContain(
      "Implement only the named items and stop when they work.",
    );
    expect(result.brief_json.out_of_scope.length).toBeGreaterThanOrEqual(2);
    expect(result.brief_json.requirements.map((requirement) => requirement.statement)).toEqual([
      "Add the dash ability.",
    ]);
  });

  it("let the man cook -> autonomy, no interruptions", () => {
    const result = ready(translateRagePrompt({ prompt: "build the shop, let the man cook" }));
    expect(entryIds(result)).toContain("let-it-cook");
    expect(result.brief_json.constraints.join(" ")).toContain(
      "Do not interrupt with questions or status updates",
    );
    expect(result.brief_json.requirements[0].statement).toBe("Build the shop.");
  });

  it("swarm it hard -> workstreams with disjoint ownership", () => {
    const result = ready(translateRagePrompt({ prompt: "add the shop and the inventory, swarm it hard" }));
    expect(entryIds(result)).toContain("swarm-it");
    expect(result.brief_json.swarm).not.toBeNull();
    expect(result.brief_json.swarm?.parallelizable).toBe(true);
    expect(result.brief_json.swarm?.workstreams).toHaveLength(2);
    expect(result.brief_json.swarm?.workstreams[0].owns).not.toEqual(
      result.brief_json.swarm?.workstreams[1].owns,
    );
  });

  it("swarm it hard on a single requirement -> says so instead of faking a swarm", () => {
    const result = ready(translateRagePrompt({ prompt: "fix the shop prices, swarm it hard" }));
    expect(result.brief_json.swarm?.parallelizable).toBe(false);
    expect(result.brief_json.swarm?.workstreams).toEqual([]);
    expect(result.brief_json.swarm?.note).toContain("cannot be split");
  });

  it("hold on -> stop, change nothing", () => {
    const result = ready(translateRagePrompt({ prompt: "hold on" }));
    expect(entryIds(result)).toContain("hold-on");
    expect(result.brief_json.goal).toBe("Make no changes until the next instruction.");
    expect(result.brief_json.requirements[0].statement).toContain("no further changes");
    expect(result.brief_json.out_of_scope.join(" ")).toContain("Any change");
  });

  it("test it out -> run it and report what was observed", () => {
    const result = ready(translateRagePrompt({ prompt: "test it out" }));
    expect(entryIds(result)).toContain("test-it-out");
    expect(result.brief_json.requirements[0].statement).toContain("Run the build or the game");
    expect(result.brief_json.requirements[0].check).toContain("actual output");
  });

  it("not just a circle, a nice little island -> quality bar asks instead of guessing", () => {
    const result = translateRagePrompt({
      prompt: "ok chat I want an island, but not just a circle, a nice little island",
    });
    expect(result.status).toBe("needs_clarification");
    expect(entryIds(result)).toContain("quality-bar-not-a-primitive");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.question).toContain("look like, concretely");
    expect(result.options.length).toBeGreaterThanOrEqual(2);
    expect(result.options.length).toBeLessThanOrEqual(4);
    expect(result.understood_so_far.join(" ")).toContain("An island");
  });

  it("quality bar with concrete detail -> ready, constraint kept", () => {
    const result = ready(
      translateRagePrompt({
        prompt: "I want an island, not just a circle, a nice little island: rocky cliffs, palm trees, sandy beach",
      }),
    );
    expect(result.brief_json.constraints.join(" ")).toContain("must not read as a bare primitive");
  });

  it("don't spend much time on X, spend time on Y -> priority weights, not a scope cut", () => {
    const result = ready(
      translateRagePrompt({
        prompt: "add the shop UI and the combat system, don't spend much time on the menu, spend time on the gameplay",
      }),
    );
    expect(entryIds(result)).toContain("priority-weight");
    const weights = Object.fromEntries(result.brief_json.priorities.map((priority) => [priority.item.toLowerCase(), priority.weight]));
    expect(weights["the menu"]).toBe(2);
    expect(weights["the gameplay"]).toBe(5);
    expect(result.brief_json.constraints.join(" ")).toContain("are in scope");
    expect(result.brief_markdown).toContain("They never remove an item from scope");
  });

  it("one prompt -> single shot, no follow-up questions", () => {
    const result = ready(translateRagePrompt({ prompt: "build the whole shop in one prompt" }));
    expect(entryIds(result)).toContain("one-prompt");
    expect(result.brief_json.constraints.join(" ")).toContain("No follow-up questions after the brief is settled");
    expect(result.assumptions.join(" ")).toContain("Single shot");
  });

  it("this is bad -> asks one question instead of guessing", () => {
    const result = translateRagePrompt({ prompt: "this is bad" });
    expect(result.status).toBe("needs_clarification");
    expect(entryIds(result)).toContain("this-is-bad");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.question).toMatch(/what specifically is wrong/i);
  });

  it("code in shambles -> asks one question instead of starting a rewrite", () => {
    const result = translateRagePrompt({ prompt: "bro the code is in shambles" });
    expect(result.status).toBe("needs_clarification");
    expect(entryIds(result)).toContain("code-in-shambles");
  });

  it("hype with no instruction -> recorded as a no-op, nothing invented", () => {
    const result = translateRagePrompt({ prompt: "I'm a dev now" });
    expect(result.status).toBe("needs_clarification");
    expect(entryIds(result)).toContain("hype-noop");
    expect(result.idioms_detected[0].phrase.toLowerCase()).toContain("i'm a dev now");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.understood_so_far.join(" ")).toContain("no-op");
  });
});
