# Checkpoint

**Slice:** capture look + docs sync (branch `feat/capture-mode`), asked by the owner 2026-11-29

**Done**

- `emaki sheet|render --mode dark|light` → `?mode=` on the capture page (`{mode}` in a custom showPath). A dark
  sheet saves as `<slug>-<locale>-sheet-dark.jpg`; a `--mode` render leaves the site cover. Red tests first.
- Skills/agents: visual-reviewer and scene-builder check the dark sheet; quality gates B/C/D + per-scene checklist;
  story-media/build/review use `--mode`; scene authoring names literal borders. Mirrors (guides ↔ references) match.
- Docs: `voiceToggle` / `<motion-show voicetoggle>` / voice button dims while muted (shipped in 0.8.0, undocumented).
- Gate: 890 tests, coverage 100%, types clean.

**Remaining:** PR review + merge; release (0.9.0, new CLI flag) only with the owner's OK.

**Next command:** `gh pr checks <PR> --watch`

**Open questions:** release now or batch with the next change?

**Known broken:** nothing known.
