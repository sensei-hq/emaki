// The pure geometry checks over a scene (scene-geometry): rules over its resolved, evaluated frames, each returning
// problems with the orientation, time, ids and numbers. No DOM.
import { checkedTimes, frameAt, type FrameBox } from './geometry-frame.js';
import { flatComponents, portraitTransform, resolveScene, sceneBoxes } from './geometry.js';
import { motionEnd, trackEnd, validateScene } from './renderer.js';
import type { Box, ComponentSpec, SceneSpec, TextSpec, TrackSpec } from './scene-schema.js';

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
export interface GeometryOptions { margin?: number; dur?: number; PW?: number; PH?: number; gutter?: number; measure?: Measure }
/** A text's advance width in px at a family, weight and size; undefined when there is no font file for it. */
export type Measure = (text: string, font: { family: string; weight: number; size: number }) => number | undefined;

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
    if (typeof p === 'string') return [];
    // A box the end sits in that holds another box near the end (a card under its button) is not what it aims at.
    const within = (a: Box, b: Box) => a !== b && a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];
    const near = boxes.map(([id, b]) => ({ id, b, ...offBox(p, b) })).filter((x) => x.d <= NEAR);
    const aimed = near.filter((x) => !near.some((y) => within(y.b, x.b)));
    if (!aimed.length) return [];
    const { id, d, edge } = aimed.reduce((m, x) => (x.d < m.d ? x : m));
    if (d <= ON_EDGE) return [];
    return [problem('near-miss', at, [w.id, id], `end ${end} stops ${px(d)} px short of ${id}'s ${edge} edge`)];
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

/** Boxes of one series share one size and even gaps (1 px), along the axis they spread on. */
function series({ spec, comps }: Context): GeometryProblem[] {
  const boxes = sceneBoxes(spec.components);
  const groups = new Map<string, [string, Box][]>();
  for (const [id, b] of boxes) {
    const name = (comps.get(id) as { series?: string }).series;
    if (name !== undefined) groups.set(name, [...(groups.get(name) ?? []), [id, b]]);
  }
  const at = { orientation: 'landscape' as const, t: motionEnd(spec) };
  return [...groups].flatMap(([name, members]) => {
    if (members.length < 2) return [];
    const spread = (i: 0 | 1) => Math.max(...members.map(([, b]) => b[i] + b[i + 2] / 2)) - Math.min(...members.map(([, b]) => b[i] + b[i + 2] / 2));
    const axis = spread(0) >= spread(1) ? 0 : 1;
    const row = [...members].sort((a, b) => a[1][axis] - b[1][axis]);
    const found: string[] = [];
    const [w0, h0] = [row[0][1][2], row[0][1][3]];
    if (row.some(([, b]) => Math.abs(b[2] - w0) > 1 || Math.abs(b[3] - h0) > 1))
      found.push(`sizes differ: ${row.map(([id, b]) => `${id} ${px(b[2])} × ${px(b[3])}`).join(', ')}`);
    const gaps = row.slice(1).map(([, b], i) => b[axis] - row[i][1][axis] - row[i][1][axis + 2]);
    const mid = [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)];
    if (Math.max(...gaps) - Math.min(...gaps) > 1) {
      const odd = gaps.flatMap((g, i) => (Math.abs(g - mid) > 1 ? [`${row[i][0]} → ${row[i + 1][0]}`] : []));
      found.push(`gaps ${gaps.map(px).join(', ')} px (uneven: ${odd.join(', ')})`);
    }
    return found.length ? [problem('series', at, row.map(([id]) => id), `series ${name}: ${found.join('; ')}`)] : [];
  });
}

/** When each track starts moving (every staggered element), for the order check's search. */
function starts(tr: TrackSpec): number[] {
  if ('at' in tr) return [tr.at];
  if ('t0s' in tr) return tr.t0s;
  const n = ('count' in tr && tr.count) || 1, gap = ('stagger' in tr && tr.stagger) || 0;
  return Array.from({ length: n }, (_, k) => tr.t0 + k * gap);
}

/** Nothing shows before what it points at: a wire before the components its ends name, an anchored component before
 *  its anchor. A component first shows in the span (between two track starts or ends) where it becomes visible. */
function order({ raw, spec }: Context): GeometryProblem[] {
  const boxed = sceneBoxes(spec.components);
  const pairs = flatComponents(raw.components).flatMap((c): [string, string][] => [
    ...(c.type === 'wire' ? [c.a, c.b].filter((e): e is string => typeof e === 'string').map((e): [string, string] => [c.id, e.slice(0, e.lastIndexOf('@'))]) : []),
    ...('anchor' in c && c.anchor ? [[c.id, c.anchor.to] as [string, string]] : []),
  ]).filter(([who, target]) => boxed.has(who) && boxed.has(target));
  if (!pairs.length) return [];
  const marks = [...new Set([0, ...spec.tracks.flatMap((tr) => [...starts(tr), trackEnd(tr, spec)])])].sort((a, b) => a - b);
  const frames = new Map<number, Map<string, FrameBox>>();
  const shownAt = (id: string, t: number) => {
    if (!frames.has(t)) frames.set(t, frameAt(spec, t));
    return isShown(frames.get(t)!.get(id)!);
  };
  const first = (id: string) => marks.find((c, i) => {
    const next = marks[i + 1] ?? c + 1;
    return [c + 0.05, (c + next) / 2, next].some((t) => shownAt(id, t));
  });
  return pairs.flatMap(([who, target]) => {
    const [a, b] = [first(who), first(target)];
    if (a === undefined || (b !== undefined && a >= b - 1e-6)) return [];
    return [problem('order', { orientation: 'landscape', t: a }, [who, target], `${who} shows at ${a} s, before ${target} (${b === undefined ? 'never shown' : `${b} s`})`)];
  });
}

const quote = (s: string) => `"${s.length > 30 ? `${s.slice(0, 29)}…` : s}"`;

/** Declared text set in its declared font fits its box: one line within the inner width (wrap: false), or wrapped
 *  greedily at the inner width within the inner height. Needs a measure over the font files; notes when it has none. */
export function checkTextFit(spec: SceneSpec, opts: { measure?: Measure } = {}): GeometryProblem[] {
  const at = { orientation: 'landscape' as const, t: motionEnd(spec) };
  const boxes = sceneBoxes(spec.components);
  const texts = flatComponents(spec.components).filter((c): c is TextSpec => c.type === 'text' && !!c.font && boxes.has(c.id));
  if (!texts.length) return [];
  if (!opts.measure) return [{ ...problem('text-fit', at, [], 'text fit skipped: no font files configured'), level: 'note' }];
  return texts.flatMap((c) => {
    const f = c.font!, weight = f.weight ?? 400, [, , w, h] = boxes.get(c.id)!;
    const [pv, ph] = Array.isArray(c.pad) ? c.pad : [c.pad ?? 0, c.pad ?? 0];
    const innerW = w - 2 * ph, innerH = h - 2 * pv, type = `${f.size} px ${f.family} ${weight}`;
    const width = (s: string) => opts.measure!(s, { family: f.family, weight, size: f.size });
    const words = (c.html ? c.text.replace(/<[^>]*>/g, '') : c.text).trim().split(/\s+/);
    const all = words.join(' ');
    if (width(all) === undefined) return [{ ...problem('text-fit', at, [c.id], `no font file for ${f.family} ${weight}`), level: 'note' }];
    const wide = (s: string) => problem('text-fit', at, [c.id], `${quote(s)} is ${px(width(s)!)} px wide at ${type}; the box holds ${px(innerW)} px`);
    if (f.wrap === false) return width(all)! > innerW + 0.5 ? [wide(all)] : [];
    const tooWide = words.find((x) => width(x)! > innerW + 0.5);
    if (tooWide) return [wide(tooWide)];
    let lines = 1, line = words[0];
    for (const x of words.slice(1)) {
      if (width(`${line} ${x}`)! > innerW + 0.5) { lines++; line = x; } else line = `${line} ${x}`;
    }
    const tall = lines * f.size * (f.lineHeight ?? 1.2);
    return tall > innerH + 0.5
      ? [problem('text-fit', at, [c.id], `${quote(all)} wraps to ${lines} lines (${px(tall)} px) at ${type}; the box holds ${px(innerH)} px`)]
      : [];
  });
}

const RULES: ((c: Context) => GeometryProblem[])[] = [margin, nearMiss, overlap, series, order, ({ spec, opts }) => checkTextFit(spec, opts)];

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
