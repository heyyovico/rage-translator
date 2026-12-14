import { LEXICON_ENTRIES } from "./generated.js";
import {
  EFFECT_KINDS,
  LEXICON_CATEGORIES,
  type IdiomMatch,
  type LexiconEntry,
} from "./types.js";
import { z } from "zod";

export type { IdiomMatch, LexiconEntry, LexiconCategory, LexiconEffect } from "./types.js";

const clarifySchema = z.object({
  question: z.string().min(1),
  why_it_matters: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
  default_if_forced: z.string().min(1),
});

export const lexiconEntrySchema = z.object({
  id: z.string().min(2).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: z.enum(LEXICON_CATEGORIES),
  patterns: z.array(z.string().min(1)).min(1),
  literal_problem: z.string().min(1),
  instruction: z.string().min(1),
  not_to_be_read_as: z.array(z.string().min(1)).min(1),
  example: z.object({ prompt: z.string().min(1), translation: z.string().min(1) }),
  must_not_match: z.array(z.string().min(1)).optional(),
  effect: z.object({
    kind: z.enum(EFFECT_KINDS),
    steps: z.array(z.string().min(1)).optional(),
    requirement_if_alone: z
      .object({ statement: z.string().min(1), check: z.string().min(1) })
      .optional(),
    constraint: z.string().min(1).optional(),
    out_of_scope: z.array(z.string().min(1)).optional(),
    rule: z.string().min(1).optional(),
    statement: z.string().min(1).optional(),
    check: z.string().min(1).optional(),
    unknown: z.string().min(1).optional(),
    clarify: clarifySchema.optional(),
    reason: z.string().min(1).optional(),
  }),
});

function compile(entry: LexiconEntry): RegExp[] {
  return entry.patterns.map((pattern) => new RegExp(pattern, "gi"));
}

const compiled: { entry: LexiconEntry; patterns: RegExp[] }[] = LEXICON_ENTRIES.map(
  (entry) => ({ entry, patterns: compile(entry) }),
);

export function allEntries(): LexiconEntry[] {
  return LEXICON_ENTRIES;
}

export function findByCategory(category: string): LexiconEntry[] {
  return LEXICON_ENTRIES.filter((entry) => entry.category === category);
}

export function getEntry(id: string): LexiconEntry | undefined {
  return LEXICON_ENTRIES.find((entry) => entry.id === id);
}

// Sorted longest-phrase-first so "swarm it hard" wins over "swarm it",
// then by first appearance in the prompt, so translation order is stable.
export function detectIdioms(prompt: string): IdiomMatch[] {
  const matches: IdiomMatch[] = [];
  for (const { entry, patterns } of compiled) {
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (const match of prompt.matchAll(pattern)) {
        const phrase = match[0].trim();
        if (!phrase) continue;
        const start = (match.index ?? 0) + match[0].indexOf(match[0].trimStart());
        matches.push({
          entry,
          phrase,
          pattern: pattern.source,
          start,
          end: start + phrase.length,
          groups: { ...(match.groups ?? {}) },
        });
      }
    }
  }
  return resolveOverlaps(matches);
}

function resolveOverlaps(matches: IdiomMatch[]): IdiomMatch[] {
  const kept = [...matches].sort((a, b) => b.end - b.start - (a.end - a.start));
  const chosen: IdiomMatch[] = [];
  for (const candidate of kept) {
    const overlaps = chosen.some(
      (other) => candidate.start < other.end && other.start < candidate.end,
    );
    if (!overlaps) chosen.push(candidate);
  }
  return chosen.sort((a, b) => a.start - b.start);
}

export function idiomSummary(match: IdiomMatch): {
  phrase: string;
  entry_id: string;
  expansion: string;
  category: LexiconEntry["category"];
} {
  return {
    phrase: match.phrase,
    entry_id: match.entry.id,
    expansion: fillTemplate(match.entry.instruction, match),
    category: match.entry.category,
  };
}

export function fillTemplate(text: string, match: IdiomMatch): string {
  return text
    .replace(/\{phrase\}/g, match.phrase)
    .replace(/\{primitive\}/g, match.groups.primitive ?? "primitive")
    .replace(/\{adjective\}/g, (match.groups.adjective ?? "").trim() || "nice")
    .replace(/\{target\}/g, (match.groups.target ?? "").trim() || "thing")
    .replace(/\{low\}/g, (match.groups.low ?? "").trim())
    .replace(/\{high\}/g, (match.groups.high ?? "").trim());
}

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

// Scores how closely a free-text query matches an entry, for lookup_idiom.
function scoreEntry(entry: LexiconEntry, query: string): number {
  const q = query.toLowerCase().trim().replace(/[.!?,]+$/g, "");
  if (!q) return 0;
  if (entry.id === q) return 1;
  if (entry.patterns.some((p) => new RegExp(`^(?:${p})$`, "i").test(q))) return 0.95;
  if (entry.example.prompt.toLowerCase().includes(q)) return 0.9;
  if (entry.id.replace(/-/g, " ").includes(q)) return 0.8;
  if (entry.instruction.toLowerCase().includes(q)) return 0.5;
  if (entry.category === q) return 0.4;
  return 0;
}

export function lookup(phrase: string, limit = 5): LexiconEntry[] {
  return LEXICON_ENTRIES.map((entry) => ({ entry, score: scoreEntry(entry, phrase) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.entry);
}
