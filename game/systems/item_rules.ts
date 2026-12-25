// The rules of items that need no game to work out: what the item button does, what a thrown thing hits and
// how it bounces, how a hit kart spins, and what a rival does with what it holds. Pure: systems/items.ts and
// systems/loose_items.ts carry them out, the same for a player and a rival.
import { CARROT, EGG, MUD, ROCKET, RULES, itemAt } from "../data/items";

/**
 * The item button over one tick, `dt` seconds long. `item` is what the slot has ready (0 for nothing), `ask`
 * whether the button is down and `held` how long it has been: -1 once this press has done its work, or began
 * with nothing to use, until it is let go. An item that can be trailed behind waits to see whether the button
 * is held; the others go at once. Gives { held, uses, trails }.
 */
export function pressed({ item, ask, held }, dt) {
  if (!ask) return { held: 0, uses: item > 0 && held > 0, trails: false };
  if (held < 0 || item === 0) return { held: -1, uses: false, trails: false };
  if (!itemAt(item).held) return { held: -1, uses: true, trails: false };
  const now = held + dt;
  return { held: now, uses: false, trails: now >= RULES.hold };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A kart as something to hit: half its length and half its width, in metres, and how far above its foot counts. */
const LONG = 0.85, WIDE = 0.55, OVER = 1.2;
/** A kart this far over a thing's foot has hopped it, in metres: a drift's hop lifts it 0.25, and the road shakes it 0.06. */
const CLEARS = 0.15;

/**
 * Whether something `radius` big standing at `at` touches a kart: { at (its foot, on the road), forward, right,
 * up }. A kart that hops has its foot off the road, so a thing on the ground passes under it. `move` is how far the thing went over
 * the last tick against the kart ([x, y, z]), so a fast one can't pass through between two ticks.
 */
export function touches(at, radius, kart, move = [0, 0, 0]) {
  const steps = Math.max(1, Math.ceil(Math.hypot(...move) / 0.5));
  for (let i = 0; i < steps; i++) {
    const rel = [0, 1, 2].map((c) => at[c] - (move[c] * i) / steps - kart.at[c]);
    const high = dot(rel, kart.up);
    if (Math.abs(dot(rel, kart.forward)) < LONG + radius && Math.abs(dot(rel, kart.right)) < WIDE + radius && high < OVER && high > -CLEARS) return true;
  }
  return false;
}

/** Whether something at `at` comes at a kart from behind it, where what it trails is in the way. */
export const fromBehind = (at, kart) => dot([0, 1, 2].map((c) => at[c] - kart.at[c]), kart.forward) < 0;

/** The way a thing going [x, z] goes on after a wall facing `normal`: turned back about it, along the ground, and as fast. */
export function bounced([x, z], normal) {
  const n = Math.hypot(normal[0], normal[2]);
  if (n < 1e-6) return [-x, -z];
  const nx = normal[0] / n, nz = normal[2] / n;
  const into = x * nx + z * nz;
  return into >= 0 ? [x, z] : [x - 2 * into * nx, z - 2 * into * nz];
}

/** How far round a hit kart is `left` seconds before its spin ends, in radians: once round in all, quickest at first. */
export const spinFrom = (left) => 2 * Math.PI * (1 - (Math.min(Math.max(left, 0), RULES.spin) / RULES.spin) ** 2);

/** Which of `karts` ({ at }) is nearest to `at` along the ground, of those `counts` says yes to; -1 for none, the first of two as near. */
export function nearest(at, karts, counts) {
  let best = -1, least = Infinity;
  karts.forEach((kart, i) => {
    const far = Math.hypot(kart.at[0] - at[0], kart.at[2] - at[2]);
    if (far < least && counts(kart, i)) { least = far; best = i; }
  });
  return best;
}

/** A kart whose middle is this near a sack's, along the ground and up, drives through it, in metres. */
const REACH = 0.95;
const HIGH = 1.6;
/** A kart this far from every sack of a row has driven off it, in metres. */
const OFF_ROW = 4;
/**
 * Who takes which sack this tick. `sacks` are { at, row (counted from 1; 0 for one of no row), there }, `karts` { at, on, row (the one it
 * took a sack of and hasn't driven off, 0 for none) }. A sack goes to the nearest kart driving through it, and a
 * kart gets the nearest sack to it, one from a row; of two as near, the first. Gives { taken: [[sack, kart]],
 * rows: what each kart's `row` is now }.
 */
export function sharedOut(sacks, karts) {
  const gap = (s, k) => Math.hypot(k.at[0] - s.at[0], k.at[2] - s.at[2]);
  const rows = karts.map((k) => (k.row > 0 && sacks.some((s) => s.row === k.row && gap(s, k) < OFF_ROW) ? k.row : 0));
  const pairs = [];
  sacks.forEach((s, i) => {
    if (s.there) karts.forEach((k, j) => {
      const far = gap(s, k);
      if (k.on && (s.row === 0 || rows[j] !== s.row) && far < REACH && Math.abs(k.at[1] - s.at[1]) < HIGH) pairs.push([far, i, j]);
    });
  });
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const gone = new Set(), served = new Set(), taken = [];
  for (const [, i, j] of pairs) {
    if (gone.has(i) || served.has(j)) continue;
    gone.add(i);
    served.add(j);
    rows[j] = sacks[i].row;
    taken.push([i, j]);
  }
  return { taken, rows };
}

/** A rival's road is clear when the speed it wants is this share of what it wants on a straight. */
const CLEAR = 0.97;
/**
 * Whether a rival's road ahead lets it go flat out, for a boost: it `wanted` all but the speed it drives a straight
 * at, its `pace` (a share of the kart's `topSpeed`), and isn't in a drift, which aims higher in a corner.
 */
export const clearAhead = ({ wanted, topSpeed, pace, drifting }) => !drifting && wanted >= CLEAR * topSpeed * pace;

/** How near a kart behind has to be for a rival to mind it, and how far ahead one can be to aim at, in metres. */
const CLOSE = 14;
const DROP = 9;
const AIM = [5, 45];
/** A rocket is fired at a kart this near straight ahead, in metres to a side for each metre ahead. */
const LINE = 0.09;
/** A rival has had enough of waiting after this long, in seconds. */
const TIRED = 12;

/**
 * What a rival does with item `item` it has had for `had` seconds: { ask (the button down), back (thrown behind) }.
 * `others` are the karts about it, [metres ahead of it (negative behind), metres to its right]; `place` is 1
 * for the leader; `fast` whether the road ahead lets it go flat out. The button is down for one tick to use a
 * thing and stays down to trail it.
 */
export function rivalAsks({ item, had, held, wait, others, place, fast }) {
  const none = { ask: false, back: false }, use = { ask: true, back: false };
  // The button has to come up again after every press.
  if (held < 0 || had < wait) return none;
  const behind = others.filter(([along, side]) => along < 0 && along > -CLOSE && Math.abs(side) < 3);
  const near = behind.some(([along]) => along > -DROP);
  if (item === EGG) {
    // Trailed while someone is close or it is out in front, and let go (which drops it) under a kart's nose.
    if (held > 0) return near || had > 2 * TIRED ? none : use;
    return behind.length > 0 || place <= 2 || had > TIRED ? use : none;
  }
  if (item === ROCKET) {
    if (others.some(([along, side]) => along > AIM[0] && along < AIM[1] && Math.abs(side) < 0.6 + along * LINE)) return use;
    if (near && behind.some(([along, side]) => Math.abs(side) < 0.6 - along * LINE)) return { ask: true, back: true };
    return had > TIRED ? use : none;
  }
  // Pressed, then let go the tick after: held on, a carrot would trail behind it.
  if (item === CARROT) return held === 0 && (fast || had > TIRED) ? use : none;
  if (item === MUD) return behind.length > 0 || had > TIRED ? use : none;
  return none;
}

/** A rival looks for a sack this far ahead at most and at least, and moves over this much for each metre of road left. */
const SEEN = 45;
const TOO_NEAR = 3;
const OVER_BY = 0.3;
/**
 * The lane (metres right of the line) of the sack a rival at `d` along it and `offset` right of it goes for: in
 * the next row with any it can reach, the one it has least to move over for. Null for none. `length` is a loop's
 * length, and Infinity on a line with ends.
 */
export function laneForSack(standing, d, offset, length) {
  let best = null;
  for (const s of standing) {
    const ahead = length === Infinity ? s.d - d : (((s.d - d) % length) + length) % length;
    const over = Math.abs(s.lane - offset);
    if (ahead < TOO_NEAR || ahead > SEEN || over > 1 + OVER_BY * ahead) continue;
    if (best === null || ahead < best.ahead - 1 || (ahead < best.ahead + 1 && over < best.over)) best = { ahead, over, lane: s.lane };
  }
  return best === null ? null : best.lane;
}
