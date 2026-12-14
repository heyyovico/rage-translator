# Rage Translator

**Rage in. Calm out.**

A skill that turns a rage-typed prompt — *"add the shop and the inventory, swarm it hard, make no mistakes"* — into a compact brief your coding agent can act on and verify. It decodes the slang, keeps what was actually asked, and asks exactly **one** question when the words really could mean two different jobs.

One Markdown file plus a JSON dictionary. No API key, no server, no account. Drop it into a repository and it works in any agent that reads `SKILL.md`. The command, the skill name and the skill folder are all `rage-translate`.

![The Rage Translator landing page: a pixel-art night desk, a CRT reading rage-translate, and a dialogue box][hero]

[hero]: site/landing.jpg

## Install

```bash
npx skills add heyyovico/rage-translator --skill rage-translate
```

No CLI? Copy the [skill](.agents/skills/rage-translate/SKILL.md) and the [dictionary](.agents/skills/rage-translate/dictionary.json) into `.agents/skills/rage-translate/`, or paste `SKILL.md` into your agent's instructions — the phrase table is inline, so one file is enough.

## Use it in Capy

1. Add the folder at `.agents/skills/rage-translate/` and commit it.
2. Open a **new thread**. Capy reads skills from the branch a thread starts on, so a thread opened before the commit will not see it.
3. Send `/rage-translate` with no prompt. It answers with one line — *"rage-translate is on for this conversation"* — and every request after that is translated before it is acted on. Say **"stop translating"** to switch it off.

It is behaviour for that conversation, not a setting: nothing is stored, and nothing outside the thread is intercepted.

## Use it elsewhere

Claude Code and most other agents read `.agents/skills/` or `.claude/skills/`:

```bash
mkdir -p .claude/skills && cp -r .agents/skills/rage-translate .claude/skills/
```

Then name the skill with the prompt, use the client's picker, or use the `$` form where your host takes one: `$rage-translate add the shop, swarm it hard`.

To translate a single prompt instead of a whole conversation:

```
/rage-translate add the shop and the inventory, swarm it hard, make no mistakes
```

## What you get

In:

```
add the shop and the inventory, swarm it hard, make no mistakes
```

Out:

```
Task: Add a shop and an inventory to the game.
In scope: a shop and an inventory, and nothing the prompt does not name.
Constraints: two workstreams with disjoint files; anything they share lands first, serially.
Verification: build and open the shop and the inventory; report what you actually see,
              run whatever checks the project already has, and list anything you could not check.
Interpretation: "swarm it hard" → two parallel workstreams with disjoint files (a dial);
                "make no mistakes" → proportional checks and an explicit unverified list (a gate).
```

A small, clear request gets three or four lines and no checklist; verification grows with risk, not with ceremony.

## How the words are read

- **Slang is a dial, not a requirement.** `swarm it`, `zerg it`, `go hard`, `megacook` change how the work happens. They never add a feature nobody named.
- **One question, then wait.** When two readings mean different work you get one question with concrete options and a default, and it waits for a yes — "you pick" is not a yes.
- **Translation is not permission.** "Just do it" raises effort or waives cost; irreversible actions still need approval for that specific action.
- **Last instruction wins.** Corrections and cancellations are honoured, and withdrawn scope does not come back.

## The dictionary

`dictionary.json` is a UTF-8 array of strings: `phrase`, `meaning`, `example`, `translation`, and an optional `source` where a credible public origin exists. It covers streamer dials (`swarm it`, `zerg it`, `let it cook`), engineered prompt phrases (`megacook`, `be empirical`, `prove it or hand me a counterexample`) and everyday developer commands (`put it back`, `don't touch it`, `launch tonight`, `don't make it AI slop`). Example prompts are written for this dictionary, not lifted from transcripts. The same phrases appear as a table inside `SKILL.md`, so the skill stands alone.

## Repository

```
.agents/skills/rage-translate/   the skill and its dictionary
site/                            landing page source
docs/                            the published page, generated from site/
```

Nothing is hosted for you: there is no endpoint, no account and no paid service.

## License

MIT © heyyovico

## Sponsors

[Capy](https://capy.ai)

Disclosure: I am a Capy Ambassador and I used Capy to build Rage Translator. I receive Capy Max for free through the program.
