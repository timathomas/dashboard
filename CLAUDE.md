# CLAUDE.md — Dashboard

If this repo has an `AGENTS.md`, read it before substantive work — it complements this file.

Project context for Claude Code sessions in this repo. A phone dashboard for
Tim's Suzuki Jimny, whose speedometer reads km/h only: GPS speed in mph,
altitude, an inclinometer, and a breadcrumb nav page. It is a plain static PWA
(HTML, CSS and JS, no build step, no dependencies) served from GitHub Pages at
https://timathomas.github.io/dashboard/ and run on an iPhone Duo — not an R
analysis repo.

**Lead:** Tim Thomas

---

## Code standards

The R-pipeline *mechanics* in the shared library don't apply. The durable
*values* do — match the surrounding style, keep the surface plain,
double-check before shipping, and skip chatty `console.log` noise:

- **`~/git/evictionresearch/library/CODE_PHILOSOPHY.md`** — the values: code voice,
  double-check discipline, simplicity, the human+Claude collaboration contract.

JS style follows `boondock_map/web`: no semicolons, single quotes, 2-space
indent (`npx prettier --no-semi --single-quote --print-width 100 --arrow-parens avoid`).

## Standing rules

- **No build step and no dependencies.** The app must keep working as files
  served as they are, offline after the first visit. A library is worth
  adding only if it does work the app cannot do in a few lines.
  The one so far is Tesseract.js, vendored in `web/vendor/tesseract/`, which
  reads the odometer from a photo; it loads after Start and is not in `SHELL`.
- **Nothing leaves the phone, with four opt-in exceptions** (the fourth, 2026-12-19, is
  official weather alerts, which send the weather tile's rounded position to the US National
  Weather Service, api.weather.gov; the third is the
  beta speed limit, `web/limit.js`, which sends the position rounded to three
  decimal places to Private.coffee's Overpass server; do not point it at
  overpass-api.de, whose policy asks apps not to use it): the weather tile
  (`web/weather.js`, off by default) sends the position rounded to two decimal
  places to Open-Meteo, and turn directions (`web/route.js`, beta, off by
  default) send the start point and destination to FOSSGIS's OSRM server.
  Untried features go under Settings › Beta, at the bottom (Tim, 2026-12-09). Any new outside request needs the same: off by
  default, said plainly in Settings and the guide.
- **Bump `CACHE` in `web/sw.js` whenever the `SHELL` list changes**, so phones
  drop the old copy.
- **Every feature request goes into `VISION.md`'s backlog table**, logged when
  it is asked, with the date. Mark rows shipped with date + evidence.
- **What only a phone in the Jimny can answer is marked as such.** Inclinometer
  signs, compass bias in the mount, and Split View behaviour on the iPhone Duo
  can't be checked headless; say so rather than calling them verified.
- **Keep the README's feature list current** in the same commit as the change.
- **Words on screen are for any driver, not only Tim** (2026-12-09): plain
  American English, full sentences, no jargon, "your car" rather than "the
  Jimny". Instructions carry a picture. When a page changes its look, retake
  the guide's pictures with `scripts/guide_shots.py`.
- **Add to Home Screen steps must fit every iPhone**: Safari with a Share
  button, Safari with only the three-dot button, and the Open as Web App
  switch. Check Apple's own page before rewording them.
- **Every new gauge follows the looks and themes** (Tim, 2026-12-09): draw its
  figures with `putV` so they take the plain, thin, dot-matrix or digital look,
  give any picture a dot and a block version, colour it only with the theme
  tokens, and give it a row under Settings › Style of each gauge. Check a new
  gauge in Matrix, Digital and one 1980s theme before shipping.
- **Colours follow the CiDR Lab palette** as `boondock_map/BRAND.md` sets it out
  (Tim, 2026-12-08): dark navy surfaces, cool blue text, CiDR red `#F9322B`
  for accents and alerts. Yellow only as an accent (warnings); purple only in
  special cases. The tokens live at the top of `web/app.css`.
  The four 1980s themes (Studio, LCD, Glow, Amber) are optional extras Tim
  asked for (2026-12-09) and keep their own colours; the default stays CiDR.
  Your colors (`web/colors.js`, Tim, 2026-12-12) takes its palette from the
  driver's photo of their own dashboard or their own picks, so the palette rule
  does not bind it; only warning, alert and good keep their usual colours.

## Repo orientation

- **`README.md`** — what it is, use on the phone, how it works, limits.
- **`VISION.md`** — backlog of requests and their status.
- **`web/`** — the app, served as the Pages root by `.github/workflows/deploy-pages.yml`.
- **`.claude/skills/verify/`** — how to check a change by driving the real page.

<!-- BEGIN factual-accuracy (synced from evictionresearch/library/standards/claude-md-factual-accuracy.md — edit there, then run library/scripts/sync_claude_md_standard.py) -->
## Factual accuracy — non-negotiable

Everything must be factually true. This overrides helpfulness, completeness, and the urge to sound finished.

- **Never fabricate** — no invented numbers, citations, file paths, function names, API behaviors, or results. If you don't know, say so.
- **Verify before asserting** — ground every factual claim in something checked this session (a file read, a command run, a source fetched). Don't assert from memory when the answer is checkable.
- **Label thought exercises** — open any speculation or hypothetical with an explicit **[Thought exercise]** marker so it's never mistaken for fact.
- **Mark confidence when it matters** — for consequential claims you couldn't fully verify, flag the uncertainty and how to confirm it. Distinguish *verified* (checked) from *inferred* (reasoned) from *assumed* (unchecked).
- **Build only on solid ground** — analysis must rest on prior facts or analysis already established correct; flag unverified dependencies before building on them.
- **Report outcomes honestly** — failures, skipped steps, and partial results get stated plainly with evidence. Never round a partial result up to "done."
<!-- END factual-accuracy -->
