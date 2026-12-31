// The pure geometry checks over a scene (scene-geometry): each rule reports what it finds with the orientation, time,
// ids and numbers, from the data alone.
import { describe, expect, it } from 'vitest';
import { checkSceneGeometry, type GeometryProblem } from '../src/geometry-checks.js';
import type { ComponentSpec, SceneSpec, TrackSpec } from '../src/scene-schema.js';

const scene = (components: ComponentSpec[], tracks: TrackSpec[] = [], portrait?: SceneSpec['portrait']): SceneSpec => ({ components, tracks, portrait });
const rule = (ps: GeometryProblem[], name: string) => ps.filter((p) => p.rule === name);
const text = (id: string, box: [number, number, number, number], more: object = {}): ComponentSpec => ({ type: 'text', id, text: id, box, ...more });

describe('safe margin', () => {
  // The crop starts 100 px in and the 48 px gutter puts it at 48 px from the frame edge, at scale 1.
  const portrait = { hoist: ['.title'], frame: [0, 1920] as [number, number], crop: [100, 0, 984, 1080] as [number, number, number, number] };

  it('reports a box clipped in portrait only, with the edge and the distance', () => {
    const ps = checkSceneGeometry(scene([text('tag', [58, 500, 200, 100])], [], portrait));
    expect(rule(ps, 'margin')).toEqual([
      { rule: 'margin', level: 'problem', orientation: 'portrait', t: 0, ids: ['tag'], detail: 'left edge 6 px from the frame (needs 16)' },
    ]);
  });

  it('checks every edge in landscape, against a configurable margin', () => {
    const ps = checkSceneGeometry(scene([text('a', [10, 1060, 1900, 15])]), { margin: 24 });
    expect(rule(ps, 'margin')).toEqual([
      { rule: 'margin', level: 'problem', orientation: 'landscape', t: 0, ids: ['a'], detail: 'left edge 10 px, right edge 10 px, bottom edge 5 px from the frame (needs 24)' },
    ]);
  });

  it('checks only the resting position of a box that slides in, and nothing hidden or cropped out', () => {
    const ps = checkSceneGeometry(scene(
      [text('card', [400, 400, 200, 100]), text('ghost', [0, 0, 50, 50]), text('away', [1500, 900, 100, 100])],
      [
        { kind: 'tween', target: '.card', prop: 'transform', template: 'translateX({v}px)', from: -1000, to: 0, t0: 0, t1: 1, easing: 'eo' },
        { kind: 'tween', target: '.ghost', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
      ],
      // 'away' is outside the crop: portrait never shows it.
      { hoist: [], frame: [0, 1920], crop: [100, 0, 984, 800] },
    ), { dur: 4 });
    expect(rule(ps, 'margin')).toEqual([]);
  });

  it('checks a hoisted box by its portrait box on the portrait stage, and notes one without', () => {
    const ps = checkSceneGeometry(scene([
      text('title', [100, 100, 600, 80], { portraitBox: [8, 1700, 1000, 100] }),
      text('sub', [100, 300, 600, 80], { cls: 'title' }),
    ], [], portrait));
    expect(ps.filter((p) => p.orientation === 'portrait')).toEqual([
      { rule: 'margin', level: 'problem', orientation: 'portrait', t: 0, ids: ['title'], detail: 'left edge 8 px from the stage (needs 16)' },
      { rule: 'unchecked', level: 'note', orientation: 'portrait', t: 0, ids: ['sub'], detail: 'hoisted without a portraitBox' },
    ]);
  });
});

describe('near-miss wire ends', () => {
  const card = text('card', [600, 400, 300, 200]);
  const wire = (a: [number, number] | string, id = 'w'): ComponentSpec => ({ type: 'wire', id, a, c: [400, 500], b: [100, 500] });

  it('reports a numeric end that stops short of a box, with the distance and the edge', () => {
    expect(rule(checkSceneGeometry(scene([card, wire([588, 500])])), 'near-miss')).toEqual([
      { rule: 'near-miss', level: 'problem', orientation: 'landscape', t: 0, ids: ['w', 'card'], detail: "end a stops 12 px short of card's left edge" },
    ]);
    expect(rule(checkSceneGeometry(scene([card, wire([750, 615])])), 'near-miss')[0].detail).toBe("end a stops 15 px short of card's bottom edge");
  });

  it('accepts an end on the edge (2 px plus half the stroke), inside the box, far from any, or given by reference', () => {
    for (const a of [[597, 500], [605, 500], [700, 450], [560, 500], 'card@left'] as const)
      expect(rule(checkSceneGeometry(scene([card, wire(a as [number, number] | string)])), 'near-miss')).toEqual([]);
  });

  it('measures against the nearest box only, and never against another wire', () => {
    const ps = checkSceneGeometry(scene([card, text('far', [560, 380, 20, 20]), wire([588, 500]), wire([590, 300], 'v')]));
    expect(rule(ps, 'near-miss').map((p) => p.ids)).toEqual([['w', 'card']]);
  });
});

describe('overlap', () => {
  const label = text('label', [100, 100, 200, 50]);

  it('reports two visible boxes that overlap, with the overlap\'s size and area', () => {
    expect(rule(checkSceneGeometry(scene([label, text('tile', [250, 120, 100, 100])])), 'overlap')).toEqual([
      { rule: 'overlap', level: 'problem', orientation: 'landscape', t: 0, ids: ['label', 'tile'], detail: 'overlap 50 × 30 px (1500 px²)' },
    ]);
  });

  it('allows containment, a shared layer, touching edges, a hidden box and wires', () => {
    const ok = [
      [label, text('in', [110, 110, 20, 20])],
      [text('a', [0, 0, 100, 100], { layer: 'ui' }), text('b', [50, 50, 100, 100], { layer: 'ui' })],
      [label, text('next', [300, 100, 100, 50])],
      [label, { type: 'wire', id: 'w', a: [0, 0], c: [200, 200], b: [400, 0] }],
    ] as ComponentSpec[][];
    for (const cs of ok) expect(rule(checkSceneGeometry(scene(cs)), 'overlap')).toEqual([]);
    const hidden = scene([label, text('tile', [250, 120, 100, 100])], [{ kind: 'tween', target: '.tile', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' }]);
    expect(rule(checkSceneGeometry(hidden), 'overlap')).toEqual([]);
  });

  it('reports a pair once, at the first time it overlaps', () => {
    const ps = checkSceneGeometry(scene([label, text('tile', [250, 120, 100, 100])], [{ kind: 'effect', effect: 'fade', target: '.tile', t0: 1 }]), { dur: 5 });
    expect(rule(ps, 'overlap').map((p) => p.t)).toEqual([1.5]);
  });
});
