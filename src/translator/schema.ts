import { z } from "zod";

export const requirementSchema = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  check: z.string().min(1),
});

export const prioritySchema = z.object({
  item: z.string().min(1),
  weight: z.number().min(1).max(5),
});

export const workstreamSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  owns: z.array(z.string().min(1)),
  deliverables: z.array(z.string().min(1)),
  depends_on: z.array(z.string().min(1)),
});

export const swarmPlanSchema = z.object({
  requested: z.boolean(),
  parallelizable: z.boolean(),
  workstreams: z.array(workstreamSchema),
  note: z.string().min(1),
});

export const briefSchema = z.object({
  goal: z.string().min(1),
  requirements: z.array(requirementSchema),
  constraints: z.array(z.string().min(1)),
  priorities: z.array(prioritySchema),
  out_of_scope: z.array(z.string().min(1)),
  verification: z.object({
    steps: z.array(z.string().min(1)),
    report: z.string().min(1),
  }),
  swarm: swarmPlanSchema.nullable(),
  assumptions: z.array(z.string().min(1)),
  unknowns: z.array(z.string().min(1)),
});

export const idiomSchema = z.object({
  phrase: z.string().min(1),
  entry_id: z.string().min(1),
  expansion: z.string().min(1),
});

export const clarifyResultSchema = z.object({
  status: z.literal("needs_clarification"),
  understood_so_far: z.array(z.string()),
  question: z.string().min(1),
  why_it_matters: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(4),
  default_if_forced: z.string().min(1),
  idioms_detected: z.array(idiomSchema),
});

export const readyResultSchema = z.object({
  status: z.literal("ready"),
  brief_markdown: z.string().min(1),
  brief_json: briefSchema,
  idioms_detected: z.array(idiomSchema),
  assumptions: z.array(z.string().min(1)),
  unknowns: z.array(z.string().min(1)),
});

/**
 * The wire shape advertised as the tool's outputSchema.
 *
 * It is one flat object rather than a discriminated union because some MCP
 * clients and the SDK's own output validation handle `anyOf` unions poorly.
 * The TypeScript side stays a discriminated union (`TranslationResult`); this
 * schema is the same content flattened, with `status` as the discriminator.
 */
export const translationResultWireSchema = z.object({
  status: z.enum(["ready", "needs_clarification"]),
  understood_so_far: z.array(z.string()).optional(),
  question: z.string().optional(),
  why_it_matters: z.string().optional(),
  options: z.array(z.string()).optional(),
  default_if_forced: z.string().optional(),
  brief_markdown: z.string().optional(),
  brief_json: briefSchema.optional(),
  idioms_detected: z.array(idiomSchema),
  assumptions: z.array(z.string()).optional(),
  unknowns: z.array(z.string()).optional(),
});

export const translationResultSchema = z.discriminatedUnion("status", [
  clarifyResultSchema,
  readyResultSchema,
]);

export type Requirement = z.infer<typeof requirementSchema>;
export type Priority = z.infer<typeof prioritySchema>;
export type Workstream = z.infer<typeof workstreamSchema>;
export type SwarmPlan = z.infer<typeof swarmPlanSchema>;
export type Brief = z.infer<typeof briefSchema>;
export type Idiom = z.infer<typeof idiomSchema>;
export type ClarifyResult = z.infer<typeof clarifyResultSchema>;
export type ReadyResult = z.infer<typeof readyResultSchema>;
export type TranslationResult = z.infer<typeof translationResultSchema>;

export const translateInputSchema = z.object({
  prompt: z
    .string()
    .min(1)
    .describe(
      "The user's raw prompt, verbatim, including slang, hype and profanity. Do not clean it up before sending.",
    ),
  project_context: z
    .string()
    .optional()
    .describe(
      "Optional facts about the project that the prompt does not say: stack, entry points, how to run or build it. Used to check whether the prompt is groundable.",
    ),
  answer: z
    .string()
    .optional()
    .describe(
      "The user's reply to the question from a previous needs_clarification result. Send it with `prior` to get a ready brief.",
    ),
  prior: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      "The previous result object, when answering a needs_clarification question. Pass it with `answer`.",
    ),
});

export type TranslateInput = z.infer<typeof translateInputSchema>;
