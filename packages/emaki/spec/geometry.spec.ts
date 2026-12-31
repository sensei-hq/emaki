// The scene's geometry from its data alone (scene-geometry): boxes declared or implied by each component, references
// resolved to numbers, the portrait mapping, and the pure checks over them. No DOM.
import { describe, expect, it } from 'vitest';
import { boxOf, sceneBoxes } from '../src/geometry.js';
import type { ComponentSpec } from '../src/scene-schema.js';

describe('boxes', () => {
  it('a node is the square of its size centred on (x, y)', () => {
    expect(boxOf({ type: 'node', id: 'n', kind: 'ring', x: 1700, y: 400, size: 96 })).toEqual([1652, 352, 96, 96]);
    expect(boxOf({ type: 'node', id: 'n', kind: 'ring', x: 200, y: 200 })).toEqual([122, 122, 156, 156]);
    // Without a position it is drawn wherever a group puts it: no box.
    expect(boxOf({ type: 'node', id: 'n', kind: 'ring' })).toBeUndefined();
  });

  it('a logo is the square of its size centred on (x, y)', () => {
    expect(boxOf({ type: 'logo', id: 'l', name: 'm', x: 100, y: 100, size: 64 })).toEqual([68, 68, 64, 64]);
  });

  it('bars span their rows: indents, widths, gaps and bar height', () => {
    expect(boxOf({ type: 'bars', id: 'b', x: 10, y: 20, rows: [[20, 100, 'ink'], [0, 60, 'ok'], [40, 100, 'hot']] })).toEqual([10, 20, 140, 80]);
    expect(boxOf({ type: 'bars', id: 'b', x: 0, y: 0, rows: [[0, 50, 'ink'], [0, 50, 'ink']], gap: 20, h: 8 })).toEqual([0, 0, 50, 28]);
  });

  it('a wire is the box around its three points, once its ends are numbers', () => {
    expect(boxOf({ type: 'wire', id: 'w', a: [100, 300], c: [400, 100], b: [250, 500] })).toEqual([100, 100, 300, 400]);
    expect(boxOf({ type: 'wire', id: 'w', a: 'card@left', c: [0, 0], b: [10, 10] })).toBeUndefined();
  });

  it('an HTML component has the box it declares, and none otherwise', () => {
    expect(boxOf({ type: 'text', id: 't', text: 'Share', box: [1270, 690, 134, 58] })).toEqual([1270, 690, 134, 58]);
    expect(boxOf({ type: 'box', id: 'b', children: [], box: [0, 0, 10, 10] })).toEqual([0, 0, 10, 10]);
    expect(boxOf({ type: 'raw', id: 'r', html: '' })).toBeUndefined();
  });

  it('boards, groups and bespoke SVG have no box', () => {
    for (const c of [{ type: 'board', id: 'bd' }, { type: 'group', id: 'g', children: [] }, { type: 'svg', id: 's', body: '' }] as ComponentSpec[])
      expect(boxOf(c)).toBeUndefined();
  });

  it('a scene\'s boxes by id, nested declared boxes offset by their parent box', () => {
    const boxes = sceneBoxes([
      { type: 'node', id: 'n', kind: 'ring', x: 100, y: 100, size: 100 },
      { type: 'box', id: 'card', box: [400, 300, 600, 200], children: [
        { type: 'text', id: 'title', text: 'T', box: [20, 10, 200, 40] },
        { type: 'box', id: 'inner', children: [{ type: 'text', id: 'deep', text: 'D', box: [5, 5, 10, 10] }] },
      ] },
      { type: 'group', id: 'g', children: [{ type: 'node', id: 'gn', kind: 'ring', x: 0, y: 0 }] },
      { type: 'text', id: 'loose', text: 'no box' },
    ]);
    expect(Object.fromEntries(boxes)).toEqual({
      n: [50, 50, 100, 100],
      card: [400, 300, 600, 200],
      title: [420, 310, 200, 40],
      // A box without its own box is not a positioned parent: its children's boxes count from the nearest one that is.
      deep: [405, 305, 10, 10],
    });
  });
});
