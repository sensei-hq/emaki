// A scene's boxes at a time, from the tracks alone: what the renderer would write (opacity, translate, scale, the
// camera push) applied to the declared and implied boxes, in landscape and through the portrait crop. No DOM.
import { describe, expect, it } from 'vitest';
import { checkedTimes, frameAt } from '../src/geometry-frame.js';
import type { ComponentSpec, SceneSpec, TrackSpec } from '../src/scene-schema.js';

const card: ComponentSpec = { type: 'text', id: 'card', text: 'Card', box: [100, 100, 200, 100] };
const scene = (components: ComponentSpec[], tracks: TrackSpec[] = [], portrait?: SceneSpec['portrait']): SceneSpec => ({ components, tracks, portrait });

describe('checked times', () => {
  it('are each track\'s end and the settled end, plus the scene\'s end when known; never the camera drift', () => {
    const spec = scene([card], [
      { kind: 'tween', target: '.card', prop: 'opacity', from: 0, to: 1, t0: 0, t1: 1, easing: 'eo' },
      { kind: 'effect', effect: 'fade', target: '.card', t0: 2 },
      { kind: 'effect', effect: 'push', target: '.cam', t0: 0, dur: 10, from: 1, to: 1.05 },
    ]);
    expect(checkedTimes(spec)).toEqual([1, 2.5]);
    expect(checkedTimes(spec, 8)).toEqual([1, 2.5, 8]);
    expect(checkedTimes(scene([card]))).toEqual([0]);
  });
});

describe('a frame', () => {
  it('moves a box by its translate and leaves it at rest once the move ends', () => {
    const spec = scene([card], [{ kind: 'tween', target: '.card', prop: 'transform', template: 'translateX({v}px)', from: -400, to: 0, t0: 0, t1: 1, easing: 'linear' }]);
    expect(frameAt(spec, 0.5).get('card')).toEqual({ box: [-100, 100, 200, 100], opacity: 1 });
    expect(frameAt(spec, 1).get('card')).toEqual({ box: [100, 100, 200, 100], opacity: 1 });
  });

  it('scales an HTML box about its centre and composes translate and scale in order', () => {
    const at = (template: string) =>
      frameAt(scene([card], [{ kind: 'tween', target: '.card', prop: 'transform', template, from: 0, to: 1, t0: 0, t1: 1, easing: 'linear' }]), 1).get('card')!.box;
    expect(at('scale(0.5)')).toEqual([150, 125, 100, 50]);
    expect(at('translate(10px, 20px) scale(0.5)')).toEqual([160, 145, 100, 50]);
    expect(at('scale(0.5) translate(10px, 20px)')).toEqual([155, 135, 100, 50]);
    expect(at('translateY(-50%) scaleX(2) scaleY(1)')).toEqual([0, 50, 400, 100]);
    expect(at('translate(-10%) rotate(0deg)')).toEqual([80, 100, 200, 100]);
    expect(at('none')).toEqual([100, 100, 200, 100]);
  });

  it('multiplies opacity down the tree and keeps the last write', () => {
    const spec = scene(
      [{ type: 'box', id: 'col', box: [0, 0, 600, 600], children: [{ type: 'text', id: 'in', text: 'x', box: [10, 10, 50, 50] }] }],
      [
        { kind: 'tween', target: '.col', prop: 'opacity', from: 0.5, to: 0.5, t0: 0, t1: 1, easing: 'linear' },
        { kind: 'tween', target: '.in', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
        { kind: 'tween', target: '.in', prop: 'opacity', from: 0.4, to: 0.4, t0: 0, t1: 1, easing: 'linear' },
      ],
    );
    expect(frameAt(spec, 1).get('in')).toEqual({ box: [10, 10, 50, 50], opacity: 0.2 });
  });

  it('scales camera components about the stage centre with the push, and leaves the ground alone', () => {
    const spec = scene(
      [{ type: 'text', id: 'c', text: '', box: [960, 540, 100, 100] }, { type: 'text', id: 'g', text: '', box: [960, 540, 100, 100], at: 'ground' }],
      [{ kind: 'effect', effect: 'push', target: '.cam', t0: 0, dur: 1, from: 2, to: 2 }],
    );
    const f = frameAt(spec, 1);
    expect(f.get('c')!.box).toEqual([960, 540, 200, 200]);
    expect(f.get('g')!.box).toEqual([960, 540, 100, 100]);
  });

  it('places nodes, wires and bars, scaling a node about its own centre and reading a wire\'s draw', () => {
    const spec = scene(
      [
        { type: 'node', id: 'n', kind: 'ring', x: 500, y: 500, size: 100 },
        { type: 'wire', id: 'w', a: [0, 0], c: [50, 50], b: [100, 0] },
        { type: 'bars', id: 'b', x: 0, y: 900, rows: [[0, 100, 'ink'], [0, 80, 'ink']] },
      ],
      [
        { kind: 'effect', effect: 'pop', target: '.n', t0: 0 },
        { kind: 'effect', effect: 'draw', target: '.w', t0: 0, t1: 2 },
        { kind: 'tween', target: '.b', prop: 'opacity', count: 2, stagger: 1, from: 0, to: 1, t0: 0, t1: 0.5, easing: 'linear' },
      ],
    );
    const f = frameAt(spec, 1);
    expect(f.get('n')).toEqual({ box: [450, 450, 100, 100], opacity: 1 });
    expect(f.get('w')).toEqual({ box: [0, 0, 100, 50], opacity: 1, dash: 0.5 });
    // Bars show while any row shows.
    expect(f.get('b')!.opacity).toBe(1);
    expect(frameAt(spec, 0).get('b')!.opacity).toBe(0);
  });

  it('marks a box unchecked where its transform is not a translate or scale it can follow', () => {
    const unchecked = (c: ComponentSpec, target: string, template: string) =>
      frameAt(scene([c], [{ kind: 'tween', target, prop: 'transform', template, from: 0, to: 1, t0: 0, t1: 1, easing: 'linear' }]), 1).get(c.id)!.unchecked;
    expect(unchecked(card, '.card', 'rotate({v}0deg)')).toBe("transform 'rotate(10deg)'");
    expect(unchecked(card, '.card', 'skewX({v}0deg)')).toBe("transform 'skewX(10deg)'");
    expect(unchecked(card, '.card', 'translate(1em)')).toBe("transform 'translate(1em)'");
    // An SVG element's scale origin depends on the film's CSS (transform-box), so only its translate is followed.
    expect(unchecked({ type: 'wire', id: 'w', a: [0, 0], c: [1, 1], b: [2, 2] }, '.w', 'scale(2)')).toBe("transform 'scale(2)' on an SVG element");
    expect(unchecked({ type: 'node', id: 'n', kind: 'ring', x: 9, y: 9 }, '.n-pos', 'translate(1px)')).toBe("transform 'translate(1px)' replaces the node's position");
    // A box without its own size: percentages and scale have nothing to measure against.
    const col: ComponentSpec = { type: 'box', id: 'col', children: [{ type: 'text', id: 'in', text: '', box: [0, 0, 10, 10] }] };
    expect(frameAt(scene([col], [{ kind: 'tween', target: '.col', prop: 'transform', template: 'scale(2)', from: 0, to: 1, t0: 0, t1: 1, easing: 'linear' }]), 1).get('in')!.unchecked)
      .toBe("transform 'scale(2)' on a box without a declared size");
  });

  it('marks boxes whose class other markup shares unchecked, and notes selectors it cannot follow', () => {
    const spec = scene(
      [{ type: 'text', id: 'a', cls: 'tile', text: '', box: [0, 0, 10, 10] }, { type: 'raw', id: 'r', html: '<i class="tile"></i>' }, card],
      [
        { kind: 'tween', target: '.tile', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
        { kind: 'tween', target: '.stage > .card', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
        // Parts of components (a heading's words) are not boxes: no note.
        { kind: 'tween', target: '.head .line-word', prop: 'opacity', from: 0, to: 0, t0: 0, t1: 1, easing: 'linear' },
      ],
    );
    const f = frameAt(spec, 1);
    expect(f.get('a')!.unchecked).toBe("'.tile' also matches markup the scene does not declare");
    expect(f.get('card')!.unchecked).toBe("track target '.stage > .card' is not a plain class");
  });
});

describe('a portrait frame', () => {
  const portrait = { hoist: ['.title'], frame: [100, 600] as [number, number], crop: [100, 50, 800, 400] as [number, number, number, number] };

  it('maps cropped boxes into the frame and places hoisted ones by their portrait box', () => {
    const spec = scene([
      card,
      { type: 'text', id: 'title', text: 'T', box: [0, 0, 300, 80], portraitBox: [40, 1500, 1000, 120] },
      { type: 'text', id: 'sub', cls: 'title', text: 'S', box: [0, 0, 300, 80] },
    ], [{ kind: 'effect', effect: 'push', target: '.cam', t0: 0, dur: 1, from: 2, to: 2 }], portrait);
    const f = frameAt(spec, 1, { orientation: 'portrait' });
    // card: pushed ×2 about (960, 540) → [-760, -340, 400, 200], then the crop mapping (s 1.23, x −75, y −7.5).
    const [x, y, w, h] = f.get('card')!.box;
    expect([x, y, w, h].map((n) => Math.round(n * 100) / 100)).toEqual([-1009.8, -425.7, 492, 246]);
    expect(f.get('card')!.region).toBe('frame');
    // Hoisted out of the camera: no push, the portrait stage's coordinates.
    expect(f.get('title')).toEqual({ box: [40, 1500, 1000, 120], opacity: 1, region: 'stage' });
    expect(f.get('sub')!.unchecked).toBe('hoisted without a portraitBox');
  });
});
