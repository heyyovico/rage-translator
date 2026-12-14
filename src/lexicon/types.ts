export const LEXICON_CATEGORIES = [
  "verification",
  "scope",
  "autonomy",
  "swarm",
  "control",
  "single-shot",
  "quality",
  "priority",
  "defect",
  "noise",
] as const;

export type LexiconCategory = (typeof LEXICON_CATEGORIES)[number];

export const EFFECT_KINDS = [
  "verification",
  "scope_limit",
  "autonomy",
  "swarm",
  "hold",
  "single_shot",
  "quality_bar",
  "priority",
  "vague_defect",
  "noop",
] as const;

export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface ClarifyPayload {
  question: string;
  why_it_matters: string;
  options: string[];
  default_if_forced: string;
}

export interface LexiconEffect {
  kind: EffectKind;
  steps?: string[];
  requirement_if_alone?: { statement: string; check: string };
  constraint?: string;
  out_of_scope?: string[];
  rule?: string;
  statement?: string;
  check?: string;
  unknown?: string;
  clarify?: ClarifyPayload;
  reason?: string;
}

export interface LexiconEntry {
  id: string;
  category: LexiconCategory;
  patterns: string[];
  literal_problem: string;
  instruction: string;
  not_to_be_read_as: string[];
  example: { prompt: string; translation: string };
  must_not_match?: string[];
  effect: LexiconEffect;
}

export interface IdiomMatch {
  entry: LexiconEntry;
  phrase: string;
  pattern: string;
  start: number;
  end: number;
  groups: Record<string, string | undefined>;
}
