// The pure geometry checks over a scene (scene-geometry): rules over its resolved, evaluated frames, each returning
// problems with the orientation, time, ids and numbers. No DOM.
import { checkedTimes, frameAt, type FrameBox } from './geometry-frame.js';
import { flatComponents, portraitTransform, resolveScene, sceneBoxes } from './geometry.js';
import { motionEnd, validateScene } from './renderer.js';
import type { Box, ComponentSpec, SceneSpec } from './scene-schema.js';

/** One finding: a problem fails validation, a note says what was not checked. */
export interface GeometryProblem {
  rule: string;
  level: 'problem' | 'note';
  orientation: 'landscape' | 'portrait';
  t: number;
  ids: string[];
  detail: string;
}
/** margin: the safe distance from the frame edge (default 16 px); dur: the scene's length (also checked); PW × PH: the
 *  portrait stage (default 1080 × 1920); gutter: the portrait side gutter (default 48). */
export interface GeometryOptions { margin?: number; dur?: number; PW?: number; PH?: number; gutter?: number }

type Orientation = GeometryProblem['orientation'];
interface Frame { orientation: Orientation; t: number; boxes: Map<string, FrameBox> }
/** What every rule sees: the authored spec (raw), the resolved one, its frames, the options and components by id. */
interface Context { raw: SceneSpec; spec: SceneSpec; frames: Frame[]; opts: GeometryOptions; comps: Map<string, ComponentSpec> }

const px = (n: number) => Math.round(n * 10) / 10;
const problem = (rule: string, f: { orientation: Orientation; t: number }, ids: string[], detail: string): GeometryProblem =>
  ({ rule, level: 'problem', orientation: f.orientation, t: f.t, ids, detail });

/** Shown: not transparent, and (a wire) drawn at least a little. */
export const isShown = (f: FrameBox) => f.opacity > 0.01 && (f.dash === undefined || f.dash < 0.999);

/** Every visible box keeps `margin` px from its frame's edges; a box wholly outside (cropped out, parked) is not shown. */
function margin({ spec, frames, opts, comps }: Context): GeometryProblem[] {
  const m = opts.margin ?? 16, PW = opts.PW ?? 1080, PH = opts.PH ?? 1920;
  const crop = spec.portrait && portraitTransform(spec.portrait, PW, opts.gutter);
  const out: GeometryProblem[] = [];
  for (const f of frames)
    for (const [id, b] of f.boxes) {
      if (b.unchecked) { out.push({ ...problem('unchecked', f, [id], b.unchecked), level: 'note' }); continue; }
      if (!isShown(b) || comps.get(id)!.type === 'wire') continue;
      const [W, H, where] = b.region === 'stage' ? [PW, PH, 'stage'] : b.region === 'frame' ? [crop!.width, crop!.height, 'frame'] : [1920, 1080, 'frame'];
      const [x, y, w, h] = b.box;
      if (x >= W || y >= H || x + w <= 0 || y + h <= 0) continue;
      const edges = ([['left', x], ['right', W - x - w], ['top', y], ['bottom', H - y - h]] as const).filter(([, d]) => d < m - 1e-6);
      if (edges.length) out.push(problem('margin', f, [id], `${edges.map(([e, d]) => `${e} edge ${px(d)} px`).join(', ')} from the ${where} (needs ${m})`));
    }
  return out;
}

/** How far a wire end may sit off a box's edge and still land on it: 2 px plus half the 6 px stroke. */
const ON_EDGE = 5;
/** How near a box an end must be to count as aimed at it. */
const NEAR = 24;

/** A point's distance to a box (0 inside) and the edge it is nearest. */
function offBox([px0, py0]: [number, number], [x, y, w, h]: Box): { d: number; edge: string } {
  const dx = Math.max(x - px0, 0, px0 - x - w), dy = Math.max(y - py0, 0, py0 - y - h);
  return { d: Math.hypot(dx, dy), edge: dx >= dy ? (px0 < x ? 'left' : 'right') : py0 < y ? 'top' : 'bottom' };
}

/** A numeric wire end that stops near a box but not on it (ends given by reference land by construction). */
function nearMiss({ raw, spec, comps }: Context): GeometryProblem[] {
  const boxes = [...sceneBoxes(spec.components)].filter(([id]) => comps.get(id)!.type !== 'wire');
  const at = { orientation: 'landscape' as const, t: motionEnd(spec) };
  return raw.components.flatMap((w) => (w.type !== 'wire' ? [] : (['a', 'b'] as const).flatMap((end) => {
    const p = w[end];
    if (typeof p === 'string' || !boxes.length) return [];
    const [id, near] = boxes.map(([id, b]) => [id, offBox(p, b)] as const).reduce((m, x) => (x[1].d < m[1].d ? x : m));
    if (near.d <= ON_EDGE || near.d > NEAR) return [];
    return [problem('near-miss', at, [w.id, id], `end ${end} stops ${px(near.d)} px short of ${id}'s ${near.edge} edge`)];
  })));
}

/** Two boxes shown at once overlap, unless one contains the other or they share a layer. Wires are connectors. */
function overlap({ frames, comps }: Context): GeometryProblem[] {
  const out: GeometryProblem[] = [];
  const layer = (id: string) => (comps.get(id) as { layer?: string }).layer;
  const inside = (a: Box, b: Box) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];
  for (const f of frames.filter((f) => f.orientation === 'landscape')) {
    const shown = [...f.boxes].filter(([id, b]) => isShown(b) && !b.unchecked && comps.get(id)!.type !== 'wire');
    shown.forEach(([ia, a], i) => shown.slice(i + 1).forEach(([ib, b]) => {
      const w = Math.min(a.box[0] + a.box[2], b.box[0] + b.box[2]) - Math.max(a.box[0], b.box[0]);
      const h = Math.min(a.box[1] + a.box[3], b.box[1] + b.box[3]) - Math.max(a.box[1], b.box[1]);
      if (w <= 0.5 || h <= 0.5 || inside(a.box, b.box) || inside(b.box, a.box)) return;
      if (layer(ia) !== undefined && layer(ia) === layer(ib)) return;
      out.push(problem('overlap', f, [ia, ib], `overlap ${px(w)} × ${px(h)} px (${px(w * h)} px²)`));
    }));
  }
  return out;
}

const RULES: ((c: Context) => GeometryProblem[])[] = [margin, nearMiss, overlap];

/** Keeps the first finding per rule, orientation and ids (a box too close at every checked time is one problem). */
function firstOf(ps: GeometryProblem[]): GeometryProblem[] {
  const seen = new Set<string>();
  return ps.filter((p) => {
    const k = `${p.rule}|${p.orientation}|${p.ids.join(',')}|${p.level === 'note' ? p.detail : ''}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** Every geometry problem of a scene, in landscape and (when it recomposes) portrait. A scene that does not validate
 *  reports its authoring errors instead; references that do not resolve are problems of their own. */
export function checkSceneGeometry(spec: SceneSpec, opts: GeometryOptions = {}): GeometryProblem[] {
  const issues = validateScene(spec);
  if (issues.length) {
    const refs = new Set(resolveScene(spec).errors);
    return issues.map((d) => problem(refs.has(d) ? 'reference' : 'scene', { orientation: 'landscape', t: 0 }, [/^component (\S+):/.exec(d)?.[1] ?? ''].filter(Boolean), d));
  }
  const resolved = resolveScene(spec).spec;
  const orientations: Orientation[] = spec.portrait ? ['landscape', 'portrait'] : ['landscape'];
  const frames = orientations.flatMap((orientation) => checkedTimes(spec, opts.dur).map((t) => ({
    orientation, t, boxes: frameAt(spec, t, { orientation, PW: opts.PW, gutter: opts.gutter }),
  })));
  const comps = new Map(flatComponents(resolved.components).map((c) => [c.id, c]));
  return firstOf(RULES.flatMap((r) => r({ raw: spec, spec: resolved, frames, opts, comps })));
}
