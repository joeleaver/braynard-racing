// The rules of how racers live while they drive (systems/racer_rules.ts), without a game: how far they steer, who passed
// whom, and which reaction plays. The same in a running game is tests/racer_life.ts.
import { NOTHING, PASS, PASSED, PAST, SPIN, cutShort, lead, passesFor, reacts, sideOf, turnFor, wasPut } from "../systems/racer_rules";

const NORTH = [0, -1];
/** A kart going north at x, `along` metres up the road. */
const kart = (who, x, along, more = {}) => ({ who, at: [x, 0, -along], way: NORTH, speed: 15, spinning: false, out: false, ...more });
/** What the karts of `ticks` (a list of karts for each tick) make of each other: [tick, kart, kind] each time. */
function play(ticks) {
  const marks = ticks[0].map(() => ({ front: 0, back: 0 })), out = [];
  ticks.forEach((karts, t) => karts.forEach((_, me) => {
    marks[me] = passesFor(karts, me, marks[me].front, marks[me].back);
    for (const { kind } of marks[me].passes) out.push([t, me, kind]);
  }));
  return out;
}
const kinds = (played) => played.map(([, me, kind]) => [me, kind]);
/** The first goes from 6 m behind the second to 6 m ahead, 3 m to its left. */
const overtake = (mine = {}, its = {}) => play([...Array(49).keys()].map((t) => [kart(1, 0, 4 + t / 4, mine), kart(2, 3, 10, { speed: 5, ...its })]));

test("the wheel follows the stick, further in a drift, and is let go in a spin", () => {
  expect([turnFor(-1, 0, false), turnFor(0, 0, false), turnFor(0.5, 0, false)]).toEqual([-1, 0, 0.5]);
  // Drifting right: held tight, not at all, and steered against.
  expect([turnFor(1, 1, false), turnFor(0, 1, false), turnFor(-1, 1, false)]).toEqual([2, 1.5, 1]);
  expect([turnFor(-1, -1, false), turnFor(1, -1, false)]).toEqual([-2, -1]);
  expect(turnFor(1, 1, true)).toBe(0);
});

test("a pass is getting clear of a kart that was clearly ahead, once, and both know it on the same tick", () => {
  const both = overtake();
  expect(kinds(both)).toEqual([[0, PASS], [1, PASSED]]);
  expect(both[0][0]).toBe(both[1][0]);
  expect(4 + both[0][0] / 4).toBe(10 + PAST);
});

test("karts that trade a metre side by side don't pass each other", () => {
  expect(play([...Array(200).keys()].map((t) => [kart(1, 0, 10 + 1.4 * Math.sin(t / 9)), kart(2, 3, 10)]))).toEqual([]);
});

test("nobody passes a kart coming the other way, far aside, on a bridge above, parked, or in a spin of their own", () => {
  for (const its of [{ way: [0, 1], speed: 15 }, { at: [12, 0, -10] }, { at: [3, 5, -10] }, { out: true }]) expect(overtake({}, its)).toEqual([]);
  expect(overtake({ spinning: true, speed: 15 }, { speed: 5 })).toEqual([]);
  expect([wasPut([0, 0, 0], [0, 0, -40]), wasPut([0, 0, 0], [0, 0, -0.5])]).toEqual([true, false]);
});

test("a kart that spins or stands still is passed whichever way it faces", () => {
  expect(kinds(overtake({}, { spinning: true, way: [0, 1] }))).toEqual([[0, PASS], [1, PASSED]]);
  expect(kinds(overtake({}, { speed: 0, way: [1, 0] }))).toEqual([[0, PASS], [1, PASSED]]);
});

test("who went by in a spin, far aside or while they were gone passed nobody, and the next real pass counts", () => {
  const its = kart(2, 3, 10, { speed: 5 });
  const by = (from, to, mine = {}, theirs = its) => [...Array(49).keys()].map((t) => [kart(1, 0, from + ((to - from) * t) / 48, mine), theirs]);
  // Past in a spin; then the other gets by, and that one is a pass.
  expect(kinds(play([...by(4, 16, { spinning: true }), ...by(16, 4)]))).toEqual([[0, PASSED], [1, PASS]]);
  // Round it far aside, back in on the other side of it.
  expect(play([...by(4, 7), ...by(7, 13, { at: [-20, 0, -10] }), ...by(13, 16)])).toEqual([]);
  // The other is gone for a while: what was remembered of it goes too.
  expect(passesFor([kart(1, 0, 4)], 0, 1 << 2, 0)).toEqual({ passes: [], front: 0, back: 0 });
});

test("two level karts of one speed don't pass each other by one turning away", () => {
  for (const aside of [2, 3, 4, 5, 6.5]) for (const way of [-1, 1]) {
    let a = [0, 0, 0], b = [way * aside, 0, 0];
    const ticks = [...Array(90).keys()].map((t) => {
      // Half a radian of turn in half a second, away from the other, then held.
      const turn = -way * Math.min(0.5, t / 60), wayA = [Math.sin(turn), -Math.cos(turn)];
      a = [a[0] + wayA[0] / 4, 0, a[2] + wayA[1] / 4];
      b = [b[0], 0, b[2] - 1 / 4];
      return [kart(1, 0, 0, { at: a, way: wayA }), kart(2, 0, 0, { at: b })];
    });
    expect(play(ticks)).toEqual([]);
  }
});

test("in a bend the one who gets ahead round it is the one who passed, once, wherever they started", () => {
  /** Round a bend to the right, on circles 4 m apart: speeds in m/s, the first `behind` metres back. */
  const bend = (radius, inner, outer, first, behind) => play([...Array(420).keys()].map((t) => {
    const on = (who, r, speed, back) => {
      const turn = (speed * t) / 60 / r - back / r;
      return kart(who, 0, 0, { at: [-r * Math.cos(turn), 0, -r * Math.sin(turn)], way: [Math.sin(turn), -Math.cos(turn)], speed });
    };
    return [on(1, radius - 2, inner, first === 0 ? behind : 0), on(2, radius + 2, outer, first === 1 ? behind : 0)];
  }));
  for (const behind of [5, 5.35, 5.8]) {
    for (const [radius, inner, outer] of [[40, 20, 20], [40, 22, 20], [100, 22, 20]]) expect(kinds(bend(radius, inner, outer, 0, behind))).toEqual([[0, PASS], [1, PASSED]]);
    // The outer one is quicker, yet loses ground: round this bend the inner one is quicker still.
    expect(kinds(bend(25, 20, 22, 0, behind))).toEqual([[0, PASS], [1, PASSED]]);
    expect(kinds(bend(40, 15, 22, 1, behind))).toEqual([[0, PASSED], [1, PASS]]);
  }
});

test("of two passed at once the nearer comes first, and all are remembered", () => {
  const now = passesFor([kart(1, 0, 12), kart(2, 6, 10), kart(3, -2, 10)], 0, (1 << 2) | (1 << 3), 0);
  expect(now.passes.map((p) => p.other)).toEqual([2, 1]);
  expect([now.front, now.back]).toEqual([0, (1 << 2) | (1 << 3)]);
});

test("the side is the one the other kart is on", () => {
  expect([sideOf(kart(1, 0, 0), kart(2, 3, 0)), sideOf(kart(1, 0, 0), kart(2, -3, 0))]).toEqual([1, -1]);
  expect(sideOf(kart(1, 0, 0, { way: [1, 0] }), kart(2, 0, -3))).toBe(1);
  expect(lead(kart(1, 0, 0), kart(2, 3, 5))).toBe(5);
});

test("a spin always wins; a pass waits for quiet and for another racer", () => {
  const calm = { reaction: NOTHING, quiet: 0, about: 4, aboutFor: 0 };
  expect(reacts({ reaction: PASS, quiet: 3, about: 4, aboutFor: 5 }, SPIN, 0)).toBe(true);
  expect(reacts(calm, PASS, 4)).toBe(true);
  expect(reacts({ ...calm, reaction: SPIN }, PASSED, 5)).toBe(false);
  expect(reacts({ ...calm, quiet: 0.1 }, PASS, 5)).toBe(false);
  expect(reacts({ ...calm, aboutFor: 1 }, PASSED, 4)).toBe(false);
  expect(reacts({ ...calm, aboutFor: 1 }, PASSED, 5)).toBe(true);
});

test("a spin that runs down is not cut short, and one ended with time left is", () => {
  const dt = 1 / 60;
  expect([0.5, 2 * dt, dt, 0].map((was) => cutShort(was, Math.max(0, was - dt), dt))).toEqual([false, false, false, false]);
  expect(cutShort(0.5, 0, dt)).toBe(true);
});
