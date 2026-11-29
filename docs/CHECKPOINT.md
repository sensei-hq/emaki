# Checkpoint

**Slice:** none open — v0.9.0 shipped (2026-11-29)

**Done**

- v0.9.0 tagged and published by CI with provenance: all six packages (`emaki sheet|render --mode dark|light`;
  skills/agents check the dark look; voiceToggle documented). Release commit `20759d0`.
- Note: release with `bun run bump` (check + bumpp over every manifest + bun.lock, commit, tag); 0.9.0 was bumped by
  hand over the same 10 files and passed the lockfile/manifest checks.

**Remaining:** owner question — move the website's video pipeline (films/tools/*.py) onto emaki-cli.

**Next command:** `npm view @senseihq/emaki-cli version` (registry tag lagged at release time).

**Open questions:** how far to restructure the website's content for `emaki` (see the website conversation).

**Known broken:** nothing known.
