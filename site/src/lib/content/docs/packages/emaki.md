# @senseihq/emaki

The motion stories core. A story is one set of data files that renders three ways: **article figures** (one scene,
looping beside the text), a **story player** (the scenes as slides) and **video** (captured frame by frame by
`@senseihq/emaki-cli`), in every language you configure. Framework-free TypeScript; nothing here imports a UI library.

```sh
npm i @senseihq/emaki
```

Using a framework? Install its wrapper too: `@senseihq/emaki-svelte`, `@senseihq/emaki-react` or
`@senseihq/emaki-vue`. `npx @senseihq/emaki-cli init` sets a project up for you.

## Start-up (once, on the client)

```ts
import { setupMotion } from '@senseihq/emaki';
import { viteSource } from '@senseihq/emaki/loaders/vite';      // bundled with Vite
// import { fetchFilmSource } from '@senseihq/emaki/loaders/fetch'; // or read static files at runtime

const g = {
  films: import.meta.glob('/content/films/*/film.json', { eager: true, import: 'default' }),
  scenes: import.meta.glob('/content/films/*/scene-*.json', { import: 'default' }),
  strings: import.meta.glob('/content/films/*/strings/*.json', { import: 'default' }),
  timings: import.meta.glob('/content/films/*/timing*.json', { eager: true, import: 'default' }),
  raw: import.meta.glob(['/content/films/*/*.js', '/content/films/*/look.css'], { query: '?raw', import: 'default' }),
  index: import.meta.glob('/content/stories/index.json', { eager: true, import: 'default' }),
  bodies: import.meta.glob('/content/stories/*/*.json', { import: 'default' }),
  logos: import.meta.glob('/content/logos/*.svg', { eager: true, query: '?raw', import: 'default' }),
  site: import.meta.glob('/content/site.json', { eager: true, import: 'default' }),
  voice: import.meta.glob('/content/films/*/voice/*/*.m4a', { eager: true, query: '?url', import: 'default' }),
  voiceText: import.meta.glob('/content/films/*/voice/*.json', { eager: true, import: 'default' }),
};
export const { filmSource, contentSource, logos, site } = viteSource(g);
setupMotion({ source: filmSource, site, logos });
```

Vite only expands `import.meta.glob` in your own code, which is why the globs live in the app and the package turns
them into sources. Paths are matched by their tail, so the content folder can be anywhere.

## Exports

| Path | What |
|---|---|
| `@senseihq/emaki` | `setupMotion` (logo keys may be glob paths: `./logos/acme.svg` registers as `acme`), `useSource`, `loadFilm`, `listFilms`, `timeline`, `coverTime`, `warp`/`unwarp`; `mountScene`; `createShow` (the player controller: `poster`, `start`, `replay`, `restart`), `showKey` (its keys), `ticks` (progress), `mountPlayerChrome` (the standard toolbar: prev/play/next, ticks, count, CC, mute, voice, full screen, pop-out — voice and CC hide without voice lines; mute is the master, so the voice button dims while sound is off; `voiceToggle: false` drops the voice button; `icons` (including `voice`/`voiceOff`)/`renderTick` overrides; progress honors `--emk-accent`) and `installCapture` (the video contract); `sceneSound` (a figure's sound: its slice of the score plus its narration — `setVoice` cuts the take, `caption` reads its line), `narration` (a film's takes, in step with the picture); `voiceLines` (the voiceover script, one line per scene) and `descriptionFooter` (the player's description panel); `ScenePlayerState` + `attachScene` (a scene you drive); `evaluateScene`, `motionEnd` (when a scene's content settles, for `emaki fit`), `validateScene`, `localizeScene`, `sceneKeys`, `registerLogo`; geometry (`checkSceneGeometry`, `checkTextFit`, `resolveScene`, `flatComponents`, `portraitTransform`/`toPortrait`, `boxOf`/`sceneBoxes`, `frameAt`/`checkedTimes`; see Geometry below); i18n (`configureLocales`, `fallbackChain`, `negotiate`, `dirOf`, `t`, `formatDate`); content (`loadStory`, `listStories`, `today`); sound (`filmScore`, `playScore(ctx, dest, score, { from, to, at, end })`, `collectScore`); types |
| `@senseihq/emaki/elements` | `defineMotionElements()`: `<motion-scene film scene layout locale mode voice>` and `<motion-show film locale layout mode description chrome playerhref voicetoggle>` web components, for plain HTML, Astro, Eleventy. The show renders the standard toolbar by default (`chrome="off"` keeps the bare stage; `playerhref` adds the pop-out link; `voicetoggle="off"` drops the voice button; `icons`/`renderTick` JS properties override glyphs/ticks); `description` opens the voiceover script under the player. The scene captions its voice line behind a CC toggle (`voice="off"` cuts its narration); the elements stay uncontrolled |
| `@senseihq/emaki/loaders/vite` | `viteSource(globs)` → `{ filmSource, contentSource, logos, site }` |
| `@senseihq/emaki/loaders/fetch` | `fetchFilmSource(base)`, `fetchContentSource(base)`: static files at runtime (`emaki manifest` writes `films/index.json`) |
| `@senseihq/emaki/schemas/*` | JSON Schemas: film, scene, story, stories-index, site, strings, timing, voice |

## The content

```
content/
  site.json                    name, url, timeZone, locales, defaultLocale, rtl, brand, topics
  stories/index.json           slug, publish_date, kind, topic, tags, film, cover, social (locale-neutral)
  stories/<locale>/<slug>.json title, dek, sections[{id, title, body, points, motion}], takeaway, takeawaySub, sources
  films/<slug>/film.json       title, background, dark, fonts, scenes[{id, name, dur}], cover
  films/<slug>/scene-<id>.json components + tracks (pure function of time), portrait block
  films/<slug>/strings/<locale>.json   the scene text, as {{key}} → text
  films/<slug>/look.css · score.js · voice/<locale>.json · timing[.<locale>].json
  films/<slug>/voice/<locale>/<scene>.m4a     the narration for the site (emaki voice-web)
  logos/<name>.svg
```

A section whose `id` matches a scene id gets that scene as its figure. Text falls back `fr-CA → fr → default`.
Running times come from `timing.<locale>.json` (fitted to that language's narration), so the player, the figures
and the video stay in step in every language.

## Sound

Sound is off until the reader turns it on. Then the player plays the film's score (`score.js`) from the playhead and,
for each scene with a `voice` start in `timing.<locale>.json`, that scene's narration from where the picture is, with
the score ducked under it. A figure's sound button does the same for its one scene. The narration comes from
`FilmSource.voice(slug, locale, scene)`: a URL to `voice/<locale>/<scene>.m4a`, which `emaki voice-web` encodes
from the takes the videos use.

The voice is its own cut: the chrome's VO toggle (`V`) silences the narration while the score plays on unducked
(`show.setVoice(false)`; `voiceOn` in the state and listener). With no voice lines for the film the VO and CC
buttons hide and mute works alone. A figure whose scene has a voice line gains a CC toggle that captions the line
over the scene (`sceneSound.caption`); `voice="off"` on `<motion-scene>` cuts its narration.

## Geometry

A JSON scene's layout is checkable from its data alone (no browser). `checkSceneGeometry(spec, { margin, dur, PW, PH,
gutter })` returns `{ rule, level, orientation, t, ids, detail }[]`: `level: 'problem'` fails validation, `'note'` says
what was not checked. Rules:

- `reference`: an `"id@side"` wire end or an `anchor` that does not resolve (no such component, no box, bad side,
  a cycle); `scene`: any other authoring error (the scene is not checked further).
- `margin`: every shown box keeps `margin` px (default 16) from the frame edge, in landscape and through the portrait
  crop; a hoisted component is checked by its `portraitBox` on the portrait stage (`PW` × `PH`, default 1080 × 1920)
  or noted as unchecked. Boxes wholly outside the frame (cropped out) are not shown, so not checked.
- `near-miss`: a numeric wire end within 24 px of a box but off its edge (beyond 2 px + half the stroke).
- `overlap`: two boxes shown at once overlap, unless one contains the other or both declare the same `layer`.
  Wires are connectors and never overlap.
- `series`: boxes with the same `series` share one size and even gaps (1 px).
- `order`: a wire (or an anchored component) shows no earlier than every component it references.
- `text-fit` (with `measure`, a text width from font files): a `text` with a declared `font` is wider than its box
  (`wrap: false`) or wraps taller than it; without `measure` one note says it was skipped. `checkTextFit(spec,
  { measure })` runs it alone (per locale).
- `unchecked` (note): a transform the checks cannot follow (rotate, skew, an SVG element's scale, a percentage on a
  box without a size), a track target that is not a plain class, or a class other markup shares.

Times checked: each track's end, the settled end (`motionEnd`) and `dur` when given; the camera push counts at those
times. `resolveScene(spec)` → `{ spec, errors }` turns references into numbers (the mount calls it after
localising); `portraitTransform(portrait, PW, gutter = 48)` is the one portrait mapping the mount and the checks
share; `frameAt(spec, t, { orientation })` gives every boxed component's box and opacity at a time.

## Layouts

`landscape` 1920×1080 (the authoring board), `portrait` 1080×1920 (the same scene recomposed by its `portrait`
block), `figure` 1600×1000 (the art only, for articles).

## Light and dark

A film opts into dark with a `dark` block in `film.json` and draws it in `look.css`, the same way rokkit themes a page:

```json
"background": "#F3F0E9",
"dark": { "background": "#1E1B18", "palette": ["#191614", "#D8D0C7", "#F2ECE4", "#E0795C"] }
```

```css
#stage[data-mode="dark"] { --board:#1E1B18; --tile:#26221F; --main:#D8D0C7; --second:#F2ECE4; --accent:#E0795C }
```

Every way of showing a scene takes `mode`: `'light'`, `'dark'` or `'auto'` (the default). Auto follows the nearest
`data-mode` up the page, looking out through shadow roots, which is what rokkit's `themable` sets on `<html>` and
`<body>`. Without one it follows `prefers-color-scheme`, and it keeps following both until the scene is destroyed. A
film without a `dark` block is always drawn light. `attachScene(...).setMode(mode)` switches a mounted scene, and
`emaki validate` flags a `dark` block that `look.css` never styles, or the other way round.

## The capture contract

`installCapture(host, film, layout, locale, { mode, src })` sets `window.__show = { meta, ready, seek(t), audio() }` on
a page with no chrome and the stage at 1:1. Videos render light unless `mode: 'dark'` is passed, so a render never
depends on the machine's theme. `src: 'json' | 'js'` forces where scenes come from (a missing forced source throws),
for checking a converted scene against its code original; the routes `emaki init` writes read `?src=` and `?mode=`. `emaki sheet` and `emaki render` drive it; every framework wrapper's `ShowPage`
calls it when `capture` is set.

MIT © sensei-hq
