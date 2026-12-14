import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  LOOKUP_TOOL_DESCRIPTION,
  LIST_TOOL_DESCRIPTION,
  TOOL_NAMES,
  TRANSLATE_TOOL_DESCRIPTION,
  runList,
  runLookup,
  runTranslate,
  toolError,
  toolResult,
  type ToolDependencies,
} from "./tools.js";
import { resolveTranslator, type Translator } from "./translator/index.js";
import { translateInputSchema, translationResultWireSchema } from "./translator/schema.js";
import { LEXICON_CATEGORIES } from "./lexicon/types.js";
import { VERSION } from "./version.js";

const idiomDetailSchema = z.object({
  id: z.string(),
  category: z.string(),
  instruction: z.string(),
  literal_problem: z.string(),
  not_to_be_read_as: z.array(z.string()),
  patterns: z.array(z.string()),
  examples: z.array(z.string()),
});

const detectedIdiomSchema = z.object({
  phrase: z.string(),
  entry_id: z.string(),
  expansion: z.string(),
});

const lookupOutputSchema = z.object({
  query: z.string(),
  matches: z.array(idiomDetailSchema),
  detected_in_query: z.array(detectedIdiomSchema),
});

const listOutputSchema = z.object({
  count: z.number(),
  categories: z.array(
    z.object({ category: z.string(), count: z.number(), entry_ids: z.array(z.string()) }),
  ),
  entries: z.array(idiomDetailSchema),
});

export interface ServerOptions {
  translator?: Translator;
  env?: Record<string, string | undefined>;
}

/**
 * Builds the MCP server with all three tools registered. Every transport
 * (stdio, Node HTTP, Cloudflare Worker) gets its tools from here, so the tool
 * contract cannot drift between deployments.
 */
export function createServer(options: ServerOptions = {}): McpServer {
  const translator = options.translator ?? resolveTranslator(options.env ?? process.env);
  const deps: ToolDependencies = { translator };
  const server = new McpServer(
    { name: "rage-translator", version: VERSION },
    {
      instructions:
        "Rage Translator turns underspecified, slang-heavy coding prompts into briefs an agent can act on. Call translate_rage_prompt with the user's prompt verbatim. If it returns needs_clarification, ask the user its one question and nothing else, then call it again with `answer` and `prior`. If the answer still leaves the task ambiguous it will ask again: ask the user again, and never invent work from a brief you were not given. Use lookup_idiom and list_idioms to browse the phrase lexicon.",
    },
  );

  server.registerTool(
    TOOL_NAMES.translate,
    {
      title: "Translate a rage prompt into a brief",
      description: TRANSLATE_TOOL_DESCRIPTION,
      inputSchema: translateInputSchema,
      outputSchema: translationResultWireSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => {
      if (!input.prompt || !input.prompt.trim()) {
        return toolError("translate_rage_prompt needs a non-empty prompt.");
      }
      const result = await runTranslate(deps, {
        prompt: input.prompt,
        project_context: input.project_context,
        answer: input.answer,
        prior: input.prior,
      });
      return toolResult(result);
    },
  );

  server.registerTool(
    TOOL_NAMES.lookup,
    {
      title: "Look up one rage phrase",
      description: LOOKUP_TOOL_DESCRIPTION,
      inputSchema: {
        phrase: z.string().min(1).describe("The phrase to look up, such as \"make no mistakes\"."),
      },
      outputSchema: lookupOutputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ phrase }) => toolResult(runLookup(phrase)),
  );

  server.registerTool(
    TOOL_NAMES.list,
    {
      title: "List the rage-phrase lexicon",
      description: LIST_TOOL_DESCRIPTION,
      inputSchema: {
        category: z
          .enum(LEXICON_CATEGORIES)
          .optional()
          .describe("Optional category filter, such as \"verification\" or \"scope\"."),
      },
      outputSchema: listOutputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ category }) => toolResult(runList(category)),
  );

  return server;
}
