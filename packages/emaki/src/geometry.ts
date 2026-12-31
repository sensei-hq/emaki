// A scene's geometry as data (scene-geometry): the boxes components declare or imply, references between them
// ("id@side" wire ends, anchors) resolved to numbers, and the one portrait mapping. Pure: no DOM.
import type { Box, ComponentSpec, Side } from './scene-schema.js';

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

/** The box a component declares (HTML) or implies (node, logo, bars, wire with numeric ends); none for the rest. */
export function boxOf(_c: ComponentSpec): Box | undefined {
  throw new Error('not implemented');
}

/** Every boxed component of a scene by id, in stage coordinates. */
export function sceneBoxes(_cs: ComponentSpec[]): Map<string, Box> {
  throw new Error('not implemented');
}
