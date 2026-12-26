// The three ways an object faces, worked out in one go from its rotation: the same numbers as three
// `pw.rotateVector`s, for a fifth of what those cost. For whatever is asked for every kart every tick. Pure.

import type { Quat, Vec3 } from "../data/shapes";

/** How long a rotation is. One that turns nothing (all noughts, or a number that is none) is a mistake: said here, not passed on as NaN. */
function longOf(q: Quat): number {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (n > 0 && n < Infinity) return n;
  throw new TypeError(`A rotation is four numbers [x, y, z, w], not all 0; this is [${q}].`);
}

/** The ways an object turned by `q` ([x, y, z, w]) faces, each one long: { forward (its −Z), right (its X), up (its Y) }. */
export function axesOf(q: Quat): { forward: Vec3; right: Vec3; up: Vec3 } {
  const n = longOf(q);
  const x = q[0] / n, y = q[1] / n, z = q[2] / n, w = q[3] / n;
  const x2 = 2 * x, y2 = 2 * y, z2 = 2 * z;
  return {
    forward: [0 - w * y2 - z * x2, 0 + w * x2 - z * y2, -1 + (x * x2 + y * y2)],
    right: [1 - (y * y2 + z * z2), 0 + w * z2 + x * y2, 0 - w * y2 + x * z2],
    up: [0 - w * z2 + y * x2, 1 - (z * z2 + x * x2), 0 + w * x2 + y * z2],
  };
}

/** Which way an object turned by `q` faces on the ground, in radians: 0 is −Z, and it grows turning left. */
export function headingOf(q: Quat): number {
  const n = longOf(q);
  const x = q[0] / n, y = q[1] / n, z = q[2] / n, w = q[3] / n;
  const x2 = 2 * x, y2 = 2 * y;
  return Math.atan2(-(0 - w * y2 - z * x2), -(-1 + (x * x2 + y * y2)));
}
