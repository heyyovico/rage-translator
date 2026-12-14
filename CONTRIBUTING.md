# Contributing

Rage Translator is a skill and the phrase dictionary behind it: `.agents/skills/rage-translate/`. Two things stay sacred:

1. **Nothing invented.** A requirement exists only if the prompt supports it.
2. **Ask instead of guess.** When two readings mean materially different work, the skill asks one question.

There is no server, no build step and nothing to install. Contributing a phrase means editing JSON and one Markdown table.

## Add or fix a phrase

The dictionary is `.agents/skills/rage-translate/dictionary.json`: a UTF-8 JSON array with one object per phrase.

```jsonc
{
  "phrase": "don't overcook it",                 // the words someone says, lowercase
  "meaning": "Scope limit: ...",                 // the instruction, plus the misreading it prevents
  "example": "add the jump button but don't overcook it",  // must contain the phrase
  "translation": "Deliver the jump button only. ...",      // the brief line an agent acts on
  "source": "https://..."                        // optional, only for a credible public origin
}
```

1. Append the entry. Keep every field a trimmed string, and keep phrases unique.
2. Add the same phrase to the table inside `.agents/skills/rage-translate/SKILL.md`. That table is what makes the skill work without the JSON file, so the two must match exactly.
3. Check your edit:

```bash
node scripts/check-skill.mjs
```

It needs Node 20 or newer and nothing else — no install, no lockfile, no network. It verifies the frontmatter, the shape and uniqueness of every dictionary entry, that each example contains its phrase, and that the `SKILL.md` table and the dictionary list the same phrases. Problems print as `FAIL …` lines and the command exits non-zero; success prints `OK rage-translate: …`.

4. Open a pull request. CI runs the same command and nothing else.

Rules for entries:

- Tie every entry to a phrase people actually say. Do not invent dialect.
- Write `meaning` for an agent: imperative, checkable, no vibes. Name the misreading it prevents.
- Write `example` fresh and generic. Do not lift a prompt, chat log or transcript from a private conversation.
- Add `source` only when there is a public URL that really shows the phrase in use.
- A phrase may constrain, verify, prioritise or ask. It must never add work nobody asked for.

## Changing the skill itself

`SKILL.md` is the product: how a prompt is read, when it stops to ask, and what a brief contains. Keep the frontmatter (`name`, and a description that says when to use it) intact — the checker depends on it. When you change behaviour, update the worked examples in the same pull request, because they are what a reader trusts more than the prose.

## What stays out

This repository stays serverless and free to run:

- No hosted endpoint, deployment configuration, container or scheduled job.
- No runtime dependencies, no build step and no package manifest; the checker uses Node's standard library only.
- No telemetry, analytics, cookies or third-party requests.
- No second copy of the phrase list. `dictionary.json` and the `SKILL.md` table are the same list, and the checker keeps them that way.

If a change needs infrastructure to work, it does not belong here.

## Pull requests

- `node scripts/check-skill.mjs` must pass. CI runs it on every push and pull request.
- Skill and dictionary changes ship together when one depends on the other.
- Keep the diff to the files the change needs; the landing page lives in `docs/`.

## Layout

```
.agents/skills/rage-translate/SKILL.md        the skill
.agents/skills/rage-translate/dictionary.json the phrase data
scripts/check-skill.mjs                       dependency-free validator
docs/                                         the static landing page, served by GitHub Pages
```

## License

MIT. By contributing you agree your contribution is licensed under the same terms.
