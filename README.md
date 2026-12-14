# Rage Translator

**Say it angry. Ship it calm.**

An MCP server that turns a rage prompt — *"add the shop and the inventory, swarm it hard, make no mistakes"* — into a brief an AI coding agent can act on. It decodes the slang, pulls out the requirements that are actually in the prompt, and when the prompt is genuinely ambiguous it stops and asks **one** question instead of guessing.

Built with Capy by Vico. I get Capy Max free as a Capy Ambassador.

---

## Connect it

### Hosted endpoint (Streamable HTTP, stateless)

The remote URL is set by whoever deploys it — there is no public URL baked into this repo:

```
https://<your-worker-subdomain>.workers.dev/mcp
```

Drop that URL into any MCP client. **No session, no sign-in, no per-user state.**

**Claude Code**

```bash
claude mcp add --transport http rage-translator https://<your-worker-subdomain>.workers.dev/mcp
```

**Capy**

Settings → **MCP & plugins** → **Add MCP server** → transport **Streamable HTTP** → paste the URL → authentication **No sign-in** → owner **Only you** (or **Organization** to share it) → Save. Then **Test**; it should show 3 tools.

**Cursor**

Settings → **MCP** → **Add new MCP server** → type `command` won't fit a URL, so use the JSON form in `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "rage-translator": {
      "url": "https://<your-worker-subdomain>.workers.dev/mcp"
    }
  }
}
```

**Any other client**: point it at `<base>/mcp` with the Streamable HTTP transport. `GET <base>/health` returns the tool list and version.

### Local (stdio, one command)

```bash
npx -y rage-translator-mcp
```

Claude Code:

```bash
claude mcp add rage-translator -- npx -y rage-translator-mcp
```

Claude Desktop / Cursor / Capy (STDIO) config:

```json
{
  "mcpServers": {
    "rage-translator": {
      "command": "npx",
      "args": ["-y", "rage-translator-mcp"]
    }
  }
}
```

Local Streamable HTTP instead of stdio (same tools):

```bash
npx -y --package rage-translator-mcp rage-translator-mcp-http   # or: node dist/http.js after a build
# POST http://127.0.0.1:8787/mcp   GET http://127.0.0.1:8787/health
```

---

## When should the host call this?

Connecting an MCP server does **not** intercept the user's messages. Nothing runs automatically: the host model decides whether to call a tool, based on the tool descriptions and on whatever instruction you give it. Add a line like this to your system prompt, project rules (`CLAUDE.md`, `.cursor/rules`, `AGENTS.md`), or Capy project instructions:

> When the user's message instructs me to change code or a game (not a question, not chatter), call `rage-translator__translate_rage_prompt` first with their words exactly as written — slang, hype and all. If it returns `needs_clarification`, ask the user its single question and nothing else, then call it again with their reply as `answer` and the earlier result as `prior`. If it asks again, ask the user again: never invent work and never act on a brief I did not receive. When it returns `ready`, follow `brief_markdown` and keep the original prompt in mind only as context.

(The tool is prefixed with the server key your client assigns, `rage-translator__` in Capy; with stdio it is usually the bare tool name.)

Pass `project_context` when you have it ("Roblox Luau, entry point `src/init.server.luau`, build with `rojo build`, no test suite"). It lets the translator tell a grounded brief from a guess.

---

## Tool contract

### `translate_rage_prompt`

| input | type | notes |
| --- | --- | --- |
| `prompt` | string (required) | the user's message, verbatim |
| `project_context` | string | stack, entry points, how to build and test |
| `answer` | string | the user's reply to the previous question |
| `prior` | object | the previous result, when passing `answer` |

Exactly one of two shapes comes back.

```jsonc
// 1. There is no concrete, checkable requirement, or two readings mean different work
{
  "status": "needs_clarification",
  "understood_so_far": ["Understood: An island.", "Read \"not just a circle\" as: ..."],
  "question": "What should the island look like, concretely, so we can tell it is not just a circle?",
  "why_it_matters": "This is a quality bar, not a specification: ...",
  "options": ["Proportions and silhouette: ...", "Materials and palette: ...", "...", "..."],
  "default_if_forced": "Build a modest but clearly non-primitive island: ...",
  "idioms_detected": [{ "phrase": "not just a circle", "entry_id": "quality-bar-not-a-primitive", "expansion": "..." }]
}
```

```jsonc
// 2. Ready to act on
{
  "status": "ready",
  "brief_markdown": "# Brief\n\n## Goal\n\nAdd a health bar.\n...",
  "brief_json": {
    "goal": "Add a health bar.",
    "requirements": [{ "id": "R1", "statement": "Add a health bar.", "check": "Open the running build and look at ..." }],
    "constraints": ["No follow-up questions: deliver in a single turn."],
    "priorities": [{ "item": "The menu", "weight": 2 }, { "item": "The gameplay", "weight": 5 }],
    "out_of_scope": ["Extra features beyond the named items"],
    "verification": { "steps": ["Re-read the full diff before reporting done."], "report": "Report in one message: ..." },
    "swarm": {
      "requested": true,
      "parallelizable": true,
      "workstreams": [{ "id": "ws1", "name": "Shop", "owns": ["R1: Add the shop"], "deliverables": ["Add the shop."], "depends_on": [] }],
      "note": "Ownership is expressed by requirement and is disjoint by construction. ..."
    },
    "assumptions": ["The user answered \"...\" with: \"...\"."],
    "unknowns": ["No project context was supplied: ..."]
  },
  "idioms_detected": [{ "phrase": "make no mistakes", "entry_id": "make-no-mistakes", "expansion": "..." }],
  "assumptions": ["..."],
  "unknowns": ["..."]
}
```

Rules the translator holds to:

- **One question, never a quiz.** `needs_clarification` carries exactly one question with 2–4 concrete interpretations and a `default_if_forced` for a host that cannot ask.
- **Nothing invented.** A requirement only appears if the prompt supports it. Everything ungrounded goes to `unknowns` or becomes the question. A reply to the question is only a task when it names one: non-answers ("you pick", "whatever's easiest", "just make it good") keep the question open, and an explicit stop ("nothing right now") returns a no-change brief instead of a constructed task.
- **Ambiguity wins.** A vague answer ("make it nicer", "whatever you think", "nope, you pick") does not unlock a brief; the next step is another single question. `default_if_forced` is a fallback for hosts that cannot ask, not a way to skip asking, and no idiom ("one prompt") overrides it. An explicit stop ("nothing right now") returns a no-change brief instead of a constructed task.
- **Idioms become constraints, not tasks.** "Make no mistakes" alone adds a verification contract and asks what task to apply it to; with a task ("add a health bar and make no mistakes") it keeps the task and adds the checks.

### `lookup_idiom`

`{ phrase }` → the matching lexicon entries with `instruction`, `literal_problem`, `not_to_be_read_as`, `patterns` and an example. Also reports any idioms detected inside the phrase. Accepts a phrase ("don't overcook") or an id (`dont-overcook`).

### `list_idioms`

`{ category? }` → every entry (id, category, instruction, patterns, example), plus counts per category.

---

## Reproducible example

```
prompt: "ok chat I want an island, but not just a circle, a nice little island"
```

→ `needs_clarification` — *"What should the island look like, concretely, so we can tell it is not just a circle?"* with four options. Send the answer back:

```jsonc
{ "prompt": "ok chat I want an island, but not just a circle, a nice little island",
  "answer": "rocky cliffs, palm trees and a sandy beach, about 200 units wide",
  "prior": { ...the previous result... } }
```

→ `ready`, with requirements *An island.* and *Rocky cliffs, palm trees and a sandy beach, about 200 units wide.*, the quality-bar constraint ("the result must not read as a bare primitive"), the answer recorded as an assumption, and a "before reporting done" checklist. The literal phrase never becomes a requirement.

Synthetic prompts used in the test suite:

| prompt | result |
| --- | --- |
| `add a health bar and make no mistakes` | ready — task + verification contract |
| `make no mistakes` | asks what task to apply it to |
| `add the dash ability but don't overcook` | ready — scope limit, no extra features |
| `build the shop, let the man cook` | ready — work autonomously, report once |
| `add the shop and the inventory, swarm it hard` | ready — two workstreams, disjoint ownership |
| `fix the shop prices, swarm it hard` | ready — `parallelizable: false`, says why |
| `hold on` | ready — change nothing |
| `test it out` | ready — run it and report what was observed |
| `add the shop UI, don't spend much time on the menu, spend time on the gameplay` | ready — priority weights, both items stay in scope |
| `build the whole shop in one prompt` | ready — single shot, no follow-up questions |
| `this is bad` / `bro the code is in shambles` | asks what specifically is wrong |
| `it's overcooked, put it back` | asks which thing, and what to go back to |
| `No, scratch that, never mind` | ready — stop: the instruction was withdrawn |
| `I'm a dev now` / `you're worthless` | asks what to change; recorded as a no-op |
| `Make no mistakes.` + `nope, you pick` | asks again — a non-answer is never a work order |
| `Make no mistakes.` + `Nothing right now: stop` | ready — make no changes (explicit stop) |
| `... the sword doesn't swing, fix that ..., swarm the animations` | ready — referent kept, swarm detected |

---

## The lexicon

Fifteen entries across ten categories live in `src/lexicon/entries/<category>.json`, one JSON array per category. `npm run build` regenerates `src/lexicon/generated.ts`, which inlines every entry so the same lexicon loads in Node and in Cloudflare Workers (no filesystem). Adding a phrase means adding JSON — no code change.

```jsonc
{
  "id": "dont-overcook",                  // unique, kebab-case
  "category": "scope",                    // verification | scope | autonomy | swarm | control | single-shot | quality | priority | defect | noise
  "patterns": ["\\bdon'?t overcook\\b"],  // regex sources, case-insensitive
  "literal_problem": "…",                 // why the phrase cannot be taken literally
  "instruction": "…",                     // what the agent should do instead, in agent-legible words
  "not_to_be_read_as": ["…"],             // the misreadings that cause real damage
  "example": { "prompt": "…", "translation": "…" },
  "must_not_match": ["…"],                // phrases the entry must stay away from (tests enforce this)
  "effect": { "kind": "scope_limit", "constraint": "…", "out_of_scope": ["…"] }
}
```

`effect.kind` is how the translator treats the match: `verification` (adds checks), `scope_limit` (constraints + out-of-scope), `autonomy`, `swarm` (builds workstreams), `hold` (stop everything), `single_shot`, `quality_bar` (constraint + unknown), `priority` (weights from captured `{low}`/`{high}` groups), `vague_defect` (carries its own clarify question) and `noop` (recorded and dropped). Guidance and the reviewed process are in [CONTRIBUTING.md](CONTRIBUTING.md).

---

## How the translation works (v0, keyless)

Two layers, both deterministic:

1. **Idiom layer** — regex patterns from the lexicon mark spans like "make no mistakes". Each match becomes a constraint, a verification step, a scope limit, a priority weight, a hold, or a question. Spans are blanked out before requirements are extracted, so an idiom can never masquerade as a requirement.
2. **Intent layer** — the prompt is split into clauses, fillers ("yo", "ok chat", "basically") and request framing ("I want to", "can you") are stripped, and only clauses with an imperative verb or a concrete named thing become requirements. Each requirement gets a `check` chosen from the kind of thing named (visual, behaviour, data, performance, build).

The model is not called. v0 returns a scaffold the calling agent fills in. `RAGE_TRANSLATOR_ENGINE` selects the engine and `registerTranslator()` is the seam a model-backed one plugs into; the hosted endpoint pins the deterministic engine so it can never reach for a provider key. See [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-model-backed-translator).

---

## Develop

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest: lexicon integrity, golden cases, clarify rules, http, rate limit
npm run build       # regenerate lexicon index, compile to dist/
npm run smoke       # stdio: real MCP client against the built server
npm run smoke:http  # streamable http: boots dist/http.js and drives it with the SDK client
```

Worker:

```bash
npm run dev:worker      # wrangler dev, local workerd
npm run deploy:worker   # wrangler deploy — needs your own Cloudflare account
```

Point the HTTP smoke test at any running server, including `wrangler dev`:

```bash
SMOKE_URL=http://127.0.0.1:8787 node scripts/smoke-http.mjs
```

---

## Privacy, limits, and what is not there

- **No prompt logging, no storage.** The endpoint keeps no state between requests; a fresh MCP server handles each one and is dropped.
- **No server-side model calls** on the hosted endpoint. No API keys are read there.
- **Rate limit**: 60 requests per minute per IP, in-memory per instance, `429` with `Retry-After` and a JSON-RPC error body. Workers isolates do not share memory, so this blunts a runaway client rather than forming a security boundary.
- **No auth.** The public endpoint is unauthenticated on purpose for v0; run it locally or self-host if you need isolation.
- Not in v0: model-backed translation, a hosted deploy in this repo, a web UI, and the rage-prompt corpus (a separate effort feeds the lexicon later).

## License

MIT © heyyovico
