import { detectIdioms, fillTemplate, idiomSummary, type IdiomMatch } from "../lexicon/index.js";
import type { ClarifyPayload } from "../lexicon/types.js";
import { answerAsInstruction, classifyAnswer } from "./answers.js";
import { renderBriefMarkdown, joinGoal } from "./brief.js";
import {
  buildCheck,
  capitalize,
  ensureSentence,
  extractRequirements,
  isConcretePhrase,
  isHypeOnly,
  isLikelyNounPhrase,
} from "./extract.js";
import type {
  Brief,
  ClarifyResult,
  Idiom,
  Priority,
  ReadyResult,
  Requirement,
  SwarmPlan,
  TranslateInput,
  TranslationResult,
  Workstream,
} from "./schema.js";

const QUALITY_EVIDENCE = new Set(
  `rock rocky stone sand sandy grass grassy cliff cliffs tree trees palm water ocean shore beach
   moss dirt wood wooden metal steel glass brick concrete gold marble snow ice lava crystal neon glow
   smooth jagged round rounded oval irregular tall wide narrow big huge small medium low high thick
   thin flat sharp soft matte shiny dark bright light red blue green yellow orange purple pink black
   white grey gray brown teal cyan magenta pastel palette silhouette outline texture material
   low-poly stylized realistic cartoon scaled`.split(/\s+/).filter(Boolean),
);

interface Accumulated {
  constraints: string[];
  outOfScope: string[];
  priorities: Priority[];
  verificationSteps: string[];
  verificationRequirements: { statement: string; check: string }[];
  swarmRules: string[];
  holds: { statement: string; check: string }[];
  qualityBars: { phrase: string; primitive: string; target: string; constraint: string; unknown: string }[];
  vagueDefects: { phrase: string; unknown: string; clarify: ClarifyPayload }[];
  noops: string[];
  autonomy: boolean;
  singleShot: boolean;
}

function pushUnique(target: string[], value: string): void {
  const trimmed = value.trim();
  if (trimmed && !target.includes(trimmed)) target.push(trimmed);
}

function normalizeQuotes(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/\u2026/g, "...");
}

function accumulate(matches: IdiomMatch[]): Accumulated {
  const acc: Accumulated = {
    constraints: [],
    outOfScope: [],
    priorities: [],
    verificationSteps: [],
    verificationRequirements: [],
    swarmRules: [],
    holds: [],
    qualityBars: [],
    vagueDefects: [],
    noops: [],
    autonomy: false,
    singleShot: false,
  };

  for (const match of matches) {
    const effect = match.entry.effect;
    switch (effect.kind) {
      case "verification": {
        for (const step of effect.steps ?? []) pushUnique(acc.verificationSteps, step);
        if (effect.requirement_if_alone) {
          acc.verificationRequirements.push({
            statement: effect.requirement_if_alone.statement,
            check: effect.requirement_if_alone.check,
          });
        }
        break;
      }
      case "scope_limit": {
        if (effect.constraint) pushUnique(acc.constraints, effect.constraint);
        for (const item of effect.out_of_scope ?? []) pushUnique(acc.outOfScope, item);
        break;
      }
      case "autonomy": {
        if (effect.constraint) pushUnique(acc.constraints, effect.constraint);
        acc.autonomy = true;
        break;
      }
      case "swarm": {
        if (effect.rule) pushUnique(acc.swarmRules, effect.rule);
        break;
      }
      case "hold": {
        if (effect.statement && effect.check) {
          acc.holds.push({ statement: effect.statement, check: effect.check });
        }
        break;
      }
      case "single_shot": {
        if (effect.constraint) pushUnique(acc.constraints, effect.constraint);
        acc.singleShot = true;
        break;
      }
      case "quality_bar": {
        acc.qualityBars.push({
          phrase: match.phrase,
          primitive: match.groups.primitive ?? "primitive",
          target: (match.groups.target ?? "").trim(),
          constraint: fillTemplate(effect.constraint ?? "", match),
          unknown: fillTemplate(effect.unknown ?? "", match),
        });
        break;
      }
      case "priority": {
        if (effect.constraint) pushUnique(acc.constraints, fillTemplate(effect.constraint, match));
        const low = capitalize((match.groups.low ?? "").trim());
        const high = capitalize((match.groups.high ?? "").trim());
        if (low) acc.priorities.push({ item: low, weight: 2 });
        if (high) acc.priorities.push({ item: high, weight: 5 });
        break;
      }
      case "vague_defect": {
        if (effect.clarify) {
          const clarify = effect.clarify;
          acc.vagueDefects.push({
            phrase: match.phrase,
            unknown: fillTemplate(effect.unknown ?? "", match),
            clarify: {
              question: fillTemplate(clarify.question, match),
              why_it_matters: fillTemplate(clarify.why_it_matters, match),
              options: clarify.options.slice(0, 4).map((option) => fillTemplate(option, match)),
              default_if_forced: fillTemplate(clarify.default_if_forced, match),
            },
          });
        }
        break;
      }
      case "noop": {
        acc.noops.push(match.phrase);
        break;
      }
    }
  }

  acc.priorities = dedupePriorities(acc.priorities);
  return acc;
}

function dedupePriorities(priorities: Priority[]): Priority[] {
  const byItem = new Map<string, Priority>();
  for (const priority of priorities) {
    const key = priority.item.toLowerCase();
    const existing = byItem.get(key);
    if (!existing || existing.weight < priority.weight) byItem.set(key, priority);
  }
  return [...byItem.values()];
}

function qualityEvidence(text: string): number {
  const tokens = text.toLowerCase().match(/[\p{L}][\p{L}'-]*|\d+(?:\.\d+)?/gu) ?? [];
  return tokens.filter((token) => QUALITY_EVIDENCE.has(token) || /^\d/.test(token)).length;
}

function nounPhrase(statement: string): string {
  const cleaned = statement
    .replace(/[.!?]+$/, "")
    .replace(/^(?:on|in|at|to|for|with|about|of|from|into|onto|around)\s+/i, "")
    .replace(/^(?:a|an|the|my|our|some|more)\s+/i, "")
    .trim();
  const words = cleaned.split(/\s+/).slice(0, 5).join(" ");
  return words.toLowerCase();
}

function swarmUnits(requirements: Requirement[]): { requirementId: string; text: string }[] {
  const units: { requirementId: string; text: string }[] = [];
  for (const requirement of requirements) {
    const body = requirement.statement.replace(/[.]+$/, "").trim();
    const parts = body
      .split(/\s+and\s+|,\s+/i)
      .map((part) => part.trim())
      .filter((part) => part.split(/\s+/).length >= 2);
    if (parts.length > 1) {
      for (const part of parts) units.push({ requirementId: requirement.id, text: part });
    } else {
      units.push({ requirementId: requirement.id, text: body });
    }
  }
  return units;
}

function buildSwarm(requirements: Requirement[]): SwarmPlan {
  const units = swarmUnits(requirements);
  if (units.length < 2) {
    return {
      requested: true,
      parallelizable: false,
      workstreams: [],
      note: "Only one actionable requirement was found, so this work cannot be split into parallel workstreams. Run it as a single workstream and say so, instead of faking a swarm.",
    };
  }
  const maxStreams = 6;
  const groups: { requirementId: string; text: string }[][] =
    units.length > maxStreams
      ? [...units.slice(0, maxStreams - 1).map((unit) => [unit]), units.slice(maxStreams - 1)]
      : units.map((unit) => [unit]);
  const workstreams: Workstream[] = groups.map((group, index) => ({
    id: `ws${index + 1}`,
    name:
      group.length === 1
        ? capitalize(nounPhrase(group[0].text)) || `Workstream ${index + 1}`
        : `${group.length} work items`,
    owns: group.map((unit) => `${unit.requirementId}: ${unit.text}`),
    deliverables: group.map((unit) => ensureSentence(unit.text)),
    depends_on: [],
  }));
  return {
    requested: true,
    parallelizable: true,
    workstreams,
    note: "Ownership is expressed by requirement and is disjoint by construction. Before starting, map each workstream to a disjoint set of files and write that mapping down; if two workstreams must touch the same file, say so and run those in order instead of in parallel.",
  };
}

function hypeClarify(): ClarifyPayload {
  return {
    question: "There is no instruction in that prompt: what should the agent actually change?",
    why_it_matters:
      "The prompt is reaction, not a request, so there is nothing to turn into work without guessing.",
    options: [
      "Nothing: it was just hype, so do nothing",
      "There is a real task coming in the next message",
      "I meant something specific by it and will rephrase it",
    ],
    default_if_forced:
      "Make no changes. Record the prompt as a no-op and wait for the next instruction.",
  };
}

function verificationOnlyClarify(phrase: string | undefined): ClarifyPayload {
  const what = phrase ? `"${phrase}"` : "These rules";
  return {
    question: `What task should ${what} apply to?`,
    why_it_matters:
      "The prompt says how to work, not what to build, so there is nothing concrete for these rules to be applied to yet.",
    options: [
      "Continue the task already in progress: I will name it in the next message",
      "Apply it to the task I describe next",
      "Nothing right now: just acknowledge and stop",
    ],
    default_if_forced:
      "Make no changes. State the rules you will apply and wait for the task.",
  };
}

function genericClarify(acc: Accumulated): ClarifyPayload {
  if (acc.autonomy) {
    return {
      question: "You asked the agent to keep working without questions: what should it be working on?",
      why_it_matters:
        "The prompt says how to work, not what to build, so there is no requirement to act on yet.",
      options: [
        "Continue the task already in progress: I will name it in the next message",
        "Start the task I describe in the next message",
        "Nothing right now: just acknowledge and stop",
      ],
      default_if_forced:
        "Make no changes. Report that the prompt contains only working instructions, and wait for the task.",
    };
  }
  return {
    question: "What should change in the project, and how will we know it worked?",
    why_it_matters:
      "The prompt contains no concrete, checkable requirement, so any work now would be a guess.",
    options: [
      "Build something new: name the feature and where it should live",
      "Fix or change existing behaviour: say what it does now and what it should do",
      "Change how something looks: name the target and the look you want",
      "Nothing yet: you are thinking out loud",
    ],
    default_if_forced:
      "Make no changes. Report your reading of the prompt and wait for the next instruction.",
  };
}

function article(text: string): string {
  return /^[aeiou]/i.test(text.trim()) ? "an" : "a";
}

function bareNounClarify(noun: string): ClarifyPayload {
  const article = /^[aeiou]/.test(noun) ? "an" : "a";
  return {
    question: `Is "${noun}" new work, or a change to something that already exists?`,
    why_it_matters:
      "The prompt names a thing but no action, and building it from scratch is very different work from fixing or restyling the one that exists.",
    options: [
      `Add ${article} ${noun}: nothing like it exists yet`,
      `Fix the existing ${noun}: say what is wrong with it now`,
      `Restyle the existing ${noun} without changing behaviour`,
      "Neither: it is a different thing, described in the next message",
    ],
    default_if_forced: `Treat it as new work: add ${article} small first version of the ${noun}, record that assumption, and show it before building further.`,
  };
}

function qualityClarify(quality: Accumulated["qualityBars"][number]): ClarifyPayload {
  const target = quality.target || "result";
  return {
    question: `What should the ${target} look like, concretely, so we can tell it is not just ${article(quality.primitive)} ${quality.primitive}?`,
    why_it_matters:
      "This is a quality bar, not a specification: without concrete shape, materials or detail, every attempt is either a bare primitive or a guess.",
    options: [
      `Proportions and silhouette: it should read as ${article(target)} ${target} with a specific outline, not ${article(quality.primitive)} ${quality.primitive}`,
      "Materials and palette: name the surfaces and the colours it should use",
      "Detail and features: name what a viewer must be able to see on it",
      "Match a reference: point at an image, a game or a scene to match",
    ],
    default_if_forced: `Build a modest but clearly non-primitive ${target}: vary the silhouette away from a ${quality.primitive}, vary the material, and add one landmark detail. Record that assumption and show it before going further.`,
  };
}

function clarifyFrom(
  payload: ClarifyPayload,
  understood: string[],
  idioms: Idiom[],
  acc: Accumulated,
  extraUnknowns: string[],
  answer?: string,
): ClarifyResult {
  const understoodSoFar = [...understood];
  for (const unknown of extraUnknowns) pushUnique(understoodSoFar, unknown);
  if (answer) {
    pushUnique(understoodSoFar, `Received an answer: "${answer}".`);
  }
  if (understoodSoFar.length === 0) {
    understoodSoFar.push("No concrete requirement was found in the prompt.");
  }
  void acc;
  return {
    status: "needs_clarification",
    understood_so_far: understoodSoFar,
    question: payload.question,
    why_it_matters: answer
      ? `The previous answer ("${answer}") did not settle this. ${payload.why_it_matters}`
      : payload.why_it_matters,
    options: payload.options.slice(0, 4),
    default_if_forced: payload.default_if_forced,
    idioms_detected: idioms,
  };
}

function holdResult(acc: Accumulated, idioms: Idiom[], assumptions: string[] = []): ReadyResult {
  const uniqueHolds = acc.holds.filter(
    (hold, index) => acc.holds.findIndex((other) => other.statement === hold.statement) === index,
  );
  const stop =
    uniqueHolds.length > 0
      ? uniqueHolds
      : [
          {
            statement: "Make no further changes until the next instruction arrives.",
            check: "Confirm that no files, settings or state were changed after this brief was issued.",
          },
        ];
  const brief: Brief = {
    goal: "Make no changes until the next instruction.",
    requirements: stop.map((hold, index) => ({
      id: `R${index + 1}`,
      statement: ensureSentence(hold.statement),
      check: hold.check,
    })),
    constraints: ["Stop work immediately; do not start anything new."],
    priorities: [],
    out_of_scope: [
      "Any change to files, settings, dependencies or game state",
      "Any further tool call that writes",
    ],
    verification: {
      steps: [
        "Confirm that no file, setting or state was changed after this brief was issued.",
        "Report the current state in one line and stop.",
      ],
      report: "One short message: that you stopped, and what (if anything) was in flight.",
    },
    swarm: null,
    assumptions,
    unknowns: [],
  };
  return {
    status: "ready",
    brief_markdown: renderBriefMarkdown(brief, idioms, ""),
    brief_json: brief,
    idioms_detected: idioms,
    assumptions: brief.assumptions,
    unknowns: brief.unknowns,
  };
}

function priorQuestion(prior: unknown): string | undefined {
  if (!prior || typeof prior !== "object") return undefined;
  const record = prior as Record<string, unknown>;
  if (typeof record.question === "string" && record.question.trim()) return record.question.trim();
  const first = Array.isArray(record.content) ? record.content[0] : undefined;
  if (first && typeof first === "object" && typeof (first as { text?: unknown }).text === "string") {
    const text = (first as { text: string }).text;
    const match = text.match(/"question"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (match) {
      try {
        return JSON.parse(`"${match[1]}"`);
      } catch {
        return match[1];
      }
    }
  }
  return undefined;
}

export function translateRagePrompt(input: TranslateInput): TranslationResult {
  const answering = Boolean(input.answer && input.answer.trim() && input.prior);
  const answer = normalizeQuotes(input.answer?.trim() ?? "");
  const promptText = normalizeQuotes(input.prompt.trim());
  // Classify the instruction form, so a clicked option's descriptive tail
  // ("Build something new: name the feature …") is never mistaken for content.
  const verdict = answering ? classifyAnswer(answerAsInstruction(answer)) : "non_answer";
  const answerRequirements =
    verdict === "task" ? extractRequirements(answerAsInstruction(answer), detectIdioms(answer)).requirements : [];
  if (verdict === "task" && answerRequirements.length === 0) {
    // A terse action choice ("add a new one") carries no noun of its own, so it
    // is kept as the instruction it is and repointed at the prompt's noun below.
    const statement = ensureSentence(capitalize(answerAsInstruction(answer)));
    answerRequirements.push({ statement, check: buildCheck(statement) });
  }
  const answerConcrete = answerRequirements.some((requirement) => isConcretePhrase(requirement.statement));

  // A non-answer never joins the corpus: if it did, its filler would be
  // extracted as a requirement even though the answer carries no task.
  const answered = answering && verdict === "task";
  const corpus = answered
    ? `${promptText}${/[.!?]$/.test(promptText) ? " " : ". "}${answerAsInstruction(answer)}`
    : promptText;
  const projectContext = input.project_context?.trim() ?? "";

  const matches = detectIdioms(corpus);
  const acc = accumulate(matches);
  const idioms: Idiom[] = matches
    .filter((match) => match.entry.effect.kind !== "noop")
    .map((match) => {
      const summary = idiomSummary(match);
      return { phrase: summary.phrase, entry_id: summary.entry_id, expansion: summary.expansion };
    });
  const allIdioms: Idiom[] = matches.map((match) => {
    const summary = idiomSummary(match);
    return { phrase: summary.phrase, entry_id: summary.entry_id, expansion: summary.expansion };
  });

  if (answering && verdict === "cancel") {
    return holdResult(acc, allIdioms, [`The user cancelled the question with: "${answer}".`]);
  }

  if (acc.holds.length > 0) return holdResult(acc, allIdioms);

  const extraction = extractRequirements(corpus, matches);
  const requirements: { statement: string; check: string }[] = [...extraction.requirements];
  for (const answered of answerRequirements) {
    if (!requirements.some((requirement) => requirement.statement === answered.statement)) {
      requirements.push({ statement: answered.statement, check: answered.check });
    }
  }
  if (requirements.length === 0) {
    for (const requirement of acc.verificationRequirements) requirements.push(requirement);
  }

  const ungroundedQuality = acc.qualityBars.filter((quality) => qualityEvidence(corpus) < 2);
  const understood: string[] = [];
  for (const requirement of requirements) pushUnique(understood, `Understood: ${requirement.statement}`);
  for (const idiom of idioms) pushUnique(understood, `Read "${idiom.phrase}" as: ${idiom.expansion}`);
  for (const phrase of acc.noops) {
    pushUnique(understood, `Dropped "${phrase}": hype with no instruction in it (recorded as a no-op).`);
  }

  const noopOnly = requirements.length === 0 && acc.noops.length > 0 && !acc.autonomy;

  // Ambiguity beats default_if_forced: an answer that does not settle the
  // question means the task is still ambiguous, so ask again instead of
  // guessing. This runs for a fresh prompt and for a prompt plus answer.
  const gate = (): ClarifyResult | null => {
    if (acc.vagueDefects.length > 0 && !answerConcrete) {
      const defect = acc.vagueDefects[0];
      return clarifyFrom(defect.clarify, understood, allIdioms, acc, [defect.unknown], answering ? answer : undefined);
    }
    if (ungroundedQuality.length > 0 && !(answering && (answerConcrete || qualityEvidence(corpus) >= 2))) {
      return clarifyFrom(
        qualityClarify(ungroundedQuality[0]),
        understood,
        allIdioms,
        acc,
        [ungroundedQuality[0].unknown],
        answering ? answer : undefined,
      );
    }
    if (requirements.length === 0) {
      const verificationPhrase = matches.find(
        (match) => match.entry.effect.kind === "verification",
      )?.phrase;
      const payload =
        acc.verificationSteps.length > 0
          ? verificationOnlyClarify(verificationPhrase)
          : noopOnly
            ? hypeClarify()
            : genericClarify(acc);
      return clarifyFrom(payload, understood, allIdioms, acc, [], answering ? answer : undefined);
    }
    const bareNaming =
      extraction.nounOnly &&
      !projectContext &&
      qualityEvidence(corpus) < 2 &&
      requirements[0].statement.split(/\s+/).length <= 4 &&
      (!answering || answerRequirements.length === 0);
    if (bareNaming) {
      const noun = nounPhrase(requirements[0].statement);
      if (noun && !isHypeOnly(noun) && isLikelyNounPhrase(noun)) {
        return clarifyFrom(bareNounClarify(noun), understood, allIdioms, acc, []);
      }
    }
    return null;
  };

  const gated = gate();
  if (gated) return gated;

  const promptOnly = answering ? extractRequirements(promptText, detectIdioms(promptText)) : extraction;
  const promptNoun =
    promptOnly.nounOnly && promptOnly.requirements.length > 0
      ? nounPhrase(promptOnly.requirements[0].statement)
      : "";
  if (answering && promptNoun) {
    const answerKeys = new Set(answerRequirements.map((requirement) => requirement.statement));
    for (const requirement of requirements) {
      if (!answerKeys.has(requirement.statement)) continue;
      const terse = answerAsInstruction(answer).split(/\s+/).length <= 6;
      const repointed = terse
        ? requirement.statement.replace(/\b(one|it|that|this|them)\b/i, promptNoun)
        : requirement.statement;
      if (repointed !== requirement.statement) {
        requirement.statement = repointed;
        requirement.check = buildCheck(repointed);
      }
    }
  }

  const assumptions: string[] = [];
  const unknowns: string[] = [];

  if (answering) {
    const question = priorQuestion(input.prior);
    assumptions.push(
      question
        ? `The user answered "${question}" with: "${answer}".`
        : `The user answered the previous question with: "${answer}".`,
    );
    if (requirements.length === 0) {
      const fallback = answer || promptText;
      requirements.push({
        statement: ensureSentence(capitalize(fallback)),
        check: "Re-read the diff and state in one line how you confirmed the requirement; if you could not, say so.",
      });
      unknowns.push(
        "No concrete requirement could be grounded from the prompt itself; the brief acts on the answer alone.",
      );
    }
    for (const quality of acc.qualityBars) {
      assumptions.push(
        `The quality bar "${quality.phrase}" was resolved from the answer; the concrete target look is what the answer says.`,
      );
    }
    for (const defect of acc.vagueDefects) {
      assumptions.push(
        `"${defect.phrase}" names no defect on its own; the answer was used to decide what to change.`,
      );
    }
  } else {
    for (const quality of ungroundedQuality) unknowns.push(quality.unknown);
  }

  if (!projectContext) {
    unknowns.push(
      "No project context was supplied: file-level ownership, build commands and test commands must be filled in by the executor before starting.",
    );
  }

  const hasImperative = requirements.some((requirement) =>
    /^(?:add|create|build|make|fix|change|set|remove|delete|update|implement|replace|move|wire|expand|design|grow|scale|tune|balance|nerf|buff)\b/i.test(
      requirement.statement,
    ),
  );
  const usable = hasImperative
    ? requirements.filter(
        (requirement) =>
          !(
            requirement.statement.split(/\s+/).length <= 3 &&
            isConcretePhrase(requirement.statement) &&
            !/^(?:add|create|build|make|fix|change|set|remove|delete|update|implement|replace|move|wire|expand|design|grow|scale|tune|balance|nerf|buff)\b/i.test(
              requirement.statement,
            )
          ),
      )
    : requirements;

  const finalRequirements: Requirement[] = [];
  const seenStatements = new Set<string>();
  for (const requirement of usable) {
    const key = requirement.statement.toLowerCase();
    if (seenStatements.has(key)) continue;
    seenStatements.add(key);
    finalRequirements.push({
      id: `R${finalRequirements.length + 1}`,
      statement: requirement.statement,
      check: requirement.check,
    });
  }

  if (acc.singleShot) {
    assumptions.push(
      "Single shot: no follow-up questions. If something in this brief is wrong, correct it in the brief rather than asking.",
    );
  }

  const constraints = [...acc.constraints];
  for (const quality of acc.qualityBars) {
    if (qualityEvidence(corpus) >= 2) pushUnique(constraints, quality.constraint);
  }

  const verificationSteps: string[] = [];
  pushUnique(verificationSteps, "Re-read the full diff before reporting done.");
  pushUnique(verificationSteps, "State which requirements you verified, how, and which ones you could not verify.");
  for (const step of acc.verificationSteps) pushUnique(verificationSteps, step);
  if (acc.verificationSteps.length === 0) {
    pushUnique(
      verificationSteps,
      "Run the build and the test suite if the project has them, and paste the actual result.",
    );
  }

  const goal =
    finalRequirements.length > 0
      ? joinGoal(finalRequirements)
      : "Act on the decoded prompt below.";

  const brief: Brief = {
    goal,
    requirements: finalRequirements,
    constraints,
    priorities: acc.priorities,
    out_of_scope: acc.outOfScope,
    verification: {
      steps: verificationSteps,
      report:
        "Report in one message: what changed, how each requirement was checked, anything you could not verify, and any assumption you had to make.",
    },
    swarm: acc.swarmRules.length > 0 ? buildSwarm(finalRequirements) : null,
    assumptions,
    unknowns,
  };

  return {
    status: "ready",
    brief_markdown: renderBriefMarkdown(brief, allIdioms, promptText),
    brief_json: brief,
    idioms_detected: allIdioms,
    assumptions: brief.assumptions,
    unknowns: brief.unknowns,
  };
}
