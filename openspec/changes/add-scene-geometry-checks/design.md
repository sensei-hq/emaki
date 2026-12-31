# Design

## Context

- A JSON scene (`SceneSpec`) is components + tracks + an optional portrait recomposition. `evaluateScene(spec, t)`
  already turns tracks into style ops with no DOM; `mountJsonScene` is a thin DOM layer over it.
- Positions are partly numeric (node, logo, bars, wire points) and partly CSS: HTML components get `left/top` from the
  scene's `css` string, and their size from padding, flex and text. That is why geometry is only knowable in a browser
  today, and why the website's browser specs depend on web-font load timing (proposal.md — Why).
- Portrait: `applyPortrait` (renderer.ts) maps the crop band with `s = min(PW / cw, fh / ch)`; hoisted elements are
  restyled by the portrait `css` string. The website's JS scenes (`W.portrait` in each film's shared.js) now keep a
  48 px side gutter, `s = min((PW − 2·48) / cw, fh / ch)`; the core does not, so JSON and JS scenes frame portrait
  differently.
- JavaScript scenes are code; their geometry lives in strings built at run time.

## Goals / Non-Goals

**Goals:**
- One source of geometry per component, used both to lay it out and to check it.
- All checks except render parity run in plain Node (vitest), deterministic, in milliseconds per film.
- Problems name the film, scene, orientation, time, ids and numbers, so they can be fixed without opening a browser.

**Non-Goals:**
- Checking JavaScript scenes' geometry (they get render parity only once they declare boxes, i.e. once migrated).
- Parsing arbitrary scene CSS to infer boxes. Anything not declared is not checked.
- Visual judgement (colour, contrast, typographic taste).

## Decisions

1. **A declared box is layout, not an annotation.** `box` is written to the element as inline `position:absolute;
   left;top;width;height;box-sizing:border-box`. An annotation-only box could drift from the CSS exactly the way the
   hard-coded wire drifted from its button; making it the layout removes the second source. *Alternative:* annotate and
   compare in the browser — keeps the browser in the loop for every check, which is what this change removes.
   Scene CSS that sets those properties with `!important` would still win; render parity catches that.

2. **Resolve references in a pure pass before mount and before checks.** `resolveScene(spec)` replaces `"id@side"`
   wire ends and `anchor` placements with numbers, in dependency order, rejecting cycles. Mount and checks both call it,
   so they see the same coordinates. Runs after `localizeScene` (text never affects geometry once boxes are declared).

3. **One portrait mapping, exported.** Extract the crop/scale maths into a pure `portraitTransform(spec, PW, gutter)`
   used by `applyPortrait` and by the checks; add the gutter (default 48, matching the website's films) so JSON and JS
   scenes frame alike. Hoisted components may declare `portraitBox`; a hoisted component without one is skipped in the
   portrait checks with a note (its position comes from CSS text).

4. **Visibility and transforms come from `evaluateScene`.** A box's opacity and translate/scale at a checked time are
   read from the ops the renderer would apply (translate/scale templates only; a rotate makes the box unchecked at that
   time, with a note). The camera `push` scales `at: "cam"` components about the stage centre. Checked times: each
   track's end and the scene's settled end (`motionEnd`), which avoids judging entrances mid-flight.

5. **Checks are a list of rules over a resolved, evaluated frame**, each returning problems
   `{ rule, film, scene, orientation, t, ids, detail }`. `emaki validate` formats them as lines like its existing film
   checks. New rules are added without touching the others.

6. **Text fit uses font files, not a browser.** fontkit reads the project's font files (`emaki.config.json` `fonts`)
   and measures advance widths with kerning at the declared family/weight/size; wrapped text is broken greedily at the
   box's inner width and compared by line count × line height. Loaded only when fonts are configured, so the core stays
   dependency-free: the core rule takes a `measure(text, font)` function and the CLI builds it. *Alternative:* canvas
   `measureText` in Node — needs a native canvas build; rejected.
   The font and padding a text is measured with are declared on the component (`font: { family, weight, size,
   lineHeight, wrap }`, `pad`) and, like a box, written as its inline style (decision 1), so the measured text and the
   drawn text cannot disagree; reading them from the scene CSS is a non-goal. (Added while implementing 5.2.)

7. **Render parity reuses the CLI's capture browser.** For each scene at its settled end: wait for the film's font faces
   (`document.fonts.load` per face, then `document.fonts.ready`), then compare each declared id's
   `getBoundingClientRect` (in stage coordinates) with its box, 1 px tolerance. One run per film replaces the
   per-assertion browser specs.

## Risks / Trade-offs

- [Declared sizes can be too small for translated text] → text fit flags it when fonts are configured; `locales.css`
  can widen per locale, and parity confirms the result.
- [Fixed boxes lose content-sizing convenience] → boxes are optional; authors declare them only on what is anchored to,
  aligned in a series, or near an edge — the things the checks are for.
- [Adding the portrait gutter changes existing JSON scenes' portrait framing slightly] → it moves them to what the JS
  scenes already do; the website's portrait frame specs (film-frames) confirm before release. Called out in the
  changelog.
- [Only translate/scale are understood] → other transforms are reported as unchecked at that time, never silently
  passed.

## Migration Plan

1. Ship the schema additions, resolution, portrait function and pure checks in a minor release; nothing changes for
   scenes that declare nothing.
2. In the website, declare boxes on anchored elements film by film (starting with the four in website#60), turn on
   `emaki validate` in CI, and delete each film's browser geometry spec once its pure checks and render parity pass.
3. Rollback: the additions are optional fields; removing them from a scene restores its old layout.

## Open Questions

- Default safe margin for Shorts (9:16) may want to be larger than 16 px for the platform's overlay UI; configurable
  per film either way.
