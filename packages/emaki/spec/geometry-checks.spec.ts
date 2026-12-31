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
