# Spec: project layout and the multi-language format

Owner ask (2026-11-29): emaki supports a configurable folder layout and one standard multi-language format, so any
site can adopt it without restructuring; sensei-hq/website then moves its video pipeline (films/tools/*.py) onto
emaki-cli.

## Problem

`emaki.config.json` sets only two roots, `content` and `production`. Everything below them is fixed, and the fixed
names are spread over ~15 modules (`join(p.content, 'stories', locale, …)`, `p.prod(slug, locale, 'takes')`,
`join(d, 'voice', `${locale}.json`)` …). A site whose files live elsewhere must move them (that is what `emaki migrate`
does, once, for one historical layout). The website's layout today:

| Thing | Website | emaki default |
|---|---|---|
| Films | `packages/content/src/motion/films/<film>/` | `content/films/<film>/` |
| Story index | `packages/content/src/content/articles/index.json` (reader text `title`, `dek` … in the index) | `content/stories/index.json` (locale-neutral) |
| Story body | `packages/content/src/content/articles/<slug>.json` (English only) | `content/stories/<locale>/<slug>.json` |
| Narration lines | `<film>/voice/en.json` | `<film>/voice/<locale>.json` (same) |
| Timing | `<film>/timing.json` (one locale) | `<film>/timing.<locale>.json` |
| Takes, renders, out | `films/<slug>/takes`, `films/campaign/shorts/<slug>/takes`, `…/out` (gitignored) | `production/<slug>/<locale>/{takes,render,out,sheets}` |
| Campaign | `films/campaign/` | `campaign/` (already `cfg.campaign`) |
| Site settings | none (locales implied: en) | `content/site.json` |
| Site narration | takes → MP3 in the `sensei-hq-media` bucket + `voice-manifest.json` (scripts/sync_voice.py) | `<film>/voice/<locale>/<scene>.m4a` in the repo (`emaki voice-web`) |

Verified: the website's `film.json`, `voice/en.json` and `timing.json` entries (`voice`, `dur`, `holds`) already match
emaki's schemas; the story-index schema requires only `slug` and `publish_date` and allows extra fields (`app`, `video`,
`kanji` …).

## Design

### 1. `layout` in emaki.config.json

Path templates, relative to the project root. Tokens: `{film}`, `{slug}`, `{locale}`. Every key is optional; the
defaults are today's layout, so existing projects change nothing.

```jsonc
{
  "layout": {
    "site":       "content/site.json",
    "logos":      "content/logos",
    "film":       "content/films/{film}",              // the folder; files inside use the film keys below
    "storyIndex": "content/stories/index.json",
    "story":      "content/stories/{locale}/{slug}.json",
    "production": "production/{slug}/{locale}",        // takes/, render/, out/, sheets/ under it
    "campaign":   "campaign",
    // inside a film folder
    "strings":    "strings/{locale}.json",
    "voice":      "voice/{locale}.json",
    "timing":     "timing.{locale}.json",
    "voiceWeb":   "voice/{locale}/{scene}.m4a"
  }
}
```

- One module, `layout.js`, resolves every path (`L.film(slug)`, `L.story(slug, locale)`, `L.prod(slug, locale, part)` …);
  every command uses it. A spec fails if a module joins a layout name by hand (grep guard, like the existing pins check).
- `content` / `production` / `campaign` stay as shorthands for the roots (back-compatible).
- A template without `{locale}` is a single-language file. `emaki validate` refuses it when `site.json` lists more than
  one locale, naming the key to change.
- `emaki layout` prints the resolved layout (and which files exist), so adoption is checkable before anything runs.

### 2. The standard multi-language format (documented as the contract)

The per-locale files emaki already has are the standard: `strings/<locale>.json`, `voice/<locale>.json`,
`timing.<locale>.json`, `stories/<locale>/<slug>.json`, the locale-neutral story index. Two tolerance rules let a
single-language site adopt it as it is and grow into more languages without a rewrite:

1. **Reader text in the index is the default locale's.** `title`, `dek`, `kanjiGloss`, `series` in an index entry are
   read as the default locale's values when its story body has none. A body in any locale wins over them.
2. **Locale-less templates are the default locale** (rule above), so `timing.json` + `story: articles/{slug}.json`
   is valid for an English-only site; adding a locale means adding `{locale}` to those keys and giving each locale its
   file (`emaki validate` names the keys). A `--split` helper is left for when a site adds its second locale.

### 3. Narration targets for `voice-web`

`emaki voice-web` today writes `voice/<locale>/<scene>.m4a` into the repo. The website serves narration from a bucket
with a manifest. Add `voiceWeb.target`:

- `"files"` (default): today's behaviour.
- `{ "bucket": "<r2 bucket>", "key": "voice/{film}/take-{n}.mp3", "manifest": "<path>/voice-manifest.json" }`:
  encode MP3, upload with `wrangler r2 object put --remote`, write the manifest (`{film: takeCount}`) and the
  `voice` cues in the film's timing (lead/tail from config), as scripts/sync_voice.py does. Only published stories
  (by `publish_date` in the site's time zone).

### Out of scope

- The runtime: sites already hand emaki a film source (Vite globs / fetch); layout is a CLI concern.
- Instagram/X posting from the approved queue (website `scripts/post.py` in Actions) stays where it is for now;
  YouTube already publishes from the site's /admin/catalog.

## Plan

**emaki (release 0.10.0)**
1. `layout.js` resolver with defaults + `emaki layout` (print/check) — tests first; every module moved onto it with no
   behaviour change (the full suite, coverage 100%, stays green unchanged); grep guard spec.
2. Locale-less templates + validate rule; index reader text as default-locale fallback (`stories.js`).
3. `voiceWeb.target` bucket mode (encode, upload via wrangler, manifest, cues); fake wrangler/ffmpeg on PATH in specs,
   as capture.spec.js does.
4. Docs: content-model guide/reference, CLI README/llms, skills (`emaki` interview asks for the layout), `migrate`
   described as optional now.

**website**
5. `emaki.config.json` (layout pointing at the current folders), `site.json` (en, America/Chicago); move the gitignored
   takes/outputs to `production/<slug>/en/` (short films: `production/short-<slug>/en/`) with a one-off script; `emaki
   layout` and `emaki validate` clean.
6. Switch one film end to end (render → build → stage) and compare with the Python output (duration, streams, frame at
   cover time, staged post text); then all; then narration (`voice-web` bucket target) replacing sync_voice.py.
7. Retire films/tools/{render,build,stage,short_build,fit,publish}.py and scripts/sync_voice.py; update docs/posting.md.

## Acceptance

- An existing emaki project with no `layout` behaves byte-for-byte as before (the current suite passes unchanged).
- With the website's config: `emaki layout` resolves every key to an existing path; `emaki validate` passes;
  `emaki render sensei-relay --mode dark` + `emaki build sensei-relay` produce a 55.8 s 1920×1080 film with captions,
  matching the Python build's duration within 0.1 s; `emaki stage sensei-relay --dry-run` prints the same post as
  stage.py (title, description with the article link on the right site, tags, media keys).
- `emaki voice-web --target bucket` writes the same voice-manifest.json and timing cues as sync_voice.py for the
  published films.

## Decisions (owner, 2026-11-29)

1. The website moves its local production files to `production/<slug>/en/` (gitignored, a local move); emaki gets no
   per-kind layout rules.
2. The website stays single-language for now (`timing.json`, `articles/{slug}.json`, reader text in the index).

## Found in adoption (0.12.0)

- The website keeps a campaign day's Short as its own film, `short-<slug>`, because several stories also have a wide
  film of the same slug. `layout.shortFilm` (a film name with `{slug}`, default `{slug}`) names it; `stage`,
  `campaign status`/`due`, the desk's piece status and `campaign shortfilm` read it, falling back to the story's film
  when that Short film does not exist (as stage.py did).
- `voice-web --published` (0.13.0): §3's "only published stories" — every story published by today (site time zone),
  its film or Short film, only with every take; the bucket manifest lists exactly those (as sync_voice.py).
