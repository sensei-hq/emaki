// The pure geometry checks over a scene (scene-geometry): rules over its resolved, evaluated frames, each returning
// problems with the orientation, time, ids and numbers. No DOM.
import { checkedTimes, frameAt, type FrameBox } from './geometry-frame.js';
import { flatComponents, portraitTransform, resolveScene } from './geometry.js';
import { validateScene } from './renderer.js';
import type { ComponentSpec, SceneSpec } from './scene-schema.js';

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
interface Context { spec: SceneSpec; frames: Frame[]; opts: GeometryOptions; comps: Map<string, ComponentSpec> }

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

const RULES: ((c: Context) => GeometryProblem[])[] = [margin];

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
  return firstOf(RULES.flatMap((r) => r({ spec: resolved, frames, opts, comps })));
}
