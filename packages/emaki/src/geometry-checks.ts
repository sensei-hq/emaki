// The pure geometry checks over a scene (scene-geometry): rules over its resolved, evaluated frames, each returning
// problems with the orientation, time, ids and numbers. No DOM.
import type { SceneSpec } from './scene-schema.js';

/** One finding: a problem fails validation, a note says what was not checked. */
export interface GeometryProblem {
  rule: string;
  level: 'problem' | 'note';
  orientation: 'landscape' | 'portrait';
  t: number;
  ids: string[];
  detail: string;
}
export interface GeometryOptions { margin?: number; dur?: number; PW?: number; PH?: number; gutter?: number }

/** Every geometry problem of a scene, in landscape and (when it recomposes) portrait. */
export function checkSceneGeometry(_spec: SceneSpec, _opts: GeometryOptions = {}): GeometryProblem[] {
  throw new Error('not implemented');
}
