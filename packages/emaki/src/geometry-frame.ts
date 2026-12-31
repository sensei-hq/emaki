// A scene's boxes at a time (scene-geometry): the ops the renderer would write, applied to the declared and implied
// boxes without a DOM. A virtual element tree mirrors the mount (camera, SVG art blocks, boxes, the portrait hoist) so
// a track's selector and index reach the same component the browser's would.
import { portraitTransform, resolveScene, sceneBoxes, toPortrait } from './geometry.js';
import { evaluateScene, layoutComponents, motionEnd, renderComponent, trackEnd } from './renderer.js';
import type { Box, ComponentSpec, SceneSpec } from './scene-schema.js';

/** A component's box at a time, in the frame's coordinates, and how visible it is. In portrait, `region` says whether
 *  the box is in the crop frame's coordinates or (hoisted) the portrait stage's. */
export interface FrameBox { box: Box; opacity: number; dash?: number; region?: 'frame' | 'stage'; unchecked?: string }
export interface FrameOptions { orientation?: 'landscape' | 'portrait'; PW?: number; gutter?: number }

/** When the checks look at a scene: each track's end, the settled end and the scene's end (when given). The camera
 *  push is background drift; the scene's end covers it. */
export function checkedTimes(raw: SceneSpec, dur?: number): number[] {
  const spec = resolveScene(raw).spec;
  const ends = spec.tracks.filter((tr) => !(tr.kind === 'effect' && tr.effect === 'push')).map((tr) => trackEnd(tr, spec));
  const all = [...ends, motionEnd(spec), ...(dur === undefined ? [] : [dur])];
  return [...new Set(all.map((t) => Number(t.toFixed(6))))].sort((a, b) => a - b);
}

// ── The virtual element tree ─────────────────────────────────────────────────────────────────────────────────────────

/** Where an element's transform pivots: a stage point, 'svg' (set by the film's CSS) or unknown (no declared size). */
type Origin = [number, number] | 'svg' | undefined;
interface El {
  classes: string[];
  comp?: ComponentSpec;
  /** A node's positioning group: a CSS transform on it replaces the node's translate. */
  pos?: boolean;
  origin?: Origin;
  size?: [number, number];
  hoisted?: boolean;
  kids: El[];
  parent?: El;
}

const STAGE_CENTRE: [number, number] = [960, 540];
const el = (classes: string[], more: Partial<El> = {}): El => ({ classes, kids: [], ...more });

function svgEls(c: ComponentSpec): El[] {
  switch (c.type) {
    case 'board': return [el(['board'])];
    case 'node': {
      const self = el([c.id], { comp: c, origin: [c.x ?? 0, c.y ?? 0], kids: [el([`${c.id}-band`])] });
      return c.x !== undefined && c.y !== undefined ? [el([`${c.id}-pos`], { comp: c, pos: true, kids: [self] })] : [self];
    }
    case 'bars': return c.rows.map(() => el([c.id], { comp: c, origin: 'svg' }));
    case 'group': return [el([c.id], { kids: c.children.flatMap(svgEls) })];
    case 'svg': return [];
    default: return [el([c.id], { comp: c, origin: 'svg' })];
  }
}

function htmlEls(c: ComponentSpec, boxes: Map<string, Box>): El[] {
  const b = boxes.get(c.id);
  const sized: Partial<El> = { comp: c, ...(b ? { origin: [b[0] + b[2] / 2, b[1] + b[3] / 2], size: [b[2], b[3]] } : {}) };
  const cls = (x?: string) => (x ? x.split(/\s+/).filter(Boolean) : []);
  switch (c.type) {
    case 'head': return [el(['words', c.id], sized)];
    case 'checks': return [el(['checks', c.id], sized)];
    case 'raw': return c.box ? [el([c.id], sized)] : [];
    case 'box': return [el([c.id, ...cls(c.cls)], { ...sized, kids: (c.children as ComponentSpec[]).flatMap((k) => htmlEls(k, boxes)) })];
    default: return [el([c.id, ...cls((c as { cls?: string }).cls)], sized)];
  }
}

/** The ground as the mount builds it: the camera (SVG runs coalesced into art blocks, HTML in order), then grounded
 *  HTML. In portrait, hoisted elements move to the ground's end and the rest go into the crop frame. */
function tree(spec: SceneSpec, boxes: Map<string, Box>, portrait: boolean): El {
  const cam = el(['cam', 'json-cam'], { origin: STAGE_CENTRE, size: [1920, 1080] });
  const ground = el(['ground'], { kids: [cam] });
  let art: El | undefined;
  for (const c of spec.components) {
    const r = renderComponent(c);
    if (r.svg && !r.html) {
      if (!art) cam.kids.push((art = el(['art'], { origin: STAGE_CENTRE, size: [1920, 1080] })));
      art.kids.push(...svgEls(c));
    } else {
      art = undefined;
      ((c as { at?: string }).at === 'ground' ? ground : cam).kids.push(...htmlEls(c, boxes));
    }
  }
  if (portrait && spec.portrait) {
    const lifted = spec.portrait.hoist.flatMap((sel) => {
      const m = /^\.([\w-]+)$/.exec(sel);
      return m ? all(ground).filter((e) => e.classes.includes(m[1])) : [];
    });
    for (const e of lifted) detach(ground, e);
    const inner = el(['pt-inner'], { kids: ground.kids });
    ground.kids = [el(['pt-frame'], { kids: [inner] }), ...lifted];
    lifted.forEach((e) => (e.hoisted = true));
  }
  link(ground);
  return ground;
}

function detach(root: El, e: El) {
  for (const x of all(root)) x.kids = x.kids.filter((k) => k !== e);
}
function link(e: El) {
  for (const k of e.kids) { k.parent = e; link(k); }
}
/** Every element in document order. */
function all(e: El): El[] {
  return [e, ...e.kids.flatMap(all)];
}

/** How many elements of the rendered markup carry each class: more than the tree knows means markup the scene does not
 *  declare (raw HTML, bespoke SVG, a component's inner parts) shares that class. */
function markupClasses(spec: SceneSpec): Map<string, number> {
  const { cam, ground } = layoutComponents(spec.components);
  const counts = new Map<string, number>();
  for (const m of `${cam}${ground}`.matchAll(/class\s*=\s*["']([^"']*)["']/g))
    for (const c of m[1].split(/\s+/).filter(Boolean)) counts.set(c, (counts.get(c) ?? 0) + 1);
  return counts;
}

// ── Transforms ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** p ↦ (sx·x + tx, sy·y + ty): the translate/scale part of a CSS transform. */
interface Affine { sx: number; sy: number; tx: number; ty: number }
const IDENTITY: Affine = { sx: 1, sy: 1, tx: 0, ty: 0 };
/** m after f: p ↦ m(f(p)). */
const compose = (m: Affine, f: Affine): Affine => ({ sx: m.sx * f.sx, sy: m.sy * f.sy, tx: m.sx * f.tx + m.tx, ty: m.sy * f.ty + m.ty });

class Unfollowable extends Error {}

/** A transform list as one affine, or why it cannot be followed. Lengths in px (or unitless), percentages of `size`. */
function parseTransform(v: string, size: [number, number] | undefined): Affine | 'unknown' | 'size' {
  const FN = /([a-zA-Z0-9]+)\(([^)]*)\)/g;
  if (v.trim() === 'none' || !v.trim()) return IDENTITY;
  if (v.replace(FN, '').trim()) return 'unknown';
  const len = (a: string, axis: 0 | 1) => {
    const m = /^(-?\d*\.?\d+(?:e-?\d+)?)(px|%)?$/.exec(a);
    if (!m) throw new Unfollowable('unknown');
    if (m[2] !== '%') return Number(m[1]);
    if (!size) throw new Unfollowable('size');
    return (Number(m[1]) * size[axis]) / 100;
  };
  const num = (a: string) => {
    if (!/^-?\d*\.?\d+(?:e-?\d+)?$/.test(a)) throw new Unfollowable('unknown');
    return Number(a);
  };
  const flat = (a: string) => {
    if (!/^-?0*\.?0*(deg|rad|turn|grad)?$/.test(a)) throw new Unfollowable('unknown');
    return IDENTITY;
  };
  let m = IDENTITY;
  try {
    for (const [, name, body] of v.matchAll(FN)) {
      const a = body.split(/[\s,]+/).filter(Boolean);
      const fns: Record<string, () => Affine> = {
        translate: () => ({ ...IDENTITY, tx: len(a[0], 0), ty: a[1] ? len(a[1], 1) : 0 }),
        translateX: () => ({ ...IDENTITY, tx: len(a[0], 0) }),
        translateY: () => ({ ...IDENTITY, ty: len(a[0], 1) }),
        scale: () => ({ ...IDENTITY, sx: num(a[0]), sy: num(a[1] ?? a[0]) }),
        scaleX: () => ({ ...IDENTITY, sx: num(a[0]) }),
        scaleY: () => ({ ...IDENTITY, sy: num(a[0]) }),
        rotate: () => flat(a[0]),
      };
      if (!Object.hasOwn(fns, name)) throw new Unfollowable('unknown');
      m = compose(m, fns[name]());
    }
  } catch (e) {
    return (e as Unfollowable).message as 'unknown' | 'size';
  }
  return m;
}

/** `box` moved by element e's transform `v`, or why it cannot be followed. */
function transformBox(box: Box, v: string, e: El): Box | string {
  const quoted = `transform '${v}'`;
  if (e.pos) return v.trim() && v.trim() !== 'none' ? `${quoted} replaces the node's position` : box;
  const m = parseTransform(v, e.size);
  if (m === 'unknown') return quoted;
  if (m === 'size') return `${quoted} on a box without a declared size`;
  if (m.sx === 1 && m.sy === 1) return [box[0] + m.tx, box[1] + m.ty, box[2], box[3]];
  if (e.origin === 'svg') return `${quoted} on an SVG element`;
  if (!e.origin) return `${quoted} on a box without a declared size`;
  const [ox, oy] = e.origin;
  const map = (x: number, y: number): [number, number] => [ox + m.sx * (x - ox) + m.tx, oy + m.sy * (y - oy) + m.ty];
  const [x0, y0] = map(box[0], box[1]), [x1, y1] = map(box[0] + box[2], box[1] + box[3]);
  return [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
}

// ── A frame ──────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Written { opacity?: string; transform?: string; dash?: string }

/** Every boxed component's box and visibility at time t. */
export function frameAt(raw: SceneSpec, t: number, opts: FrameOptions = {}): Map<string, FrameBox> {
  const spec = resolveScene(raw).spec;
  const boxes = sceneBoxes(spec.components);
  const portrait = opts.orientation === 'portrait' && !!spec.portrait;
  const els = all(tree(spec, boxes, portrait));
  const markup = markupClasses(spec);
  const written = new Map<El, Written>(), notes = new Map<El, string>();
  const note = (e: El, why: string) => { if (!notes.has(e)) notes.set(e, why); };

  for (const op of evaluateScene(spec, t)) {
    const plain = /^\.([\w-]+)$/.exec(op.selector);
    if (!plain) {
      const last = /\.([\w-]+)$/.exec(op.selector)?.[1];
      for (const e of els) if (e.comp && last && e.classes.includes(last)) note(e, `track target '${op.selector}' is not a plain class`);
      continue;
    }
    const matches = els.filter((e) => e.classes.includes(plain[1]));
    if ((markup.get(plain[1]) ?? 0) > matches.length) {
      for (const e of matches) if (e.comp) note(e, `'${op.selector}' also matches markup the scene does not declare`);
      continue;
    }
    const target = matches[op.index];
    if (!target) continue;
    const w = written.get(target) ?? {};
    if (op.style?.opacity !== undefined) w.opacity = op.style.opacity;
    if (op.style?.transform !== undefined) w.transform = op.style.transform;
    if (op.style?.strokeDashoffset !== undefined) w.dash = op.style.strokeDashoffset;
    written.set(target, w);
  }

  const pt = portrait ? portraitTransform(spec.portrait!, opts.PW ?? 1080, opts.gutter) : undefined;
  /** One element of a component, walked up to the ground: its box moved and faded by every element on the way. */
  const follow = (self: El, rest: Box): FrameBox => {
    let box = rest, opacity = 1, unchecked: string | undefined, hoisted = false;
    for (let e: El | undefined = self; e; e = e.parent) {
      const w = written.get(e);
      opacity *= w?.opacity === undefined ? 1 : Number(w.opacity);
      if (w?.transform !== undefined) {
        const moved = transformBox(box, w.transform, e);
        if (typeof moved === 'string') unchecked ??= moved;
        else box = moved;
      }
      unchecked ??= notes.get(e);
      hoisted ||= !!e.hoisted;
    }
    const out: FrameBox = { box: pt && !hoisted ? toPortrait(box, pt) : box, opacity };
    if (written.get(self)?.dash !== undefined) out.dash = Number(written.get(self)!.dash);
    if (pt) out.region = hoisted ? 'stage' : 'frame';
    if (unchecked) out.unchecked = unchecked;
    return out;
  };

  const frame = new Map<string, FrameBox>();
  for (const [id, rest] of boxes) {
    const parts = els.filter((e) => e.comp?.id === id && !e.pos).map((self) => {
      if (!self.hoisted) return follow(self, rest);
      const pb = (self.comp as { portraitBox?: Box }).portraitBox;
      if (!pb) return { ...follow(self, rest), unchecked: 'hoisted without a portraitBox' };
      self.origin = [pb[0] + pb[2] / 2, pb[1] + pb[3] / 2];
      self.size = [pb[2], pb[3]];
      return follow(self, pb);
    });
    // Bars draw one element per row: the component shows while any row does.
    frame.set(id, { ...parts[0], opacity: Math.max(...parts.map((p) => p.opacity)) });
  }
  return frame;
}
