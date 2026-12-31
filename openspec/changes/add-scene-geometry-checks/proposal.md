# Proposal

## Why

Whether a film's shapes line up — a wire landing on the card it points at, a tag clear of the frame edge, four cards
with even gaps — is today only checkable in a browser, because the scenes declare where boxes *start* but leave their
*size* to CSS and text layout. The sensei-hq website wrote 130+ browser assertions of this kind after its film review;
they are slow and flaky (website#60: they pass or fail with web-font load timing) and still let a hard-coded wire drift
off a button whose width came from its text. Scenes are data already, and `evaluateScene` computes every frame without
a DOM; with the boxes declared too, the geometry becomes arithmetic that can be checked in milliseconds, exactly.

## What Changes

- **Declared boxes.** HTML components (`text`, `box`, `raw`, `head`, `checks`) MAY carry `box: [x, y, w, h]` in stage
  coordinates. A declared box is also how the component is laid out (position and size, border-box), so the check and
  the picture cannot disagree. SVG components keep their existing numbers (`node`, `logo`, `bars`, `wire`) as implicit
  boxes.
- **Anchors by reference.** A wire end MAY name a component's side (`"a": "share-btn@right"`) instead of a point, and an
  HTML component MAY be placed relative to another (`anchor: { to, side, gap }`). References resolve before mounting,
  so a wire cannot drift off its target when the target changes.
- **Pure geometry checks** over a scene and its portrait recomposition, from the data alone:
  - every reference resolves; numeric wire ends near a declared box but off its edge are reported as near misses;
  - every visible box keeps a safe margin from the frame, in landscape and in the portrait crop;
  - boxes visible at the same time do not overlap unless one contains the other or they share a declared layer;
  - boxes in a declared `series` have one size and even gaps;
  - nothing appears before what it points at (a wire or tag is visible no earlier than its target).
- **Optional text fit.** When the project's font files are given, each declared box with text and a declared `font`
  (family, weight, size, line height; `pad` for its padding, both set inline like the box) is checked to hold its
  text, by font metrics (no browser). Without fonts the check is skipped with a note.
- **One render-parity check per film** (browser): with the film's fonts loaded, every declared box renders where it is
  declared (within 1 px). It replaces fine-grained per-film browser assertions.
- **`emaki validate`** runs the pure checks for every JSON scene; `emaki validate --render` adds the parity check.
  JavaScript scenes are listed as not geometry-checked (a note, not a failure).

## Capabilities

### New Capabilities
- `scene-geometry`: declared boxes and anchor references in the scene data, their resolution, the pure geometry checks
  over a scene (landscape and portrait), the optional font-metric text fit, and the render-parity check.

### Modified Capabilities
- None. `web-components` rendering is unchanged for scenes without `box` or references.

## Impact

- `packages/emaki`: `scene-schema.ts` (box, anchor, wire refs, series, layer), `components.ts` / `renderer.ts`
  (resolve references, apply declared boxes), new `geometry.ts` (pure checks, exported).
- `packages/emaki-cli`: `film-checks.js` / `validate` wiring, `--render` parity using the existing capture browser;
  font-metric fit adds an optional dependency (fontkit) loaded only when fonts are configured.
- Backward compatible: existing scenes render as before; checks report only on what is declared.
- Follow-up outside this repo: sensei-hq website migrates its scenes' anchored elements to declared boxes and drops the
  per-film browser geometry specs as each film passes the pure checks.
