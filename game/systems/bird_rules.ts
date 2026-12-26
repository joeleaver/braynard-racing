// The rules of the birds in the sky, worked out without a game: when they are out, and where. Pure: systems/birds.ts
// puts them in the world. Places are metres from the birds' home, headings radians (0 is −Z, growing to the left).
// Nothing is drawn by lot at the time: a flock's way over comes from the number of its crossing, so every machine sees
// the same birds.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
/** `v` as an angle from −π to π. */
const angle = (v) => v - TAU * Math.round(v / TAU);
/** A number from 0 to 1 that looks like chance, always the same for the same `n` and `salt`. */
export const chance = (n, salt) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** How small a bird that is out of sight is: too small to draw, and still a size a matrix can be turned back from. */
export const GONE = 0.001;
/** How much faster than when it soars a bird flies off or comes back. */
const HURRY = 1.8;
/** The quickest a soaring bird turns, over what its circle asks for, and how soon it gets into a turn, in seconds. */
const NIMBLE = 1.6, SETTLES = 0.8;
/** How much higher it is by the time it is out of sight, in metres. */
const CLIMB = 60;

/** Whether birds with this card's { after, before, wet } are out. The sky is systems/world.ts's `sky`; no time of day is day. */
export function isOut(card, sky) {
  if (sky.hour >= 0 && (sky.hour < sky.sunrise + card.after || sky.hour > sky.sunset - card.before)) return false;
  return card.wet || !sky.air.falls;
}

/** How big a bird `away` metres from its home is, 1 its full size. */
export const sizeAt = (card, away) => Math.max(GONE, smooth((card.far - away) / Math.max(1, card.fade)));

/** The middle of a soaring bird's circle at `clock`, [x, z]. */
function middleOf(card, clock) {
  const p = card.phase * TAU;
  return [card.wander * Math.sin(clock * 0.021 + p), card.wander * Math.sin(clock * 0.0137 + 2 * p + 1)];
}

/** How high a soaring bird `away` metres from home is at `clock`: up and down on the warm air, and higher the further off it goes. */
export const heightAt = (card, clock, away) =>
  card.height * (1 + 0.12 * Math.sin(clock * 0.031 + card.phase * TAU)) + CLIMB * smooth((away - 2 * (card.radius + card.wander)) / card.far);

/** A soaring bird as the scene starts: on its circle if it is `out`, or out of sight. { x, z, heading, turn }. */
export function startSoaring(card, clock, out) {
  const a = card.phase * TAU, [mx, mz] = middleOf(card, clock);
  const rate = card.speed / card.radius;
  if (out) return { x: mx + card.radius * Math.cos(a), z: mz - card.radius * Math.sin(a), heading: a, turn: rate };
  return { x: card.far * Math.cos(a), z: -card.far * Math.sin(a), heading: angle(a - Math.PI / 2), turn: 0 };
}

/**
 * A soaring bird ({ x, z, heading, turn }) `dt` seconds on. Out, it makes for its circle and goes round it, left about;
 * told to go, it turns away from its home and flies off, and waits out of sight. It only ever steers, so whatever the
 * weather does it never jumps.
 */
export function soar(bird, card, clock, out, dt) {
  const [mx, mz] = middleOf(card, clock), home = Math.hypot(bird.x, bird.z);
  if (!out && home >= card.far) return { ...bird, turn: 0 };
  const dx = bird.x - mx, dz = bird.z - mz, d = Math.hypot(dx, dz);
  // Straight out from the middle of the circle, as a heading. Going round to the left is a quarter turn on from it.
  const outward = d > 0.01 ? Math.atan2(-dx, -dz) : bird.heading;
  const off = clamp((d - card.radius) / card.radius, -1, 1);
  const wanted = out ? outward + Math.PI / 2 + off * (Math.PI / 2) * 0.95 : outward;
  const rate = card.speed / card.radius;
  // Round the circle the way it wants to go turns all the while, so it aims off by that much.
  const steer = angle(wanted - bird.heading) * 0.9 + (out ? rate * (1 - Math.abs(off)) : 0);
  const turn = bird.turn + (clamp(steer, -rate * NIMBLE, rate * NIMBLE) - bird.turn) * Math.min(1, dt / SETTLES);
  const heading = angle(bird.heading + turn * dt);
  const v = card.speed * (1 + (HURRY - 1) * smooth((d - 2 * card.radius) / (3 * card.radius)));
  return { x: bird.x - Math.sin(heading) * v * dt, z: bird.z - Math.cos(heading) * v * dt, heading, turn };
}

/** How far over a soaring bird leans, in radians, left wing down in a left turn. */
export const leanOf = (card, turn) => clamp(turn / (card.speed / card.radius), -NIMBLE, NIMBLE) * (card.lean * Math.PI) / 180;

/** Which crossing it is at `clock`, and how many seconds into it: { crossing, since }. */
export function crossingAt(card, clock) {
  const crossing = Math.floor(clock / everyOf(card));
  return { crossing, since: clock - crossing * everyOf(card) };
}
/** A crossing is over before the next begins, however the card is set. */
const everyOf = (card) => Math.max(card.every, (2 * card.far) / Math.max(0.1, card.speed));

/**
 * Where a flock is `since` seconds into a crossing: { x, y, z, heading, away }, or null once it is over. Each comes from
 * its own side and passes its own way by the home, on a slow curve.
 */
export function crossAt(card, crossing, since) {
  const s = since * card.speed;
  if (s >= 2 * card.far) return null;
  const { heading: way, sin, cos, side, curve } = wayOver(card, crossing);
  const u = s / card.far - 1;
  const along = u * card.far, across = side + curve * (1 - u * u);
  return {
    x: -sin * along - cos * across,
    y: card.height * (1 + 0.06 * Math.sin(since * 0.11 + crossing)),
    z: -cos * along + sin * across,
    heading: angle(way + Math.atan2((-2 * curve * u) / card.far, 1)),
    away: Math.abs(along),
  };
}
/** The way over of one crossing, kept while it is the one being asked for: it comes from the card and the number alone. */
let way = null;
function wayOver(card, crossing) {
  if (way?.card === card && way.crossing === crossing) return way;
  const heading = chance(crossing, 1) * TAU;
  return (way = {
    card, crossing, heading, sin: Math.sin(heading), cos: Math.cos(heading),
    side: (chance(crossing, 2) * 2 - 1) * card.aside,
    curve: (chance(crossing, 3) < 0.5 ? -1 : 1) * card.far * 0.12,
  });
}

/** The rotation of a bird going `heading`, leaning `lean` radians to its left: [x, y, z, w]. */
export function facing(heading, lean) {
  const sy = Math.sin(heading / 2), cy = Math.cos(heading / 2), sz = Math.sin(lean / 2), cz = Math.cos(lean / 2);
  return [sy * sz, sy * cz, cy * sz, cy * cz];
}

/** The other way about: the { heading, turn } of a soaring bird whose rotation is what `facing` and `leanOf` made of them. */
export function turningBy(card, [x, y, z, w]) {
  const lean = Math.asin(clamp(2 * (x * y + z * w), -1, 1));
  return { heading: 2 * Math.atan2(y, w), turn: ((lean * 180) / Math.PI / card.lean) * (card.speed / card.radius) };
}
