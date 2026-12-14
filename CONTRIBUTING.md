# Contributing

Rage Translator turns rage prompts into briefs. Two things stay sacred:

1. **Nothing invented.** A requirement exists only if the prompt supports it.
2. **Ask instead of guess.** When two readings mean materially different work, the translator returns one question.

## Setup

```bash
npm install
npm run typecheck
npm test
npm run build
npm run smoke        # stdio smoke test with the official MCP client
npm run smoke:http   # streamable HTTP smoke test
```

Node 24 is what CI uses; the package targets Node 20+.

## Adding a lexicon entry

The lexicon is data. Adding a phrase means adding JSON — no code changes. `npm run build` (and `npm run lexicon:index`) regenerates `src/lexicon/generated.ts`, which inlines every entry so the lexicon also loads in Cloudflare Workers.

1. Pick the category file in `src/lexicon/entries/` — `verification`, `scope`, `autonomy`, `swarm`, `control`, `single-shot`, `quality`, `priority`, `defect` or `noise`. New category? Add it to `LEXICON_CATEGORIES` and `EFFECT_KINDS` in `src/lexicon/types.ts` first.
2. Append an entry with every field:

```jsonc
{
  "id": "dont-overcook",
  "category": "scope",
  "patterns": ["\\bdon'?t overcook\\b"],          // regex sources, always compiled with /gi
  "literal_problem": "why the phrase cannot be taken literally",
  "instruction": "what the agent should do, in agent-legible words",
  "not_to_be_read_as": ["the misreading that causes damage"],
  "example": { "prompt": "…", "translation": "…" },
  "must_not_match": ["…"],                        // phrases it must stay away from
  "effect": { "kind": "scope_limit", "constraint": "…", "out_of_scope": ["…"] }
}
```

3. Choose the `effect.kind` that matches how the phrase changes work:

| kind | what the translator does |
| --- | --- |
| `verification` | adds `steps` to "before reporting done"; `requirement_if_alone` applies when the prompt has no task |
| `scope_limit` | adds a `constraint` and `out_of_scope` items |
| `autonomy` | adds a `constraint` about working without interruptions |
| `swarm` | builds workstreams from the requirements (or says the work is not parallelizable) |
| `hold` | overrides everything: `statement` + `check`, change nothing |
| `single_shot` | adds a `constraint`: no follow-up questions |
| `quality_bar` | adds a `constraint` and an `unknown`; asks when the prompt gives no concrete detail |
| `priority` | reads `{low}` / `{high}` from named groups and emits weighted priorities |
| `vague_defect` | ships its own `clarify` payload: question, why, options, default |
| `noop` | records the phrase as a no-op and drops it |

4. Add a `must_not_match` list. The test suite fails if an entry matches its own counter-examples — that is how "wait for the build" stays out of the `wait` entry.
5. `npm run lexicon:index && npm test`. The suite checks the entry shape, unique ids, compilable patterns, that the example prompt detects the entry, that the generated index is up to date, and that every counter-example is ignored.
6. Add a golden case in `tests/golden.test.ts`: prompt in, expected status, and the exact constraint/step the entry should produce. Keep the prompt synthetic unless it comes from the corpus.

Rules for entries:

- Tie every entry to a real phrase somebody actually says. Do not invent flavour phrases.
- Write the `instruction` for an agent, not a human: imperative, checkable, no vibes.
- `not_to_be_read_as` is not decoration. If removing it changes nothing, the entry is probably doing nothing either.
- Never let an entry create work. Idioms constrain, verify, prioritise or ask; they do not invent features.

## Adding a model-backed translator

The tools call a `Translator` (`src/translator/index.ts`) with one method: `translate(input) → result`. The deterministic engine is one implementation. To add another:

```ts
import { registerTranslator, type Translator } from "./translator/index.js";

const factory = (env) => ({
  engine: "anthropic",
  async translate(input) { /* call your model, return a TranslationResult */ },
} satisfies Translator);

registerTranslator("anthropic", factory);
```

- Register it at module scope in a file your entry imports before `resolveTranslator()` runs.
- Read keys from `env` only inside the factory, and throw a clear error when the key is missing.
- The translator must stay pure and transport-agnostic: no `Request`, no `Response`, no globals.
- The hosted endpoint pins `RAGE_TRANSLATOR_ENGINE=deterministic` in `src/worker.ts` on purpose: the public, unauthenticated endpoint must never make server-side model calls. A self-hoster who deploys their own Worker and changes that line takes on the cost and the key handling.

## Pull requests

- `npm run typecheck && npm test && npm run build` must pass; CI runs the same, plus a `wrangler deploy --dry-run` bundle check.
- Keep the tool contract stable. If a field changes, update `src/translator/schema.ts`, the README contract, and the tests in the same PR.
- Never log prompt contents, never add per-user state, and never add a binding to the Worker that stores data.

## Layout

```
src/
  index.ts              stdio entry (bin: rage-translator-mcp)
  http.ts               Node HTTP entry (bin: rage-translator-mcp-http)
  worker.ts             Cloudflare Workers entry
  http/mcp-fetch.ts     stateless Streamable HTTP handler shared by http.ts and worker.ts
  server.ts             McpServer + tool registration (single source of the tool contract)
  tools.ts              tool implementations
  rate-limit.ts         in-memory per-IP limiter
  lexicon/              entry types, JSON entries, generated index, loader + matching
  translator/           deterministic translator, extraction, brief rendering, schemas
scripts/                lexicon index generator, smoke tests
tests/                  vitest suites
```
