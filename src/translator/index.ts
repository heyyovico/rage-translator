import { translateRagePrompt } from "./deterministic.js";
import type { TranslateInput, TranslationResult } from "./schema.js";

/**
 * The seam a model-backed translator drops into later.
 *
 * A translator is a pure function of its input: no session state, no I/O of its
 * own beyond what its factory is configured with. The tools, the stdio entry,
 * the Node HTTP entry and the Cloudflare Worker all call whichever translator
 * `resolveTranslator()` returns, so swapping the engine changes nothing else.
 */
export interface Translator {
  readonly engine: string;
  translate(input: TranslateInput): Promise<TranslationResult>;
}

export type TranslatorFactory = (env: Record<string, string | undefined>) => Translator;

const registry = new Map<string, TranslatorFactory>();

export function registerTranslator(engine: string, factory: TranslatorFactory): void {
  registry.set(engine, factory);
}

export const DETERMINISTIC_ENGINE = "deterministic";

registerTranslator(DETERMINISTIC_ENGINE, () => ({
  engine: DETERMINISTIC_ENGINE,
  async translate(input: TranslateInput) {
    return translateRagePrompt(input);
  },
}));

/**
 * Picks the translator for this process.
 *
 * v0 ships the keyless deterministic engine only. RAGE_TRANSLATOR_ENGINE names
 * the engine; a self-hoster who registers a model-backed factory (see
 * CONTRIBUTING.md) can enable it with that variable plus their provider key.
 * The hosted public endpoint always calls the deterministic engine, so no
 * server-side model calls can be made from it.
 */
export function resolveTranslator(env: Record<string, string | undefined> = process.env): Translator {
  const engine = (env.RAGE_TRANSLATOR_ENGINE ?? DETERMINISTIC_ENGINE).trim() || DETERMINISTIC_ENGINE;
  const factory = registry.get(engine);
  if (!factory) {
    const available = [...registry.keys()].join(", ");
    throw new Error(
      `Unknown translator engine "${engine}". This build ships: ${available}. ` +
        "Model-backed engines must be registered with registerTranslator() and bundled at build time; see CONTRIBUTING.md.",
    );
  }
  return factory(env);
}

export { translateRagePrompt } from "./deterministic.js";
export * from "./schema.js";
