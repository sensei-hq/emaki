# Spec Delta

## Purpose

Makes a scene's layout checkable from its data alone: boxes and anchors are declared in the scene, and checks report
misaligned, clipped, overlapping or out-of-order shapes without a browser, plus one render check that the browser
draws what the data declares.

## ADDED Requirements

### Requirement: Declared boxes lay out their component

An HTML component (text, box, raw, head, checks) with `box: [x, y, w, h]` SHALL render at that position and size in
stage coordinates (border-box), whatever its content.

#### Scenario: A declared box fixes the size

- **GIVEN** a text component `{ "id": "share-btn", "text": "Share", "box": [1270, 690, 134, 58] }`
- **WHEN** the scene is mounted
- **THEN** the element's rendered box is left 1270, top 690, width 134, height 58

#### Scenario: Components without a box are unchanged

- **WHEN** a scene with no `box` on any component is mounted
- **THEN** it renders exactly as before this change

### Requirement: Implicit boxes of SVG components

The checks SHALL derive a box from the numbers SVG components already carry: a node or logo is the square of its size
centred on (x, y); bars span their rows; a wire is its three points.

#### Scenario: A node's box

- **WHEN** a node `{ "x": 1700, "y": 400, "size": 96 }` is checked
- **THEN** its box is [1652, 352, 96, 96]

### Requirement: Wire ends may reference a side of a component

A wire end SHALL accept `"<id>@<side>"` (side: left, right, top, bottom, center), resolving to that side's midpoint of
the referenced component's box before the scene is mounted or checked.

#### Scenario: A wire follows its button

- **GIVEN** `share-btn` declares `box: [1270, 690, 134, 58]` and a wire has `"a": "share-btn@right"`
- **WHEN** the scene is resolved
- **THEN** the wire starts at (1404, 719)

#### Scenario: An unknown reference is an error

- **WHEN** a wire end references an id that has no box, or a side that does not exist
- **THEN** the check reports the wire, the reference and why it does not resolve

### Requirement: Components may be placed relative to another

An HTML component with `anchor: { to, side, gap }` and a declared size SHALL be placed beside the referenced box on
that side, `gap` px away, centred along it.

#### Scenario: A tag under its rule

- **GIVEN** rule `r2` has box [400, 300, 600, 60] and tag `flag` has `box: [0, 0, 120, 36]`, `anchor: { to: "r2", side: "bottom", gap: 8 }`
- **WHEN** the scene is resolved
- **THEN** `flag` sits at [640, 368, 120, 36]

### Requirement: Near-miss wire ends are reported

A numeric wire end within 24 px of a declared box but not on its edge (beyond 2 px plus half the stroke) SHALL be
reported as a near miss, naming the box and the distance.

#### Scenario: A wire stops short of its target

- **WHEN** a wire ends 12 px left of a declared card's left edge
- **THEN** the check reports a near miss of 12 px against that card

### Requirement: Safe frame margin

Every box visible at a checked time SHALL keep at least the margin (default 16 px, configurable) from the frame edge,
in landscape and, when the scene has a portrait recomposition, in the portrait frame after its crop and scale.

#### Scenario: A tag clipped in portrait only

- **WHEN** a box is inside the landscape frame but falls 6 px from the edge after the portrait crop
- **THEN** the check reports it for portrait, with the edge and the distance, and not for landscape

### Requirement: Checked times

The checks SHALL evaluate each scene at its settled end and at each track's end time, using the scene's own track
evaluation, so transforms and visibility match what plays.

#### Scenario: A box that slides in

- **WHEN** a card slides in from off-frame and comes to rest inside the frame
- **THEN** only its resting position is checked against the margin, not its entrance

### Requirement: No unintended overlap

Two boxes visible at the same checked time SHALL NOT overlap, unless one contains the other or both declare the same
`layer`.

#### Scenario: A label over a wire tile

- **WHEN** a label's box overlaps a tile's box and neither contains the other nor shares a layer
- **THEN** the check reports both ids and the overlap area

### Requirement: Series have one size and even gaps

Boxes that declare the same `series` SHALL have equal width and height and equal gaps between neighbours (within 1 px).

#### Scenario: Uneven pack cards

- **WHEN** four cards in series `packs` have gaps 24, 24, 31
- **THEN** the check reports the series and the uneven gap

### Requirement: Nothing appears before what it points at

A wire, or a component anchored to another, SHALL become visible no earlier than every component it references.

#### Scenario: A wire drawn before its target

- **WHEN** a wire starts drawing at t=1.2 and its target card fades in at t=1.6
- **THEN** the check reports the wire, its target and both times

### Requirement: Text fits its declared box

When font files are configured, the check SHALL measure each declared box's text at its declared font (family,
weight, size, line height; inner size after its declared padding) and report text wider than the box's inner width
(single-line) or taller than its inner height (wrapped).

#### Scenario: A button too narrow for its word

- **WHEN** "Share" at 26 px Inter 600 measures wider than the button's inner width
- **THEN** the check reports the box, the text width and the inner width

#### Scenario: No fonts configured

- **WHEN** the check runs without font files
- **THEN** it skips text fit with one note and reports no failures for it

### Requirement: Render parity

The render check SHALL load each scene in a browser after the film's fonts have loaded, and report any declared box
whose rendered box differs from its declaration by more than 1 px.

#### Scenario: CSS overrides a declared box

- **WHEN** a film's look.css adds padding that makes a declared box render 8 px wider
- **THEN** the render check reports the id, the declared box and the rendered one

### Requirement: Validate reports geometry

`emaki validate` SHALL run the geometry checks on every JSON scene, in landscape and portrait, and fail on any problem;
`--render` SHALL add the render check. JavaScript scenes SHALL be listed as not geometry-checked, as a note.

#### Scenario: A clean film

- **WHEN** every JSON scene of a film passes
- **THEN** validate reports no geometry problems for it, and notes any JavaScript scenes it did not check

#### Scenario: A problem fails validation

- **WHEN** any geometry check reports a problem
- **THEN** validate exits non-zero and prints the film, scene, orientation, ids and numbers for each
