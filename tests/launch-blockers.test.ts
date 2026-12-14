/**
 * Regressions for the three launch blockers in the independent launch check
 * (AITR-7 B1–B3), reproduced at commit aeab13f before these fixes.
 */
import { describe, expect, it } from "vitest";
import { translateRagePrompt } from "../src/translator/deterministic.js";
import { classifyAnswer } from "../src/translator/answers.js";
import { lookup } from "../src/lexicon/index.js";
import type { ClarifyResult, ReadyResult, TranslationResult } from "../src/translator/schema.js";

function ask(prompt: string): ClarifyResult {
  const result = translateRagePrompt({ prompt });
  expect(result.status).toBe("needs_clarification");
  return result as ClarifyResult;
}

function answer(prompt: string, reply: string, prior: TranslationResult): TranslationResult {
  return translateRagePrompt({
    prompt,
    answer: reply,
    prior: prior as unknown as Record<string, unknown>,
  });
}

function ready(result: TranslationResult): ReadyResult {
  expect(result.status).toBe("ready");
  return result as ReadyResult;
}

describe("B1: a non-answer never becomes a work order", () => {
  const nonAnswers = [
    "lol idk man, you figure it out, just make it good bro",
    "nope, you pick",
    "eh, whatever's easiest",
    "still no idea",
    "you know, just fix it",
  ];

  it.each(nonAnswers)("keeps asking after %j", (reply) => {
    const prompt = "Make no mistakes.";
    const first = ask(prompt);
    const result = answer(prompt, reply, first);
    expect(result.status).toBe("needs_clarification");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.understood_so_far.join(" ")).toContain(reply);
    expect(result.understood_so_far.join(" ")).not.toMatch(/^Understood: /);
  });

  it("treats its own stop option as a stop, not a task", () => {
    const prompt = "Make no mistakes.";
    const first = ask(prompt);
    const stopOption = first.options.find((option) => /nothing|stop/i.test(option)) ?? "";
    expect(stopOption).not.toBe("");
    const result = ready(answer(prompt, "Nothing right now: just acknowledge and stop", first));
    expect(result.brief_json.goal).toBe("Make no changes until the next instruction.");
    expect(result.brief_json.requirements).toHaveLength(1);
    expect(result.brief_json.requirements[0].statement).toContain("no further changes");
    expect(result.brief_json.out_of_scope.join(" ")).toContain("Any change");
  });

  it("still reaches a brief once a real task arrives", () => {
    const prompt = "Make no mistakes.";
    const first = ask(prompt);
    const shrug = answer(prompt, "nope, you pick", first);
    const result = ready(answer(prompt, "fix the login button redirect", shrug));
    expect(result.brief_json.requirements[0].statement).toContain("login button redirect");
    expect(result.brief_json.verification.steps.join(" ")).toContain("Run the build and the test suite");
  });

  it("classifies replies without inventing content", () => {
    expect(classifyAnswer("Nothing right now: just acknowledge and stop")).toBe("cancel");
    expect(classifyAnswer("nope, you pick")).toBe("non_answer");
    expect(classifyAnswer("whatever you think")).toBe("non_answer");
    expect(classifyAnswer("Build something new: name the feature and where it should live")).toBe(
      "non_answer",
    );
    expect(classifyAnswer("Make it submit the form")).toBe("task");
    expect(classifyAnswer("add a new one")).toBe("task");
    expect(classifyAnswer("the shop buttons do nothing when clicked")).toBe("task");
  });
});

describe("B2: compound prompts stay readable", () => {
  const compound =
    "yo chat look at this, the sword doesn't swing when I click, fix that and make no mistakes, don't overcook it, and swarm the animations";

  it("keeps the referent, drops the attention getter, and detects the swarm", () => {
    const result = ready(translateRagePrompt({ prompt: compound }));
    const statements = result.brief_json.requirements.map((requirement) => requirement.statement);
    expect(result.brief_json.goal).not.toMatch(/^At this/i);
    expect(statements.join(" ")).toContain("sword doesn't swing when I click");
    expect(statements.join(" ")).not.toMatch(/\band,\s*(it|,)/i);
    expect(result.idioms_detected.map((idiom) => idiom.entry_id)).toContain("swarm-it");
    expect(result.brief_json.swarm?.requested).toBe(true);
    expect(result.brief_json.verification.steps.join(" ")).toContain("Run the build and the test suite");
  });

  it("drops the pronoun an idiom governs", () => {
    const result = ready(translateRagePrompt({ prompt: "Fix the login button, don't overcook it" }));
    expect(result.brief_json.requirements[0].statement).toBe("Fix the login button.");
    expect(result.brief_json.out_of_scope.length).toBeGreaterThanOrEqual(2);
  });

  it("does not quote a prepositional fragment in the question", () => {
    const result = translateRagePrompt({ prompt: "swarm it hard on the shop system" });
    expect(result.status).toBe("needs_clarification");
    if (result.status !== "needs_clarification") throw new Error("unreachable");
    expect(result.question).not.toContain("on the shop system");
  });

  it("does not mangle a verbatim option answer", () => {
    const prompt = "swarm it hard on the shop system";
    const first = ask(prompt);
    const result = answer(prompt, first.options[0], first);
    if (result.status === "ready") {
      expect(result.brief_json.goal).not.toMatch(/add an? on the/i);
      expect(result.brief_json.goal).not.toMatch(/nothing like .* exists yet/i);
    } else {
      expect(result.question.length).toBeGreaterThan(10);
    }
  });
});

describe("B3: a correction with no referent asks instead of fabricating work", () => {
  it("asks which thing is overcooked and what to restore", () => {
    const result = ask("it's overcooked, put it back");
    expect(result.question).toMatch(/which thing/i);
    expect(result.question).toMatch(/back to/i);
    expect(result.idioms_detected.map((idiom) => idiom.entry_id)).toContain("correction-no-referent");
  });

  it.each(["put it back", "revert it", "this is overcooked", "it's ruined"])(
    "asks for %j",
    (prompt) => {
      const result = translateRagePrompt({ prompt });
      expect(result.status).toBe("needs_clarification");
    },
  );

  it("is discoverable through lookup_idiom", () => {
    expect(lookup("overcooked")[0]?.id).toBe("correction-no-referent");
    expect(lookup("put it back")[0]?.id).toBe("correction-no-referent");
  });

  it("does not steal the scope idiom", () => {
    const result = ready(translateRagePrompt({ prompt: "add the dash but don't overcook it" }));
    expect(result.idioms_detected.map((idiom) => idiom.entry_id)).toEqual(["dont-overcook"]);
    expect(result.brief_json.out_of_scope.length).toBeGreaterThanOrEqual(2);
  });
});

describe("one prompt never suppresses the question", () => {
  it("asks first, then delivers a brief in a single turn", () => {
    const prompt = "this is bad, do it all in one prompt";
    const first = ask(prompt);
    expect(first.question).toMatch(/what specifically is wrong/i);
    const result = ready(answer(prompt, "the shop buttons do nothing when clicked", first));
    expect(result.brief_json.constraints.join(" ")).toContain("never skips the one clarifying question");
  });
});
