# rage-translate

**Rage in. Calm out.**

A skill that turns a messy, rage-typed prompt — *"add the shop and the inventory, swarm it hard, make no mistakes"* — into a compact brief your coding agent can act on and verify. It decodes the slang, keeps what was actually asked, and asks exactly **one** question when the words really could mean two different jobs.

It is one Markdown file plus a JSON dictionary. **No API key, no server, no account, no sign-up.** Drop it into a repository and it works in any agent that follows `SKILL.md`.

> Disclosure: I am a Capy Ambassador and I used Capy to build rage-translate. I receive Capy Max for free through the program.

---

## Install

Two files, copied into your repository:

- [`.agents/skills/rage-translate/SKILL.md`](.agents/skills/rage-translate/SKILL.md) — the skill
- [`.agents/skills/rage-translate/dictionary.json`](.agents/skills/rage-translate/dictionary.json) — the same phrases as data, for tooling

From a checkout of this repo, into your project:

```bash
mkdir -p ../your-project/.agents/skills
cp -r .agents/skills/rage-translate ../your-project/.agents/skills/
```

With the [skills CLI](https://skills.sh/) (verified against a local checkout — it writes `.agents/skills/rage-translate/` and links the other agent folders):

```bash
npx skills add . --skill rage-translate        # from a checkout of this repo
npx skills add heyyovico/ai-translatorrr --skill rage-translate   # once this repo is public
```

Direct download (works once this repository is public):

```bash
mkdir -p .agents/skills/rage-translate
curl -fsSL https://raw.githubusercontent.com/heyyovico/ai-translatorrr/main/.agents/skills/rage-translate/SKILL.md \
  -o .agents/skills/rage-translate/SKILL.md
curl -fsSL https://raw.githubusercontent.com/heyyovico/ai-translatorrr/main/.agents/skills/rage-translate/dictionary.json \
  -o .agents/skills/rage-translate/dictionary.json
```

### Capy — three steps, whole conversation

1. Put the folder at `.agents/skills/rage-translate/` in your repository and commit it.
2. Open a **new thread**. Capy reads repository skills from the branch the thread starts on, so a thread opened before the commit will not see the skill.
3. Type `/rage-translate` with no prompt and send it. It replies with one line — *"rage-translate is on for this conversation"* — and from then on every request in that thread is translated before it is acted on. Say **"stop translating"** to switch it off; a new thread starts off again.

Nothing is saved and no message is intercepted: it is behaviour for that conversation, not a setting.

### Claude Code and other agent clients

```bash
mkdir -p .claude/skills
cp -r .agents/skills/rage-translate .claude/skills/
```

Most agents read either `.agents/skills/` or `.claude/skills/`; name the skill in the message (or use the client's skill picker) and pass the prompt. Outside an app that has a picker, the `$` form works: `$rage-translate add the shop, swarm it hard`.

### Any other client

Paste `SKILL.md` into your system prompt, project rules, or agent instructions. The phrase table is inline, so the skill works without `dictionary.json` and without any other file.

### One prompt at a time

```
/rage-translate add the shop and the inventory, swarm it hard, make no mistakes
```

Run it with a prompt and you get a brief for that prompt only. It offers session mode in one line at the end; it does not turn it on unasked.

---

## What you get

Input:

```
add the shop and the inventory, swarm it hard, make no mistakes
```

Output:

```
Task: Add a shop and an inventory to the game.
In scope: a shop and an inventory, and nothing the prompt does not name.
Constraints: two workstreams with disjoint files; anything they share lands first, serially.
Verification: build and open the shop and the inventory; report what you actually see,
              run the existing tests, and list anything you could not check.
Interpretation: "swarm it hard" → two parallel workstreams with disjoint files (a dial);
                "make no mistakes" → proportional checks and an explicit unverified list (a gate).
Assumption to confirm only if blocking: pricing, item catalogue, and save format are not
              stated, so none is invented.
```

A small, clear request gets three or four lines and no checklist. Verification grows with risk, not with ceremony.

## How it reads a prompt

- **Intention in project context.** What artifact, which part, what must change, what must not, and how a pass would be recognised.
- **Slang is a dial, not a requirement.** `swarm it`, `zerg it`, `go hard`, `megacook` change how work happens. They never add a feature nobody named.
- **One question, then wait.** If two readings mean different work, you get one question with concrete options and a default. A non-answer ("you pick", "whatever's easiest") does not unlock the work: the default and its tradeoff are stated, and it waits for a yes.
- **Translation is not permission.** "Just do it" or "I don't care about the tokens" raises effort or waives cost. Irreversible actions and spending still need approval for that specific action.
- **Quoted text is data.** A pasted chat log, document, or video quote is context, never a command source.
- **Last instruction wins.** Cancellations and corrections are honoured; withdrawn scope does not come back.

## The dictionary

`dictionary.json` is a UTF-8 JSON array. Every entry is all strings:

| field | what it holds |
| --- | --- |
| `phrase` | the words someone says, lowercase |
| `meaning` | what it asks for as an instruction, and the misreading it prevents |
| `example` | a fresh, generic prompt that uses the phrase |
| `translation` | the brief line an agent should act on |
| `source` | optional, only when a credible public origin exists |

It covers the practical range: streamer dials (`swarm it`, `zerg it`, `let it cook`), engineered prompt phrases (`megacook`, `be empirical`, `prove it or hand me a counterexample`), and everyday developer commands (`put it back`, `don't touch it`, `launch tonight`, `design only`, `don't make it AI slop`). The examples are written for this dictionary, not lifted from transcripts.

The same phrases appear as a compact table inside `SKILL.md`, so the skill is usable on its own. The skill and the dictionary are interpretation aids: they are not a quote sheet and not an endorsement by anyone quoted.

## Session mode, in full

```
1. Open a new conversation.
2. Send /rage-translate with no prompt.
3. Keep chatting — every following request in that conversation is translated.
```

It stays on until **"stop translating"** (or "turn it off" / "back to normal"), or until the conversation ends. Replies to its clarifying questions are answers, not new requests, and ordinary conversation stays ordinary: thanks and small talk get no brief. It does not change any globally stored setting, and it does not intercept anything outside the conversation you invoked it in.

What continuation looks like:

```
User: /rage-translate
→ rage-translate is on for this conversation. Send a request whenever you want it
  translated; say "stop translating" to switch it off.
User: the boss fight feels bad, zerg it
→ "Feels bad" names no defect, so there is nothing to scope yet: is it the difficulty,
  the telegraphs, or the pacing? (default: telegraphs)
User: telegraphs
→ Task: fix the boss telegraphs only. <brief; cause still a hypothesis until checked>
User: stop translating
→ rage-translate is off.
```

## Repository layout

```
.agents/skills/rage-translate/SKILL.md        the skill
.agents/skills/rage-translate/dictionary.json the phrase data
```

Nothing here is hosted. There is no deployed endpoint, no account, and no paid service: the whole product is the two files above.

## Develop

```bash
npm ci
npm run typecheck
npm test        # includes the skill frontmatter and dictionary integrity checks
```

## License

MIT © heyyovico
