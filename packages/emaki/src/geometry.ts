// A scene's geometry as data (scene-geometry): the boxes components declare or imply, references between them
// ("id@side" wire ends, anchors) resolved to numbers, and the one portrait mapping. Pure: no DOM.
import type { Box, ComponentSpec, PortraitSpec, SceneSpec, Side } from './scene-schema.js';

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

/** A side's point on a box: an edge's midpoint, or the centre. */
export function sidePoint([x, y, w, h]: Box, side: Side): [number, number] {
  return {
    left: [x, y + h / 2], right: [x + w, y + h / 2], top: [x + w / 2, y], bottom: [x + w / 2, y + h], center: [x + w / 2, y + h / 2],
  }[side] as [number, number];
}

/** Where a box of size (w, h) sits beside `to` on `side`, `gap` px away, centred along that side. */
function besides([x, y, w, h]: Box, side: Side, gap: number, bw: number, bh: number): Box {
  const cx = x + w / 2 - bw / 2, cy = y + h / 2 - bh / 2;
  const at: Record<Side, [number, number]> = {
    left: [x - gap - bw, cy], right: [x + w + gap, cy], top: [cx, y - gap - bh], bottom: [cx, y + h + gap], center: [cx, cy],
  };
  return [...at[side], bw, bh];
}

interface Entry { c: ComponentSpec; parent?: ComponentSpec; inGroup: boolean }

/** Every component of a scene, nested ones included, in document order. */
export const flatComponents = (cs: ComponentSpec[]): ComponentSpec[] => entries(cs).map((e) => e.c);

/** Every component with the nearest ancestor that declares a box (its containing block), and whether a group holds it. */
function entries(cs: ComponentSpec[], parent?: ComponentSpec, inGroup = false, out: Entry[] = []): Entry[] {
  for (const c of cs) {
    out.push({ c, parent, inGroup });
    if (c.type === 'box') entries(c.children as ComponentSpec[], c.box ? c : parent, inGroup, out);
    if (c.type === 'group') entries(c.children, parent, true, out);
  }
  return out;
}

/** A reference "id@side" split, or why it cannot be. */
function parseEnd(ref: string): { id: string; side: Side } | string {
  const at = ref.lastIndexOf('@');
  if (at < 1) return 'expected "id@side"';
  const id = ref.slice(0, at), side = ref.slice(at + 1) as Side;
  return SIDES.includes(side) ? { id, side } : `unknown side '${side}'`;
}

/** The spec with every reference ("id@side" wire ends, anchors) replaced by numbers, and what could not resolve.
 *  Anchors resolve in dependency order (a cycle is an error); a wire end may name any component with a box. */
export function resolveScene<T extends SceneSpec>(raw: T): { spec: T; errors: string[] } {
  // Most scenes name nothing: they come back as they are (the evaluator validates on every frame).
  const refers = ({ c }: Entry) => ('anchor' in c && c.anchor) || (c.type === 'wire' && (typeof c.a === 'string' || typeof c.b === 'string'));
  if (!entries(raw.components).some(refers)) return { spec: raw, errors: [] };
  const spec = JSON.parse(JSON.stringify(raw)) as T;
  const all = entries(spec.components);
  const byId = new Map(all.map((e) => [e.c.id, e]));
  const errors: string[] = [];
  // Absolute boxes by id: a Box, undefined for a component without one, null once it failed (already reported).
  const done = new Map<string, Box | undefined | null>();

  const absolute = (id: string, trail: string[]): Box | undefined | null => {
    if (done.has(id)) return done.get(id);
    const { c, parent, inGroup } = byId.get(id)!;
    const origin = parent ? absolute(parent.id, trail) : [0, 0];
    let box: Box | undefined | null = null;
    if (origin === null) box = null;
    else if (inGroup) box = undefined;
    else if ('anchor' in c && c.anchor && c.box && SIDES.includes(c.anchor.side)) {
      if (trail.includes(id)) {
        errors.push(`component ${trail[0]}: anchor cycle ${[...trail.slice(trail.indexOf(id)), id].join(' → ')}`);
        return null;
      }
      const target = lookup(c.id, `anchor to '${c.anchor.to}'`, c.anchor.to, [...trail, id]);
      if (target) {
        box = besides(target, c.anchor.side, c.anchor.gap ?? 0, c.box[2], c.box[3]);
        c.box = [box[0] - origin![0], box[1] - origin![1], box[2], box[3]];
      }
    } else {
      const own = boxOf(c);
      box = own && [origin![0] + own[0], origin![1] + own[1], own[2], own[3]];
    }
    done.set(id, box);
    return box;
  };

  /** The referenced component's absolute box, reporting (as `who: what`) why there is none. */
  const lookup = (who: string, what: string, id: string, trail: string[]): Box | undefined => {
    if (!byId.has(id)) { errors.push(`component ${who}: ${what}: no component '${id}'`); return undefined; }
    const box = absolute(id, trail);
    if (box === undefined) errors.push(`component ${who}: ${what}: '${id}' has no box`);
    return box ?? undefined;
  };

  for (const { c } of all) if ('anchor' in c && c.anchor) absolute(c.id, []);
  for (const { c } of all) {
    if (c.type !== 'wire') continue;
    for (const end of ['a', 'b'] as const) {
      const ref = c[end];
      if (typeof ref !== 'string') continue;
      const parsed = parseEnd(ref);
      if (typeof parsed === 'string') { errors.push(`component ${c.id}: end ${end} '${ref}': ${parsed}`); continue; }
      const box = lookup(c.id, `end ${end} '${ref}'`, parsed.id, []);
      if (box) c[end] = sidePoint(box, parsed.side);
    }
  }
  return { spec, errors };
}

/** How the portrait frame shows the stage: stage point (px, py) lands at (x + px·s, y + py·s) inside the frame, which
 *  sits `top` px down the portrait stage and is `width` × `height`. */
export interface PortraitTransform { s: number; x: number; y: number; top: number; width: number; height: number }

/** The portrait mapping of a scene's crop band into a frame PW wide, keeping a side gutter (so what stands at the crop
 *  edge never lands on the frame edge), centred in the frame. */
export function portraitTransform(p: PortraitSpec, PW: number, gutter = 48): PortraitTransform {
  const [top, height] = p.frame, [cx, cy, cw, ch] = p.crop;
  const s = Math.min((PW - 2 * gutter) / cw, height / ch);
  return { s, x: (PW - cw * s) / 2 - cx * s, y: (height - ch * s) / 2 - cy * s, top, width: PW, height };
}

/** A stage box in portrait frame coordinates. */
export function toPortrait([x, y, w, h]: Box, t: PortraitTransform): Box {
  return [t.x + x * t.s, t.y + y * t.s, w * t.s, h * t.s];
}
