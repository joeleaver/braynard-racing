// The sums behind filming a list of shots (systems/camera_shots.ts, data/shots.ts). No system here, so the tests and
// workspace scripts read it too.
//
// A shot's eye, the point it looks at and its lens each run along a smooth curve through the shot's keys, one with no
// jump in speed or in how the speed changes (a cubic spline), so a move of several keys is one arc and never a lurch.

import type { Quat, Vec3 } from "../data/shapes";
import type { ShotList, Sway } from "../data/shots";

/** One number of a shot along its keys, and how sharply its curve bends at each. */
type Line = { ys: number[]; bend: number[] };
/** A list made ready to film: `ts` is when each key of a shot is, and `lines` the seven numbers of its view: eye, look, lens. */
export type Film = { shots: { name: string; at: number; open: number; lamp: number; ts: number[]; lines: Line[] }[]; after: Sway | null };

/** A smooth curve through `ys` at times `ts`: how sharply it bends at each key. `rest`: whether it stands still at its start and its end. */
function bends(ts: number[], ys: number[], rest: [boolean, boolean]): number[] {
  const n = ts.length;
  if (n === 1) return [0];
  const h = (i: number) => ts[i + 1] - ts[i];
  const slope = (i: number) => (ys[i + 1] - ys[i]) / h(i);
  // One row a key, of a system that only links neighbours: solved down, then back up.
  const c: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n; i++) {
    let a = 0, b = 1, right = 0, r = 0;
    if (i === 0 && rest[0]) [b, right, r] = [2 * h(0), h(0), 6 * slope(0)];
    else if (i === n - 1 && rest[1]) [a, b, r] = [h(n - 2), 2 * h(n - 2), -6 * slope(n - 2)];
    else if (i > 0 && i < n - 1) [a, b, right, r] = [h(i - 1), 2 * (h(i - 1) + h(i)), h(i), 6 * (slope(i) - slope(i - 1))];
    const under = i === 0 ? b : b - a * c[i - 1];
    c.push(right / under);
    d.push(i === 0 ? r / under : (r - a * d[i - 1]) / under);
  }
  for (let i = n - 2; i >= 0; i--) d[i] -= c[i] * d[i + 1];
  return d;
}

/** Where the curve through `ys` with those `bend`s is at `t`; its first or last key before or after them. */
function along(ts: number[], ys: number[], bend: number[], t: number): number {
  const n = ts.length;
  if (t <= ts[0]) return ys[0];
  if (t >= ts[n - 1]) return ys[n - 1];
  let i = 0;
  while (t > ts[i + 1]) i += 1;
  const h = ts[i + 1] - ts[i];
  const a = (ts[i + 1] - t) / h;
  const b = 1 - a;
  return a * ys[i] + b * ys[i + 1] + (((a ** 3 - a) * bend[i] + (b ** 3 - b) * bend[i + 1]) * h * h) / 6;
}

/** A list's shots with their curves worked out once: hand the answer to `viewAt`. */
export function prepare(list: ShotList): Film {
  const shots = list.shots.map(({ name, at, keys, rest = [false, false], open = 0, lamp = 0 }) => {
    const ts = keys.map((k) => k[0]);
    const lines = keys[0].slice(1).flat().map((_, line) => {
      const ys = keys.map((k) => k.slice(1).flat()[line]);
      return { ys, bend: bends(ts, ys, rest) };
    });
    return { name, at, open, lamp, ts, lines };
  });
  return { shots, after: list.after ?? null };
}

/**
 * What the camera films when the clock is at `clock`: { shot, eye, look, lens, open, lamp }. Before the first shot, that shot's
 * start; after the last one's last key, the list's `after`: a slow sway from that view and back.
 */
export function viewAt({ shots, after }: Film, clock: number) {
  let i = 0;
  while (i + 1 < shots.length && shots[i + 1].at <= clock) i += 1;
  const { name, at, open, lamp, ts, lines } = shots[i];
  const v = lines.map(({ ys, bend }) => along(ts, ys, bend, clock - at));
  const over = clock - at - ts[ts.length - 1];
  if (i === shots.length - 1 && after !== null && over > 0) {
    const sway = (1 - Math.cos((2 * Math.PI * over) / after.every)) / 2;
    for (let k = 0; k < 3; k++) v[k] += after.move[k] * sway;
  }
  return { shot: name, eye: v.slice(0, 3), look: v.slice(3, 6), lens: v[6], open, lamp };
}

/** The rotation [x, y, z, w] of a camera at `eye` that looks at `look` with its up kept up. */
export function facing(eye: readonly number[], look: readonly number[]): Quat {
  const [x, y, z] = look.map((v, k) => v - eye[k]);
  const turn = Math.atan2(-x, -z) / 2;
  const tilt = Math.atan2(y, Math.hypot(x, z)) / 2;
  return [Math.cos(turn) * Math.sin(tilt), Math.sin(turn) * Math.cos(tilt), -Math.sin(turn) * Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)];
}
