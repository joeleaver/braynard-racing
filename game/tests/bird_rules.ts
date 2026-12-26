// The rules of the birds in the sky (systems/bird_rules.ts), without a game: when they are out, and that they fly on,
// never jump, and lean the way they turn. The same in a running game is tests/birds.ts.
import { GONE, crossAt, crossingAt, facing, heightAt, isOut, leanOf, sizeAt, soar, startSoaring, turningBy } from "../systems/bird_rules";

const HAWK = { flies: "circles", height: 42, speed: 9, far: 850, fade: 200, radius: 42, wander: 55, lean: 26, phase: 0.1, after: 0.5, before: 0.75, wet: false };
const GEESE = { ...HAWK, flies: "crosses", height: 38, speed: 13, every: 170, first: 38, aside: 60 };
const DT = 1 / 60;
const sky = (hour, falls = "") => ({ hour, sunrise: 6, sunset: 20, air: { falls } });
const from = (bird) => Math.hypot(bird.x, bird.z);
/** Flies `bird` for `seconds`, telling `each` of every step. */
function fly(bird, card, seconds, out, clock = 0, each = (_was, _is, _clock) => {}) {
  for (let i = 0; i < seconds * 60; i++) {
    const is = soar(bird, card, (clock += DT), out, DT);
    each(bird, is, clock);
    bird = is;
  }
  return bird;
}

test("birds are out by day and in the dry, from after sunrise until before sunset", () => {
  expect([0, 6.4, 6.6, 13, 19.2, 19.3, 23].map((h) => isOut(HAWK, sky(h)))).toEqual([false, false, true, true, true, false, false]);
  expect(["rain", "snow"].map((falls) => isOut(HAWK, sky(13, falls)))).toEqual([false, false]);
  expect([13, 23].map((h) => isOut({ ...HAWK, wet: true }, sky(h, "rain")))).toEqual([true, false]);
  expect(isOut(HAWK, sky(-1))).toBe(true);
});

test("a bird grows from nothing as it comes, and is its full size near home", () => {
  expect([0, 650, 850, 2000].map((away) => sizeAt(HAWK, away))).toEqual([1, 1, GONE, GONE]);
  expect(sizeAt(HAWK, 750)).toBeCloseTo(0.5, 5);
});

test("a soaring bird keeps to its circle, turning left and leaning into it", () => {
  let least = 1e9, most = 0, lean = 0, n = 0;
  const seen = (_, is, clock) => {
    const p = HAWK.phase * Math.PI * 2;
    const d = Math.hypot(is.x - HAWK.wander * Math.sin(clock * 0.021 + p), is.z - HAWK.wander * Math.sin(clock * 0.0137 + 2 * p + 1));
    least = Math.min(least, d); most = Math.max(most, d); lean += leanOf(HAWK, is.turn); n++;
  };
  fly(startSoaring(HAWK, 0, true), HAWK, 300, true, 0, seen);
  expect(least).toBeGreaterThan(HAWK.radius * 0.6);
  expect(most).toBeLessThan(HAWK.radius * 1.4);
  expect((lean / n) * (180 / Math.PI)).toBeGreaterThan(HAWK.lean * 0.7);
});

test("told to go it flies out of sight and waits there, and comes back when it may, without a jump", () => {
  let step = 0, turned = 0;
  const seen = (was, is) => {
    step = Math.max(step, Math.hypot(is.x - was.x, is.z - was.z));
    turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(is.heading - was.heading), Math.cos(is.heading - was.heading))));
  };
  const there = fly(startSoaring(HAWK, 0, true), HAWK, 20, true, 0, seen);
  const gone = fly(there, HAWK, 120, false, 20, seen);
  expect(from(gone)).toBeGreaterThan(HAWK.far - 1);
  expect(sizeAt(HAWK, from(gone))).toBe(GONE);
  expect(fly(gone, HAWK, 30, false, 140, seen)).toEqual({ ...gone, turn: 0 });
  const back = fly({ ...gone, turn: 0 }, HAWK, 150, true, 170, seen);
  expect(from(back)).toBeLessThan(HAWK.radius * 1.4 + HAWK.wander * 1.5);
  // Never faster than it can fly (9 m/s, 1.8 times that in a hurry), never round quicker than it can turn.
  expect(step).toBeLessThan(9 * 1.8 * DT + 1e-6);
  expect(turned).toBeLessThan((9 / 42) * 1.6 * DT + 1e-6);
  expect(heightAt(HAWK, 0, 850)).toBeGreaterThan(heightAt(HAWK, 0, 0) + 30);
});

test("a bird that starts when it may not be out starts out of sight", () => {
  const bird = startSoaring(HAWK, 0, false);
  expect(sizeAt(HAWK, from(bird))).toBe(GONE);
  expect(from(startSoaring(HAWK, 0, true))).toBeLessThan(200);
});

test("a flock comes from out of sight, passes near its home, and goes out of sight", () => {
  const long = (2 * GEESE.far) / GEESE.speed;
  for (let crossing = 0; crossing < 40; crossing++) {
    expect(sizeAt(GEESE, crossAt(GEESE, crossing, 0).away)).toBe(GONE);
    expect(sizeAt(GEESE, crossAt(GEESE, crossing, long - 0.01).away)).toBeLessThan(0.01);
    expect(crossAt(GEESE, crossing, long + 0.01)).toBe(null);
    const over = crossAt(GEESE, crossing, long / 2);
    expect(Math.hypot(over.x, over.z)).toBeLessThan(GEESE.aside + GEESE.far * 0.12 + 1);
    expect(over).toEqual(crossAt(GEESE, crossing, long / 2));
  }
  const ways = new Set([...Array(12).keys()].map((n) => Math.round(crossAt(GEESE, n, long / 2).heading * 10)));
  expect(ways.size).toBeGreaterThan(6);
});

test("a flock faces the way it goes, all the way over", () => {
  for (const crossing of [0, 1, 2, 3]) for (const since of [5, 40, 65, 90, 125]) {
    const a = crossAt(GEESE, crossing, since), b = crossAt(GEESE, crossing, since + 0.01);
    const way = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    expect(Math.cos(way - a.heading)).toBeGreaterThan(0.999);
  }
});

test("crossings follow each other and never overlap, however often they are asked for", () => {
  expect([0, 169, 171].map((t) => crossingAt(GEESE, t).crossing)).toEqual([0, 0, 1]);
  expect(crossingAt(GEESE, 171).since).toBeCloseTo(1, 5);
  const often = { ...GEESE, every: 10 };
  expect([129, 131].map((t) => crossingAt(often, t).crossing)).toEqual([0, 1]);
});

test("a bird's rotation turns −Z to its heading, and drops the left wing in a left turn", () => {
  const turn = ([x, y, z, w], [a, b, c]) => {
    const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
    return [a + w * t[0] + y * t[2] - z * t[1], b + w * t[1] + z * t[0] - x * t[2], c + w * t[2] + x * t[1] - y * t[0]];
  };
  const [x, y, z] = turn(facing(Math.PI / 2, 0), [0, 0, -1]);
  expect(x).toBeCloseTo(-1, 5); expect(y).toBeCloseTo(0, 5); expect(z).toBeCloseTo(0, 5);
  expect(turn(facing(0.7, 0.4), [-1, 0, 0])[1]).toBeLessThan(-0.3);
  expect(leanOf(HAWK, HAWK.speed / HAWK.radius)).toBeCloseTo((26 * Math.PI) / 180, 5);
});

test("which way a bird goes and how fast it turns come back out of its rotation", () => {
  const most = (HAWK.speed / HAWK.radius) * 1.6;
  for (const heading of [-3.1, -1.6, 0, 0.7, 2, Math.PI]) for (const turn of [-most, -0.05, 0, 0.2, most]) {
    const is = turningBy(HAWK, facing(heading, leanOf(HAWK, turn)));
    expect(Math.cos(is.heading - heading)).toBeCloseTo(1, 6);
    expect(is.turn).toBeCloseTo(turn, 6);
  }
});
