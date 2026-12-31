// A scene's geometry as data (scene-geometry): the boxes components declare or imply, references between them
// ("id@side" wire ends, anchors) resolved to numbers, and the one portrait mapping. Pure: no DOM.
import type { Box, ComponentSpec, SceneSpec, Side } from './scene-schema.js';

export const SIDES: readonly Side[] = ['left', 'right', 'top', 'bottom', 'center'];

const isBox = (b: unknown): b is Box => Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && Number.isFinite(n));

function boxIssues(name: string, b: unknown): string[] {
  if (b === undefined) return [];
  if (!isBox(b)) return [`${name} must be [x, y, w, h] in numbers`];
  return b[2] < 0 || b[3] < 0 ? [`${name} has a negative size`] : [];
}

/** A component's malformed geometry (box, portraitBox, anchor), as authoring errors without the component prefix. */
export function declaredIssues(c: ComponentSpec): string[] {
  const d = c as { box?: unknown; portraitBox?: unknown; anchor?: { side?: unknown } };
  const out = [...boxIssues('box', d.box), ...boxIssues('portraitBox', d.portraitBox)];
  if (d.anchor) {
    if (d.box === undefined) out.push('an anchor needs a box (its size)');
    if (!SIDES.includes(d.anchor.side as Side)) out.push(`anchor side '${String(d.anchor.side)}' is not one of ${SIDES.join(', ')}`);
  }
  return out;
}

const square = (x: number, y: number, z: number): Box => [x - z / 2, y - z / 2, z, z];
const around = (pts: [number, number][]): Box => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
};
const isPoint = (p: unknown): p is [number, number] => Array.isArray(p);

/** The box a component declares (HTML) or implies (node, logo, bars, wire with numeric ends); none for the rest. */
export function boxOf(c: ComponentSpec): Box | undefined {
  switch (c.type) {
    case 'node': return c.x !== undefined && c.y !== undefined ? square(c.x, c.y, c.size || 156) : undefined;
    case 'logo': return square(c.x, c.y, c.size);
    case 'bars': {
      const gap = c.gap || 34, h = c.h || 12;
      const x0 = Math.min(...c.rows.map((r) => r[0])), x1 = Math.max(...c.rows.map((r) => r[0] + r[1]));
      return [c.x + x0, c.y, x1 - x0, (c.rows.length - 1) * gap + h];
    }
    case 'wire': return isPoint(c.a) && isPoint(c.b) ? around([c.a, c.c, c.b]) : undefined;
    case 'board': case 'group': case 'svg': return undefined;
    default: return c.box;
  }
}

/** Every boxed component of a scene by id, in stage coordinates. A declared box counts from its nearest ancestor
 *  that declares one (that ancestor is absolutely positioned, so it is the containing block); group children are left
 *  out (a group may move them anywhere). */
export function sceneBoxes(cs: ComponentSpec[], origin: [number, number] = [0, 0], out = new Map<string, Box>()): Map<string, Box> {
  for (const c of cs) {
    const own = boxOf(c);
    const box: Box | undefined = own && [origin[0] + own[0], origin[1] + own[1], own[2], own[3]];
    if (box) out.set(c.id, box);
    if (c.type === 'box') sceneBoxes(c.children as ComponentSpec[], box ? [box[0], box[1]] : origin, out);
  }
  return out;
}

/** The spec with every reference ("id@side" wire ends, anchors) replaced by numbers, and what could not resolve. */
export function resolveScene<T extends SceneSpec>(_spec: T): { spec: T; errors: string[] } {
  throw new Error('not implemented');
}
