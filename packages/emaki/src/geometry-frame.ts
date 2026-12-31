// A scene's boxes at a time (scene-geometry): the ops the renderer would write, applied to the declared and implied
// boxes without a DOM. A virtual element tree mirrors the mount (camera, SVG art blocks, boxes, the portrait hoist) so
// a track's selector and index reach the same component the browser's would.
import type { Box, SceneSpec } from './scene-schema.js';

/** A component's box at a time, in the frame's coordinates, and how visible it is. */
export interface FrameBox { box: Box; opacity: number; dash?: number; region?: 'frame' | 'stage'; unchecked?: string }
export interface FrameOptions { orientation?: 'landscape' | 'portrait'; PW?: number; gutter?: number }

/** When the checks look at a scene: each track's end, the settled end and the scene's end (when given). */
export function checkedTimes(_spec: SceneSpec, _dur?: number): number[] {
  throw new Error('not implemented');
}

/** Every boxed component's box and visibility at time t. */
export function frameAt(_spec: SceneSpec, _t: number, _opts: FrameOptions = {}): Map<string, FrameBox> {
  throw new Error('not implemented');
}
