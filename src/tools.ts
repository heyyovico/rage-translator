import { detectIdioms, idiomSummary, allEntries, findByCategory, lookup } from "./lexicon/index.js";
import type { LexiconEntry } from "./lexicon/index.js";
import type { Translator } from "./translator/index.js";
import type { TranslateInput, TranslationResult } from "./translator/schema.js";

export const TOOL_NAMES = {
  translate: "translate_rage_prompt",
  lookup: "lookup_idiom",
  list: "list_idioms",
} as const;

export const TRANSLATE_TOOL_DESCRIPTION = [
  "Turn a rage prompt (an underspecified, slang-heavy instruction such as \"add a shop and make no mistakes, let it cook\") into a brief an AI coding agent can act on.",
  "Two layers get decoded: the idiom layer (phrases that carry no literal instruction) and the intent layer (concrete requirements buried in a ramble).",
  "Returns either status=ready with brief_markdown (paste it into the agent) and brief_json (the same content as data), or status=needs_clarification with exactly one question when the prompt has no concrete checkable requirement or two readings would produce materially different work.",
  "For needs_clarification, ask the user the single question, then call this tool again with the same prompt, the user's reply in `answer`, and the previous result in `prior`, to get the ready brief.",
  "Requirements are only extracted where the prompt supports them; nothing is invented. Pass `project_context` (stack, entry points, how to build and test) when you have it.",
].join(" ");

export const LOOKUP_TOOL_DESCRIPTION =
  "Look up how Rage Translator reads one phrase: its agent-legible instruction, the literal problem it solves, what it must not be read as, and an example. Accepts a phrase or an entry id.";

export const LIST_TOOL_DESCRIPTION =
  "List the rage-phrase lexicon: every entry with its id, category, patterns and instruction, optionally filtered to one category.";

export interface IdiomDetail {
  id: string;
  category: string;
  instruction: string;
  literal_problem: string;
  not_to_be_read_as: string[];
  patterns: string[];
  examples: string[];
}

export function idiomDetail(entry: LexiconEntry): IdiomDetail {
  return {
    id: entry.id,
    category: entry.category,
    instruction: entry.instruction,
    literal_problem: entry.literal_problem,
    not_to_be_read_as: entry.not_to_be_read_as,
    patterns: entry.patterns,
    examples: [`${entry.example.prompt} -> ${entry.example.translation}`],
  };
}

export interface ToolDependencies {
  translator: Translator;
}

export async function runTranslate(
  deps: ToolDependencies,
  input: TranslateInput,
): Promise<TranslationResult> {
  return deps.translator.translate(input);
}

export function runLookup(phrase: string): {
  query: string;
  matches: IdiomDetail[];
  detected_in_query: { phrase: string; entry_id: string; expansion: string }[];
} {
  const trimmed = phrase.trim();
  const matches = lookup(trimmed, 5);
  const detected_in_query = detectIdioms(trimmed).map((match) => {
    const summary = idiomSummary(match);
    return { phrase: summary.phrase, entry_id: summary.entry_id, expansion: summary.expansion };
  });
  return { query: trimmed, matches: matches.map(idiomDetail), detected_in_query };
}

export function runList(category?: string): {
  count: number;
  categories: { category: string; count: number; entry_ids: string[] }[];
  entries: IdiomDetail[];
} {
  const selected = category ? findByCategory(category) : allEntries();
  const byCategory = new Map<string, string[]>();
  for (const entry of selected) {
    const ids = byCategory.get(entry.category) ?? [];
    ids.push(entry.id);
    byCategory.set(entry.category, ids);
  }
  return {
    count: selected.length,
    categories: [...byCategory.entries()].map(([name, entry_ids]) => ({
      category: name,
      count: entry_ids.length,
      entry_ids,
    })),
    entries: selected.map(idiomDetail),
  };
}

export function toolResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload as Record<string, unknown>,
  };
}

export function toolError(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}
