# Checkpoint

**Slice:** add-scene-geometry-checks (openspec): implemented 22/22, pushed Dec 31, PR #37 to `main`
(branch `feat/scene-geometry-checks`, worktree `~/Developer/emaki-geometry`, on v0.14.0).

**Done**

- Declared boxes are layout (inline, border-box, margin 0); `"id@side"` wire ends and `anchor`s resolve before mount;
  one portrait mapping with the 48 px gutter; `font`/`pad` set inline.
- Pure checks (`checkSceneGeometry`): reference, margin (landscape + portrait), near-miss (through containers),
  overlap, series, order, text fit (fontkit, project `fonts`), unchecked notes.
- `emaki validate` runs them per JSON scene; `--render` checks declared boxes in Chromium (fonts loaded, 1 px).
- Gates re-run Dec 31: `bun run check` 1016 ✓, coverage 100%, `test:browser` ✓ (render parity on the fixture
  film). Docs, agent and quality gate updated; site copies synced.
- Verified on the website (PR sensei-hq/website#61, draft): the share scene ported to JSON; website#60's
  12 px near miss reported from data, fixed by `share-btn@right`; validate + `--render` pass there.

**Remaining:** owner review of PR #37; merge; release minor (`bun run bump minor`); bump the website's emaki
deps and merge website#61; migrate the website film by film; archive the change.

**Next command:** review https://github.com/sensei-hq/emaki/pull/37 — merge when happy.

**Open questions:** Shorts safe margin (> 16 px?); whether the website commits its font files for text fit; the
ported share wire is quadratic (the original was a cubic S-curve).

**Known broken:** nothing known. The main emaki checkout still has the owner's uncommitted tts edits (untouched).
