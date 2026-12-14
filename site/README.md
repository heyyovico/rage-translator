# Rage Translator — landing page

Static, dependency-free page. No build step: `site/` is the deployable artifact.

## Preview

```sh
cd site
python3 -m http.server 4173 --bind 127.0.0.1
```

Open `http://127.0.0.1:4173/`. Serve the `site/` directory itself, not the repository root.

## Launch switch

`assets/app.js`, first two constants:

```js
var LIVE = false;          // true when the endpoint is public
var ENDPOINT_PATH = "/mcp";
```

While `LIVE` is `false`, setup shows the pre-launch notice and the endpoint path
with no copy control. Setting `LIVE = true` swaps the endpoint for
`location.origin + ENDPOINT_PATH` (the same-origin URL computed from whatever
host serves the page), reveals its copy button, and switches the status line.
No other copy changes.

## Files

- `index.html` — the page; one section per band, five specimen plates as a tablist.
- `assets/style.css` — type, grid, proof marks, responsive rules.
- `assets/app.js` — plate switching (click, arrow keys, `#plate-N`), copy buttons, launch switch.
- `assets/fonts/` — self-hosted WOFF2, Latin subsets, with the OFL licence for each family.
- `assets/favicon.svg` — the interrobang mark.

## Constraints kept

- No external requests: fonts, scripts, styles and images are all local. No analytics.
- Every control does something; the plates are labelled as hand-written examples,
  and no text input pretends to be a live translator.
- `prefers-reduced-motion`, visible focus rings, a tablist that works with arrows/Home/End.

## Typefaces

Archivo (Omnibus-Type), Source Serif 4 (Adobe), IBM Plex Mono (IBM). All SIL Open
Font License 1.1; the licence texts are in `assets/fonts/OFL-*.txt`.
