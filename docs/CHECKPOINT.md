# Checkpoint

**Slice:** add-scene-geometry-checks (openspec): implemented, 22/22 tasks, branch `feat/scene-geometry-checks`
(worktree `~/Developer/emaki-geometry`, on v0.14.0, not pushed).

**Done**

- Declared boxes are layout (inline, border-box, margin 0); `"id@side"` wire ends and `anchor`s resolve before mount;
  one portrait mapping with the 48 px gutter; `font`/`pad` set inline.
- Pure checks (`checkSceneGeometry`): reference, margin (landscape + portrait), near-miss (through containers),
  overlap, series, order, text fit (fontkit, project `fonts`), unchecked notes.
- `emaki validate` runs them per JSON scene; `--render` checks declared boxes in Chromium (fonts loaded, 1 px).
- Gates: `bun run check` 1015 ✓, coverage 100%, `test:browser` 40 ✓ (render parity on the geometry-check fixture
  film), site check/test/build ✓. Docs, agent and quality gate updated; site copies synced.
- Verified on the website (branch `feat/share-scene-json`, worktree `~/Developer/sensei-hq/website-geometry`): the
  share scene ported to JSON; website#60's 12 px near miss reported from data, fixed by `share-btn@right`.

**Remaining:** owner review; push + PR; release minor (`bun run bump minor`); migrate the website film by film;
archive the change.

**Next command:** `git -C ~/Developer/emaki-geometry push -u origin feat/scene-geometry-checks` (after review).

**Open questions:** Shorts safe margin (> 16 px?); whether the website commits its font files for text fit; the
ported share wire is quadratic (the original was a cubic S-curve).

**Known broken:** nothing known. The main emaki checkout still has the owner's uncommitted tts edits (untouched).
