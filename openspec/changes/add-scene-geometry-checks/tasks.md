# Tasks

Every task is test-first: the failing spec is committed before the code that passes it, and `bun run coverage` stays
at 100% for `packages/*/src`.

## 1. Declared boxes and implicit boxes

- [x] 1.1 Add `box`, `portraitBox`, `anchor`, `series` and `layer` to the HTML component types in `scene-schema.ts`,
      and `validateScene` errors for malformed values (wrong length, negative size); verify with new cases in
      `renderer.spec.ts`
- [x] 1.2 Mount a declared box as inline `position:absolute;left;top;width;height;box-sizing:border-box`; verify in
      `mount.spec.ts` that the element's style carries the box and that a scene without boxes renders unchanged
      (existing `renderer-golden` snapshots stay identical)
- [x] 1.3 Implement `boxOf(component)` for node, logo, bars and wire (implicit) and declared HTML boxes; verify the
      node example from the spec ([1652, 352, 96, 96]) and one case per component type in a new `geometry.spec.ts`

## 2. Reference resolution

- [x] 2.1 Implement `resolveScene(spec)`: `"id@side"` wire ends and `anchor` placements to numbers, in dependency
      order; verify the spec's wire (1404, 719) and tag ([640, 368, 120, 36]) examples
- [x] 2.2 Report unresolvable references (unknown id, id without a box, unknown side) and anchor cycles; verify each
      error names the component and the reference
- [x] 2.3 Call `resolveScene` in `mountJsonScene` after localisation; verify in `mount.spec.ts` that a referenced wire
      mounts with the resolved path `d`

## 3. One portrait mapping

- [x] 3.1 Extract `portraitTransform(spec, PW, gutter = 48)` from `applyPortrait` and use it there; verify unit cases
      (scale and offset for a known crop) and that `applyPortrait` writes the same transform
- [x] 3.2 Update the portrait golden snapshots for the gutter and note the framing change in the release notes;
      verify `bun run test:ci` is green with the updated snapshots reviewed
      (No golden changed: their crops are height-limited. Width-limited crops narrow by the gutter, e.g. the sample
      film's groups, hook, pair and problem scenes; the release note is the 3.1 feat commit, as changelogithub writes
      notes from commits. `test:ci`: 956 passed.)

## 4. Pure geometry checks

- [x] 4.1 Frame evaluation: boxes with opacity, translate/scale from `evaluateScene` ops and the camera push at a
      time; checked times = each track's end plus `motionEnd`; rotate marks a box unchecked with a note; verify with a
      slide-in fixture that only the resting position is checked
- [x] 4.2 Rule: safe margin (default 16 px, configurable) in landscape and in portrait through `portraitTransform`,
      hoisted components via `portraitBox` or a skip note; verify the spec's "clipped in portrait only" scenario
- [x] 4.3 Rule: near-miss wire ends (within 24 px, off the edge beyond 2 px + half stroke); verify the 12 px scenario
- [x] 4.4 Rule: overlap, except containment or a shared `layer`; verify overlap area is reported and both exceptions
      pass
- [x] 4.5 Rule: `series` equal size and even gaps (1 px tolerance); verify the 24/24/31 scenario
- [x] 4.6 Rule: order of appearance (a wire or anchored component visible no earlier than its references); verify the
      t=1.2 vs t=1.6 scenario
- [x] 4.7 Export `checkSceneGeometry(spec, opts)` returning `{ rule, scene, orientation, t, ids, detail }[]`; document
      it in `docs/llms/packages/emaki.txt` and the authoring rules (boxes, anchors, series, layer) in
      `docs/llms/guides/scene-authoring.md`; verify the site's docs-copy spec passes

## 5. Text fit (optional fonts)

- [x] 5.1 Add fontkit as an optional dependency of emaki-cli and a `fonts` entry in the film/project config; verify
      config parsing in `config` specs
      (Project config: `emaki.config.json` `fonts: [{ family, weight, file }]`, one list for every film; fontkit is an
      optional peer, a dev dependency at the root; specs in `packages/emaki-cli/spec/fonts.spec.js`.)
- [x] 5.2 Measure single-line and wrapped text against a box's inner size using a committed test font; verify the
      "too narrow" scenario and the one-note skip without fonts

## 6. emaki validate

- [x] 6.1 Run the geometry checks for every JSON scene in landscape and portrait from `validateFilm`; list JS scenes as
      `(info) not geometry-checked`; verify a clean fixture film and a failing one (non-zero exit, one line per problem
      with film, scene, orientation, ids and numbers)
- [x] 6.2 `emaki validate --render`: for each scene at its settled end, wait for the film's font faces, compare every
      declared id's rendered box with its declaration (1 px); verify with a fixture whose look.css pads a declared box
      (reported) and a clean one (passes)
- [x] 6.3 Document `validate` geometry output and `--render` in `docs/llms/packages/emaki-cli.txt`; verify the docs
      spec passes

## 7. Integration

- [x] 7.1 Run `bun run check`, `bun run coverage` (100%) and `bun run test:browser`; verify all green
      (check 1015 passed; coverage 100% after moving the in-page functions to parity-page.js — a jsdom spec importing
      show-page.js added a second transform of it that never ran; browser 40 ✓ incl. render parity; site check, test,
      build green.)
- [x] 7.2 Against the sensei-hq website checkout, port team-learning-dojo's `share` scene (a JS scene, one of the four
      in website#60) to JSON with declared boxes and the wire's hard-coded start, run `emaki validate` and `--render`;
      verify the pure checks report the share-wire near miss, then pass once the wire end is `share-btn@right`
      (Website branch feat/share-scene-json, 2 commits: with the button at the width #60 measured and the hard-coded
      start, validate reports "end a stops 12 px short of share-btn's right edge"; with `share-btn@right` and the
      button sized from Inter 600 26 px (text fit on), validate and `--render` against the site pass, and a CSS
      override that widens the button is reported. Found on the way: near-miss must look through a container (the
      button sits on its card) — fixed in emaki with a spec.)

## Workflow follow-up

- Release as a minor version (`bun run bump minor`), then migrate the website film by film and delete each film's
  browser geometry spec once its pure checks and render parity pass.
- Archive the change after review.
