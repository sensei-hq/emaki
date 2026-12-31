// The pure geometry checks over a scene (scene-geometry): each rule reports what it finds with the orientation, time,
// ids and numbers, from the data alone.
import { describe, expect, it } from 'vitest';
import { checkSceneGeometry, type GeometryProblem } from '../src/geometry-checks.js';
import type { ComponentSpec, SceneSpec, TextSpec, TrackSpec } from '../src/scene-schema.js';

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

  it('looks through a container to the box inside it the end is aimed at (a button on a card)', () => {
    // The website's share scene: the Share button sits on the preview card; the wire starts 12 px past its right edge,
    // which is still inside the card.
    const ps = checkSceneGeometry(scene([
      text('share-prev', [900, 170, 600, 600]),
      text('share-btn', [1270, 690, 122, 58]),
      { type: 'wire', id: 'share-fly', a: [1404, 720], c: [1500, 600], b: [1580, 450] },
    ]));
    expect(rule(ps, 'near-miss')).toEqual([
      { rule: 'near-miss', level: 'problem', orientation: 'landscape', t: 0, ids: ['share-fly', 'share-btn'], detail: "end a stops 12 px short of share-btn's right edge" },
    ]);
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

describe('series', () => {
  const card = (id: string, x: number, y = 100, w = 200) => text(id, [x, y, w, 100], { series: 'packs' });

  it('reports uneven gaps, naming the series and where', () => {
    expect(rule(checkSceneGeometry(scene([card('c1', 0), card('c2', 224), card('c3', 448), card('c4', 679)])), 'series')).toEqual([
      { rule: 'series', level: 'problem', orientation: 'landscape', t: 0, ids: ['c1', 'c2', 'c3', 'c4'], detail: 'series packs: gaps 24, 24, 31 px (uneven: c3 → c4)' },
    ]);
  });

  it('reports sizes that differ, and orders a column by y whatever the scene order', () => {
    const ps = checkSceneGeometry(scene([card('b', 100, 300), card('a', 100, 100, 210), card('c', 100, 500)]));
    expect(rule(ps, 'series').map((p) => p.detail)).toEqual(['series packs: sizes differ: a 210 × 100, b 200 × 100, c 200 × 100']);
    expect(rule(ps, 'series')[0].ids).toEqual(['a', 'b', 'c']);
  });

  it('accepts one size and even gaps within 1 px, and a series of one', () => {
    expect(rule(checkSceneGeometry(scene([card('c1', 0), card('c2', 224), card('c3', 448.6), text('solo', [0, 600, 10, 10], { series: 'one' })])), 'series')).toEqual([]);
  });
});

describe('order of appearance', () => {
  const card = text('card', [600, 400, 300, 200]);
  const wire: ComponentSpec = { type: 'wire', id: 'w', a: [100, 500], c: [400, 500], b: 'card@left' };

  it('reports a wire drawn before the box it points at, with both times', () => {
    const ps = checkSceneGeometry(scene([card, wire], [
      { kind: 'effect', effect: 'draw', target: '.w', t0: 1.2, t1: 2 },
      { kind: 'effect', effect: 'fade', target: '.card', t0: 1.6 },
    ]));
    expect(rule(ps, 'order')).toEqual([
      { rule: 'order', level: 'problem', orientation: 'landscape', t: 1.2, ids: ['w', 'card'], detail: 'w shows at 1.2 s, before card (1.6 s)' },
    ]);
  });

  it('reports an anchored component shown before its target, or a target that never shows', () => {
    const tag = text('tag', [0, 0, 50, 20], { anchor: { to: 'card', side: 'top', gap: 4 } });
    const ps = checkSceneGeometry(scene([card, tag, text('ghost', [0, 900, 10, 10]), { type: 'wire', id: 'v', a: 'ghost@top', c: [0, 0], b: [5, 5] }], [
      { kind: 'tween', target: '.tag', prop: 'opacity', count: 1, stagger: 0, from: 0, to: 1, t0: 0.5, t1: 1, easing: 'linear' },
      { kind: 'effect', effect: 'pop', target: '.card', t0: 1 },
      { kind: 'tween', target: '.ghost', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
    ]));
    expect(rule(ps, 'order').map((p) => p.detail)).toEqual(['tag shows at 0.5 s, before card (1 s)', 'v shows at 0 s, before ghost (never shown)']);
  });

  it('accepts what shows with or after its target', () => {
    const ps = checkSceneGeometry(scene([card, wire], [
      { kind: 'effect', effect: 'fade', target: '.card', t0: 1 },
      { kind: 'effect', effect: 'draw', target: '.w', t0: 1, t1: 2 },
      { kind: 'effect', effect: 'swap', target: '.card', indices: [0], at: 3, style: { opacity: '1' } },
      { kind: 'effect', effect: 'growBars', target: '.chart', count: 1, t0s: [0.2], dur: 1, easing: 'eo', base: 10, hs: [5], bs: [0] },
    ]));
    expect(rule(ps, 'order')).toEqual([]);
  });
});

describe('order inside boxes and groups', () => {
  it('follows anchored components nested in a box, and leaves wires in groups alone', () => {
    const ps = checkSceneGeometry(scene([
      text('card', [600, 400, 300, 200]),
      { type: 'box', id: 'col', box: [0, 0, 400, 400], children: [text('tag', [0, 0, 50, 20], { anchor: { to: 'card', side: 'left', gap: 8 } }) as TextSpec] },
      { type: 'group', id: 'g', children: [{ type: 'wire', id: 'gw', a: 'card@left', c: [0, 0], b: [1, 1] }] },
    ], [{ kind: 'effect', effect: 'fade', target: '.card', t0: 1 }]));
    expect(rule(ps, 'order').map((p) => p.ids)).toEqual([['tag', 'card']]);
  });
});

describe('checkSceneGeometry', () => {
  it('is exported with the pieces it is built from', async () => {
    const api = await import('../src/index.js');
    for (const name of ['checkSceneGeometry', 'resolveScene', 'portraitTransform', 'toPortrait', 'boxOf', 'sceneBoxes', 'frameAt', 'checkedTimes'])
      expect(typeof (api as Record<string, unknown>)[name]).toBe('function');
  });

  it('reports a scene that does not validate instead of checking it, references by component', () => {
    expect(checkSceneGeometry(scene([{ type: 'wire', id: 'w', a: 'ghost@left', c: [0, 0], b: [1, 1] }, { type: 'teleport', id: 'x' } as never]))).toEqual([
      { rule: 'scene', level: 'problem', orientation: 'landscape', t: 0, ids: ['x'], detail: "component x: unknown type 'teleport'" },
      { rule: 'reference', level: 'problem', orientation: 'landscape', t: 0, ids: ['w'], detail: "component w: end a 'ghost@left': no component 'ghost'" },
    ]);
    expect(checkSceneGeometry({ components: [], tracks: [] })).toEqual([
      { rule: 'scene', level: 'problem', orientation: 'landscape', t: 0, ids: [], detail: 'no components' },
    ]);
  });

  it('a wire with no box in the scene to aim at has no near miss', () => {
    expect(checkSceneGeometry(scene([{ type: 'wire', id: 'w', a: [0, 500], c: [1, 1], b: [9, 9] }]))).toEqual([]);
  });
});

describe('text fit', () => {
  // A stand-in measure: every character is half the font size wide (the CLI's comes from the font files).
  const measure = (s: string, f: { family: string; weight: number; size: number }) => (f.family === 'Inter' ? s.length * f.size * 0.5 : undefined);
  const btn = (box: [number, number, number, number], more: object = {}) =>
    text('share-btn', box, { text: 'Share', font: { family: 'Inter', weight: 600, size: 26, wrap: false }, pad: [14, 30], ...more });

  it('reports a single line wider than its box\'s inner width', () => {
    expect(rule(checkSceneGeometry(scene([btn([1270, 690, 120, 58])]), { measure }), 'text-fit')).toEqual([
      { rule: 'text-fit', level: 'problem', orientation: 'landscape', t: 0, ids: ['share-btn'], detail: '"Share" is 65 px wide at 26 px Inter 600; the box holds 60 px' },
    ]);
    expect(rule(checkSceneGeometry(scene([btn([1270, 690, 134, 58])]), { measure }), 'text-fit')).toEqual([]);
  });

  it('wraps text greedily at the inner width and reports it taller than the box, or a word that cannot fit', () => {
    const para = (box: [number, number, number, number], words: string) =>
      text('p', box, { text: words, font: { family: 'Inter', size: 20, lineHeight: 1.5 }, pad: 10 });
    // 20 px characters at 10 px each: 'aaaa bbbb' is 90 px, 'cccc' 40 px; inner 100 × 40 holds one 30 px line.
    expect(rule(checkSceneGeometry(scene([para([0, 0, 120, 60], 'aaaa bbbb cccc')]), { measure }), 'text-fit')[0].detail)
      .toBe('"aaaa bbbb cccc" wraps to 2 lines (60 px) at 20 px Inter 400; the box holds 40 px');
    expect(rule(checkSceneGeometry(scene([para([0, 0, 120, 200], 'aaaa bbbbbbbbbbbb')]), { measure }), 'text-fit')[0].detail)
      .toBe('"bbbbbbbbbbbb" is 120 px wide at 20 px Inter 400; the box holds 100 px');
    expect(rule(checkSceneGeometry(scene([para([0, 0, 120, 200], 'aaaa bbbb cccc')]), { measure }), 'text-fit')).toEqual([]);
    // Line height 1.2 by default, no padding: two 24 px lines do not fit 40 px.
    const plain = text('q', [0, 0, 100, 40], { text: 'aaaa bbbb cccc', font: { family: 'Inter', size: 20 } });
    expect(rule(checkSceneGeometry(scene([plain]), { measure }), 'text-fit')[0].detail).toBe('"aaaa bbbb cccc" wraps to 2 lines (48 px) at 20 px Inter 400; the box holds 40 px');
  });

  it('measures the words of html text, and shortens a long quote', () => {
    const long = text('t', [0, 0, 100, 30], { text: '<b>A very long sentence</b> that runs on', html: true, font: { family: 'Inter', size: 10, wrap: false } });
    expect(rule(checkSceneGeometry(scene([long]), { measure }), 'text-fit')[0].detail)
      .toBe('"A very long sentence that run…" is 165 px wide at 10 px Inter 400; the box holds 100 px');
  });

  it('notes once that it was skipped without font files, and notes a font it has no file for', () => {
    const ps = checkSceneGeometry(scene([btn([0, 0, 120, 58]), btn([0, 100, 120, 58], { id: 'b2' })]));
    expect(rule(ps, 'text-fit')).toEqual([
      { rule: 'text-fit', level: 'note', orientation: 'landscape', t: 0, ids: [], detail: 'text fit skipped: no font files configured' },
    ]);
    const other = text('o', [0, 0, 100, 40], { font: { family: 'Fraunces', size: 30 } });
    expect(rule(checkSceneGeometry(scene([other]), { measure }), 'text-fit')).toEqual([
      { rule: 'text-fit', level: 'note', orientation: 'landscape', t: 0, ids: ['o'], detail: 'no font file for Fraunces 400' },
    ]);
    // Nothing declares a font: nothing to say.
    expect(rule(checkSceneGeometry(scene([text('plain', [0, 0, 10, 10])])), 'text-fit')).toEqual([]);
  });
});
