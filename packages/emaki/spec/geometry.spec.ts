// The scene's geometry from its data alone (scene-geometry): boxes declared or implied by each component, references
// resolved to numbers, the portrait mapping, and the pure checks over them. No DOM.
import { describe, expect, it } from 'vitest';
import { boxOf, portraitTransform, resolveScene, sceneBoxes, toPortrait } from '../src/geometry.js';
import { mountJsonScene } from '../src/renderer.js';
import type { ComponentSpec, SceneSpec, TextSpec, WireSpec } from '../src/scene-schema.js';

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

const scene = (components: ComponentSpec[]): SceneSpec => ({ components, tracks: [] });
const find = (s: SceneSpec, id: string) => [...s.components, ...s.components.flatMap((c) => ('children' in c ? c.children : []) as ComponentSpec[])]
  .find((c) => c.id === id)!;

describe('resolving references', () => {
  it('a wire end "id@side" becomes that side\'s midpoint of the referenced box', () => {
    const raw = scene([
      { type: 'text', id: 'share-btn', text: 'Share', box: [1270, 690, 134, 58] },
      { type: 'node', id: 'hub', kind: 'ring', x: 1700, y: 450, size: 100 },
      { type: 'wire', id: 'w', a: 'share-btn@right', c: [1500, 720], b: 'hub@left' },
      { type: 'wire', id: 'v', a: 'share-btn@top', c: [0, 0], b: 'share-btn@bottom' },
      { type: 'wire', id: 'u', a: 'hub@center', c: [0, 0], b: [5, 5] },
    ]);
    const { spec, errors } = resolveScene(raw);
    expect(errors).toEqual([]);
    expect(find(spec, 'w')).toMatchObject({ a: [1404, 719], b: [1650, 450] });
    expect(find(spec, 'v')).toMatchObject({ a: [1337, 690], b: [1337, 748] });
    expect(find(spec, 'u')).toMatchObject({ a: [1700, 450], b: [5, 5] });
    // The authored spec is left as it was.
    expect((raw.components[2] as WireSpec).a).toBe('share-btn@right');
  });

  it('an anchor places its box beside the target, gap px away, centred along it', () => {
    const { spec, errors } = resolveScene(scene([
      { type: 'text', id: 'r2', text: 'rule', box: [400, 300, 600, 60] },
      { type: 'text', id: 'flag', text: 'new', box: [0, 0, 120, 36], anchor: { to: 'r2', side: 'bottom', gap: 8 } },
      { type: 'text', id: 'above', text: '', box: [0, 0, 100, 20], anchor: { to: 'r2', side: 'top', gap: 4 } },
      { type: 'text', id: 'before', text: '', box: [0, 0, 50, 20], anchor: { to: 'r2', side: 'left' } },
      { type: 'text', id: 'after', text: '', box: [0, 0, 50, 20], anchor: { to: 'r2', side: 'right', gap: 10 } },
      { type: 'text', id: 'mid', text: '', box: [0, 0, 100, 20], anchor: { to: 'r2', side: 'center' } },
    ]));
    expect(errors).toEqual([]);
    const box = (id: string) => (find(spec, id) as TextSpec).box;
    expect(box('flag')).toEqual([640, 368, 120, 36]);
    expect(box('above')).toEqual([650, 276, 100, 20]);
    expect(box('before')).toEqual([350, 320, 50, 20]);
    expect(box('after')).toEqual([1010, 320, 50, 20]);
    expect(box('mid')).toEqual([650, 320, 100, 20]);
  });

  it('resolves in dependency order, whatever the order in the scene, and inside boxes and groups', () => {
    const { spec, errors } = resolveScene(scene([
      { type: 'wire', id: 'w', a: 'c@right', c: [0, 0], b: [0, 0] },
      { type: 'text', id: 'c', text: '', box: [0, 0, 40, 40], anchor: { to: 'b', side: 'right' } },
      { type: 'text', id: 'b', text: '', box: [0, 0, 40, 40], anchor: { to: 'a', side: 'right' } },
      { type: 'text', id: 'a', text: '', box: [100, 100, 40, 40] },
      // An anchored child of a box gets its box back in its parent's coordinates.
      { type: 'box', id: 'card', box: [1000, 500, 300, 200], children: [{ type: 'text', id: 'tag', text: '', box: [0, 0, 20, 20], anchor: { to: 'a', side: 'bottom' } }] },
      { type: 'group', id: 'g', children: [{ type: 'wire', id: 'gw', a: 'a@left', c: [0, 0], b: [1, 1] }] },
    ]));
    expect(errors).toEqual([]);
    expect((find(spec, 'b') as TextSpec).box).toEqual([140, 100, 40, 40]);
    expect((find(spec, 'c') as TextSpec).box).toEqual([180, 100, 40, 40]);
    expect(find(spec, 'w')).toMatchObject({ a: [220, 120] });
    expect((find(spec, 'tag') as TextSpec).box).toEqual([110 - 1000, 140 - 500, 20, 20]);
    expect(find(spec, 'gw')).toMatchObject({ a: [100, 120] });
  });
});

describe('references that do not resolve', () => {
  const errorsOf = (cs: ComponentSpec[]) => resolveScene(scene(cs)).errors;
  const card: ComponentSpec = { type: 'text', id: 'card', text: '', box: [0, 0, 100, 50] };

  it('name the wire, the end, the reference and why', () => {
    expect(errorsOf([card,
      { type: 'text', id: 'loose', text: '' },
      { type: 'wire', id: 'w1', a: 'nope@left', c: [0, 0], b: 'loose@right' },
      { type: 'wire', id: 'w2', a: 'card@middle', c: [0, 0], b: 'card' },
      { type: 'group', id: 'g', children: [{ type: 'node', id: 'gn', kind: 'ring', x: 0, y: 0 }] },
      { type: 'wire', id: 'w3', a: 'gn@top', c: [0, 0], b: '@left' },
    ])).toEqual([
      "component w1: end a 'nope@left': no component 'nope'",
      "component w1: end b 'loose@right': 'loose' has no box",
      "component w2: end a 'card@middle': unknown side 'middle'",
      'component w2: end b \'card\': expected "id@side"',
      // Inside a group a component has no stage box (the group may move it).
      "component w3: end a 'gn@top': 'gn' has no box",
      'component w3: end b \'@left\': expected "id@side"',
    ]);
  });

  it('name the anchored component, its target and why', () => {
    expect(errorsOf([card,
      { type: 'text', id: 'loose', text: '' },
      { type: 'text', id: 't1', text: '', box: [0, 0, 10, 10], anchor: { to: 'ghost', side: 'top' } },
      { type: 'text', id: 't2', text: '', box: [0, 0, 10, 10], anchor: { to: 'loose', side: 'top' } },
      // A malformed anchor (validateScene reports it) is left alone here.
      { type: 'text', id: 't3', text: '', box: [0, 0, 10, 10], anchor: { to: 'card', side: 'middle' as never } },
      { type: 'text', id: 't4', text: '', anchor: { to: 'card', side: 'top' } },
    ])).toEqual([
      "component t1: anchor to 'ghost': no component 'ghost'",
      "component t2: anchor to 'loose': 'loose' has no box",
    ]);
  });

  it('report an anchor cycle once, with its path, and nothing that depends on it', () => {
    expect(errorsOf([
      { type: 'text', id: 'a', text: '', box: [0, 0, 10, 10], anchor: { to: 'b', side: 'top' } },
      { type: 'text', id: 'b', text: '', box: [0, 0, 10, 10], anchor: { to: 'a', side: 'top' } },
      { type: 'text', id: 'c', text: '', box: [0, 0, 10, 10], anchor: { to: 'a', side: 'top' } },
      { type: 'wire', id: 'w', a: 'b@left', c: [0, 0], b: [1, 1] },
      { type: 'box', id: 'host', box: [0, 0, 10, 10], anchor: { to: 'b', side: 'top' }, children: [{ type: 'text', id: 'kid', text: '', box: [0, 0, 1, 1] }] },
      { type: 'wire', id: 'w2', a: 'kid@left', c: [0, 0], b: [1, 1] },
    ])).toEqual(['component a: anchor cycle a → b → a']);
  });
});

describe('containing blocks', () => {
  it('a child of a box without a box of its own counts from the stage', () => {
    const { spec } = resolveScene(scene([
      { type: 'text', id: 'a', text: '', box: [100, 100, 40, 40] },
      { type: 'box', id: 'col', children: [{ type: 'text', id: 'tag', text: '', box: [0, 0, 20, 20], anchor: { to: 'a', side: 'bottom' } }] },
    ]));
    expect((find(spec, 'tag') as TextSpec).box).toEqual([110, 140, 20, 20]);
  });
});

describe('the portrait mapping', () => {
  const portrait = { hoist: [], frame: [100, 600] as [number, number], crop: [100, 50, 800, 400] as [number, number, number, number] };

  it('scales the crop band into the frame inside a 48 px side gutter, centred', () => {
    // (1080 − 2·48) / 800 = 1.23 is narrower than 600 / 400 = 1.5.
    expect(portraitTransform(portrait, 1080)).toEqual({ s: 1.23, x: -75, y: -7.5, top: 100, width: 1080, height: 600 });
    // Without a gutter: the width fills the frame (the mapping JSON scenes had before).
    expect(portraitTransform(portrait, 1080, 0).s).toBe(1.35);
  });

  it('maps a stage box into frame coordinates', () => {
    expect(toPortrait([100, 50, 800, 400], portraitTransform(portrait, 1080))).toEqual([48, 54, 984, 492]);
  });

  it('is what the mount applies', () => {
    const host = document.createElement('div');
    mountJsonScene(host, { components: [{ type: 'text', id: 't', text: 'x' }], tracks: [], portrait }, { W: 1080, H: 1920 });
    expect(host.querySelector<HTMLElement>('.pt-inner')!.style.transform).toBe('translate(-75.0px,-7.5px) scale(1.2300)');
  });
});
