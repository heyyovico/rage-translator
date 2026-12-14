# Night Shift landing page

Source for the static site published at `https://heyyovico.github.io/rage-translator/`.

- `index.html`, `styles.css`, `app.js` — the page, one document, no framework.
- `assets/` — pixel art extracted from the approved render, client marks, and the
  two OFL fonts with their license files.
- `README.md` — this file; it is not published.

Published output lives in `docs/`, which is the GitHub Pages root. It is generated,
never hand-edited. The scripts use Node's standard library only, so there is
nothing to install:

```bash
node scripts/build-site.mjs    # regenerate docs/ from site/ + .agents/skills/rage-translate
node scripts/check-docs.mjs    # fail if docs/ has drifted from those sources
node scripts/test-site.mjs     # build checks (content, relative paths, validation)
```

`build-site.mjs` copies `SKILL.md` and `dictionary.json` out of
`.agents/skills/rage-translate` and writes them under `docs/downloads/` and
`docs/content/`, so the published page has no dependency on the repository being
public and no second copy of the skill to maintain. Every URL in the page is
relative, which is what makes it work from the `/rage-translator/` subpath.

Preview locally from the same subpath:

```bash
node scripts/build-site.mjs --out /tmp/site-preview
# serve /tmp/site-preview at /rage-translator/
```

Everything is static: no backend, no network calls at runtime beyond loading the
page's own assets, no analytics.
