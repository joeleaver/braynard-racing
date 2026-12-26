// The rules of items worked out without a race: the draw, the button, what hits what, and where sacks stand. Those of
// what chases a kart, a Honk and the mud on a screen are tests/chase_rules.ts.
import { BUNCH, CARROT, CARTON, CRATE, EGG, BALE, HONK, ICE, ITEMS, MUD, NEST, PIE, ROCKET, RULES, TOMATO, countOf, drawn, oneOf, weightsAt } from "../data/items";
import { bounced, clearAhead, fromBehind, laneForSack, nearest, pressed, rivalAsks, sharedOut, spinFrom, touches } from "../systems/item_rules";
import { rowsOf, sacksOf } from "../systems/course_sacks";
import { trackLine } from "../systems/course_line";
import { ENOUGH, LET_GO, overHeld } from "./holding";

const DT = 1 / 60;
const close = (got, want, within) => expect(Math.abs(got - want)).toBeLessThanOrEqual(within);

test("the draw gives defence in front, attack in the middle and carrots at the back", () => {
  const most = (behind) => { const w = weightsAt(behind); return w.indexOf(Math.max(...w)) + 1; };
  expect(most(0)).toBe(EGG);
  expect(most(30)).toBe(ROCKET);
  expect(most(200)).toBe(BUNCH);
  // Whoever leads gets nothing to throw at a kart ahead, and the last gets nothing to guard their back.
  for (const item of [TOMATO, CRATE, PIE, NEST]) expect(weightsAt(0)[item - 1]).toBe(0);
  for (const item of [EGG, CARTON, BALE, MUD, ICE]) expect(weightsAt(200)[item - 1]).toBe(0);
  // Out in front of the first column and past the last, the ends' own weights.
  expect(weightsAt(-5)).toEqual(ITEMS.map((i) => i.weights[0]));
  expect(weightsAt(5000)).toEqual(ITEMS.map((i) => i.weights[3]));
  // Half way between two columns, half way between their weights.
  close(weightsAt(15)[0], (ITEMS[0].weights[0] + ITEMS[0].weights[1]) / 2, 1e-9);
});

test("each item is drawn as often as its weight says, and one that weighs nothing never", () => {
  for (const behind of [0, 60, 200]) {
    const count = ITEMS.map(() => 0), n = 10000;
    for (let i = 0; i < n; i++) count[drawn(behind, i / n) - 1]++;
    const weights = weightsAt(behind), sum = weights.reduce((a, b) => a + b, 0);
    count.forEach((c, i) => close(c / n, weights[i] / sum, 0.001));
  }
  // The very end of the range is still an item that can be drawn there.
  expect(drawn(200, 1)).toBe(NEST);
  expect(drawn(0, 1)).toBe(HONK);
});

/** Presses the button by `asks`, a tick each, and says at which ticks the item was used and trailed. */
function played(item, asks) {
  let held = 0;
  const used = [], trailed = [];
  asks.forEach((ask, i) => {
    const p = pressed({ item, ask, held }, DT);
    held = p.held;
    if (p.uses) used.push(i);
    if (p.trails) trailed.push(i);
  });
  return { used, trailed };
}
const down = (n) => Array(n).fill(true), off = (n) => Array(n).fill(false);

test("a carton is three eggs, a bunch three carrots and a crate three tomatoes; the rest are one of themselves", () => {
  expect([CARTON, BUNCH, CRATE].map((n) => [oneOf(n), countOf(n)])).toEqual([[EGG, 3], [CARROT, 3], [TOMATO, 3]]);
  for (const n of [EGG, ROCKET, CARROT, MUD, BALE, ICE, HONK, TOMATO, PIE, NEST]) expect([oneOf(n), countOf(n)]).toEqual([n, 1]);
  expect(ITEMS.map((i) => i.id)[NEST - 1]).toBe("nest");
});

test("a tap uses an item once; an egg, a carrot or a bale held trails until the button is let go", () => {
  for (const item of [EGG, CARROT, BALE]) {
    expect(played(item, [...down(3), ...off(3)])).toEqual({ used: [3], trailed: [] });
    const long = played(item, [...down(40), ...off(3)]);
    expect(long.used).toEqual([40]);
    close(long.trailed[0], RULES.hold * 60, 1);
    expect(long.trailed[long.trailed.length - 1]).toBe(39);
  }
  // The others go as the button goes down, once however long it is held.
  for (const item of [ROCKET, MUD, CARTON, BUNCH, CRATE, ICE, HONK, TOMATO, PIE, NEST]) expect(played(item, [...down(40), ...off(3)])).toEqual({ used: [0], trailed: [] });
});

test("a button already down when an item lands does nothing until it is let go and pressed again", () => {
  let held = 0;
  for (let i = 0; i < 5; i++) held = pressed({ item: 0, ask: true, held }, DT).held;
  for (let i = 0; i < 5; i++) {
    const p = pressed({ item: ROCKET, ask: true, held }, DT);
    held = p.held;
    expect(p.uses).toBe(false);
  }
  const up = pressed({ item: ROCKET, ask: false, held }, DT);
  expect(up.uses).toBe(false);
  expect(pressed({ item: ROCKET, ask: true, held: up.held }, DT).uses).toBe(true);
});

// Standing on the road: a kart's place is where it meets it.
const KART = { at: [0, 0, 0], forward: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] };

test("a thing hits the kart it touches, not one beside it or one hopping over it", () => {
  expect(touches([0, 0.2, 0], 0.25, KART)).toBe(true);
  expect(touches([0, 0.2, 1.0], 0.25, KART)).toBe(true);
  expect(touches([0, 0.2, 1.3], 0.25, KART)).toBe(false);
  expect(touches([0.9, 0.2, 0], 0.25, KART)).toBe(false);
  // An egg on the road: a bump doesn't clear it, a drift's hop does (measured at 0.25 m). A rocket runs too high for that.
  expect(touches([0, 0, 0], 0.25, { ...KART, at: [0, 0.07, 0] })).toBe(true);
  expect(touches([0, 0, 0], 0.25, { ...KART, at: [0, 0.2, 0] })).toBe(false);
  expect(touches([0, 0.4, 0], 0.25, { ...KART, at: [0, 0.25, 0] })).toBe(true);
  // Going 30 m in a tick, right through it.
  expect(touches([0, 0.4, -15], 0.25, KART)).toBe(false);
  expect(touches([0, 0.4, -15], 0.25, KART, [0, 0, -30])).toBe(true);
  expect(fromBehind([0, 0.4, 2], KART)).toBe(true);
  expect(fromBehind([0, 0.4, -2], KART)).toBe(false);
});

test("a rocket comes off a wall as fast as it met it, and never goes on into it", () => {
  const [x, z] = bounced([3, -4], [-1, 0, 0]);
  close(x, -3, 1e-9);
  close(z, -4, 1e-9);
  // Leaving the wall already, and a wall that leans, which is met as if it stood straight.
  expect(bounced([-3, -4], [-1, 0, 0])).toEqual([-3, -4]);
  const leaned = bounced([3, 0], [-0.8, 0.6, 0]);
  close(Math.hypot(...leaned), 3, 1e-9);
  expect(leaned[0]).toBeLessThan(0);
});

test("a spin goes round once, quickest at first, and ends where it began", () => {
  close(spinFrom(RULES.spin), 0, 1e-9);
  close(spinFrom(0), 2 * Math.PI, 1e-9);
  close(spinFrom(-DT), 2 * Math.PI, 1e-9);
  // More than half way round by half time.
  expect(spinFrom(RULES.spin / 2)).toBeGreaterThan(Math.PI * 1.2);
});

test("a rival holds an egg against a follower, drops it under its nose, and aims rockets", () => {
  const it = { had: 5, held: 0, wait: 1, others: [], place: 4, fast: false };
  // Not before it has thought about it.
  expect(rivalAsks({ ...it, item: EGG, had: 0.5, place: 1 }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: EGG, place: 1 }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: EGG }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: EGG, held: 1, others: [[-12, 0]] }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: EGG, held: 1, others: [[-6, 0]] }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: ROCKET, others: [[20, 0.5]] })).toEqual({ ask: true, back: false });
  expect(rivalAsks({ ...it, item: ROCKET, others: [[20, 6]] }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: ROCKET, others: [[-6, 0]] })).toEqual({ ask: true, back: true });
  expect(rivalAsks({ ...it, item: CARROT, fast: true }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: CARROT }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: MUD, others: [[-10, 1]] }).ask).toBe(true);
  // Nothing is kept for ever, whoever is about.
  for (const item of [EGG, ROCKET, CARROT, MUD]) expect(rivalAsks({ ...it, item, had: 13 }).ask).toBe(true);
});

test("a rival uses the rest of the items as a player would", () => {
  const it = { had: 5, held: 0, wait: 1, others: [], place: 4, fast: false };
  // Three eggs trail by themselves: one is dropped when a kart is close behind.
  expect(rivalAsks({ ...it, item: CARTON }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: CARTON, others: [[-6, 1]] }).ask).toBe(true);
  // With nobody about they aren't sat on either: three go in the time one would.
  expect(rivalAsks({ ...it, item: CARTON, had: 9 }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: EGG, held: 1, had: 9, place: 1 }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: CRATE, had: 4.5 }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: TOMATO, had: 4.5 }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: BUNCH, fast: true }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: BUNCH, had: 3 }).ask).toBe(false);
  // A bale is held in front, against a follower and against what chases it, and not let go under its nose.
  expect(rivalAsks({ ...it, item: BALE }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: BALE, place: 1 }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: BALE, held: 3, others: [[-6, 0]] }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: BALE, held: 3, had: 25 }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: BALE, held: 3, had: 25, chased: { kind: NEST, in: 1 } }).ask).toBe(true);
  // An egg stays up against a tomato, though somebody is close behind.
  expect(rivalAsks({ ...it, item: EGG, held: 1, others: [[-6, 0]], chased: { kind: TOMATO, in: 1 } }).ask).toBe(true);
  // A Honk waits for the last moment, and for a kart alongside; the leader keeps it for a nest.
  expect(rivalAsks({ ...it, item: HONK, chased: { kind: NEST, in: 2 } }).ask).toBe(false);
  expect(rivalAsks({ ...it, item: HONK, chased: { kind: NEST, in: 0.3 } }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: HONK, others: [[1, 2]] }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: HONK, others: [[1, 2]], place: 1 }).ask).toBe(false);
  for (const item of [TOMATO, CRATE, PIE]) {
    expect(rivalAsks({ ...it, item, others: [[30, 4]] })).toEqual({ ask: true, back: false });
    expect(rivalAsks({ ...it, item, had: 3, others: [[-10, 0]] }).ask).toBe(false);
  }
  expect(rivalAsks({ ...it, item: ICE, others: [[-10, 1]] }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: NEST }).ask).toBe(true);
  expect(rivalAsks({ ...it, item: NEST, place: 1 }).ask).toBe(false);
  // Nothing is kept for ever, leading or not.
  for (let item = 1; item <= ITEMS.length; item++) for (const place of [1, 4]) {
    const kept = rivalAsks({ ...it, item, place, had: 25 }).ask;
    expect(kept).toBe(true);
  }
});

test("every racer sees a clear straight for a boost, and none does in a corner or a drift", () => {
  // Every racer's own share of its top speed on a straight, from the least to the most (tests/items.ts checks them).
  for (const pace of [0.9, 0.93, 0.95, 0.96, 0.97]) {
    const flatOut = { topSpeed: 21, pace, wanted: 21 * pace, drifting: false };
    expect(clearAhead(flatOut)).toBe(true);
    expect(clearAhead({ ...flatOut, wanted: 21 * pace * 0.9 })).toBe(false);
    // A drift aims a tenth higher, in the middle of a corner.
    expect(clearAhead({ ...flatOut, wanted: 21 * pace * 1.1, drifting: true })).toBe(false);
  }
});

const kartAt = (x, more = {}) => ({ at: [x, 0, 0], on: true, row: 0, ...more });

test("the nearest kart is the one a thing meets, and the first of two as near", () => {
  const all = () => true;
  expect(nearest([0, 0, 0], [kartAt(0.8), kartAt(-0.3), kartAt(0.5)], all)).toBe(1);
  expect(nearest([0, 0, 0], [kartAt(0.8), kartAt(-0.3), kartAt(0.5)], (k, i) => i !== 1)).toBe(2);
  expect(nearest([0, 0, 0], [kartAt(0.5), kartAt(-0.5)], all)).toBe(0);
  expect(nearest([0, 0, 0], [kartAt(0.5)], () => false)).toBe(-1);
});

test("a sack goes to the nearest kart, and a kart takes one of a row until it has driven off", () => {
  const row = [0, 1.85, 3.7].map((x) => ({ at: [x, 0, 0], row: 1, there: true }));
  // Between two, it takes the nearer; and not the other on a later tick, until it has been away.
  expect(sharedOut(row, [kartAt(1)])).toEqual({ taken: [[1, 0]], rows: [1] });
  expect(sharedOut(row, [kartAt(0.9, { row: 1 })])).toEqual({ taken: [], rows: [1] });
  expect(sharedOut(row, [{ ...kartAt(0, { row: 1 }), at: [0, 0, 5] }]).rows).toEqual([0]);
  // Another row's is there for it.
  expect(sharedOut([{ ...row[0], row: 2 }], [kartAt(0, { row: 1 })])).toEqual({ taken: [[0, 0]], rows: [2] });
  // Two karts on one: the nearer, whatever their order, and the other gets its own neighbour if it reaches it.
  expect(sharedOut(row.slice(0, 1), [kartAt(0.6), kartAt(-0.2)]).taken).toEqual([[0, 1]]);
  expect(sharedOut(row, [kartAt(0.92), kartAt(0.2)]).taken).toEqual([[0, 1], [1, 0]]);
  expect(sharedOut(row.slice(0, 1), [kartAt(0.5), kartAt(-0.5)]).taken).toEqual([[0, 0]]);
  // Not one that is gone, too high over it, or a kart out of the race.
  expect(sharedOut([{ ...row[0], there: false }], [kartAt(0)]).taken).toEqual([]);
  expect(sharedOut(row, [{ ...kartAt(0), at: [0, 2, 0] }]).taken).toEqual([]);
  expect(sharedOut(row, [kartAt(0, { on: false })]).taken).toEqual([]);
});

/** A line round a stadium: two straights `long` metres long joined by half circles of `radius`. */
function stadium(long, radius, half = 4) {
  const bend = Math.PI * radius, length = 2 * (long + bend);
  const at = (t) => {
    const d = (((t * length) % length) + length) % length;
    if (d < long) return [d, 0, 0];
    if (d < long + bend) { const a = (d - long) / radius; return [long + radius * Math.sin(a), 0, radius * (1 - Math.cos(a))]; }
    if (d < 2 * long + bend) return [long - (d - long - bend), 0, 2 * radius];
    const a = (d - 2 * long - bend) / radius;
    return [-radius * Math.sin(a), 0, radius * (1 + Math.cos(a))];
  };
  return trackLine({ length, at }, half);
}

test("rows of sacks stand on straight road all round a loop, clear of its start, whole and part rows by turns", () => {
  const line = stadium(400, 25), course = { start: 50, closed: true };
  const rows = rowsOf(line, course);
  expect(rows.length).toBeGreaterThanOrEqual(3);
  rows.forEach(({ d }) => {
    const after = (d - course.start + line.length) % line.length;
    expect(after).toBeGreaterThanOrEqual(100);
    expect(line.length - after).toBeGreaterThanOrEqual(60);
  });
  expect(rows[0].side).toBe(0);
  // Every corner of this one is a right-hander, so its part rows are on the right.
  rows.filter((r) => r.side !== 0).forEach((r) => expect(r.side).toBe(1));
  sacksOf(line, course).forEach(({ at }) => {
    const { off } = line.closest(at);
    expect(off).toBeLessThanOrEqual(line.halfAt(0) - 1);
  });
  // The same every time, on every machine.
  expect(rowsOf(line, course)).toEqual(rows);
});

test("a course's own rows stand where it says", () => {
  const line = stadium(400, 25);
  const own = rowsOf(line, { start: 50, closed: true, sacks: [{ d: 120 }, { d: 300, side: -1 }] });
  expect(own).toEqual([{ d: 120, side: 0 }, { d: 300, side: -1 }]);
  const sacks = sacksOf(line, { start: 50, closed: true, sacks: [{ d: 120 }, { d: 300, side: -1 }] });
  expect(sacks.filter((s) => s.row === 0).length).toBe(4);
  expect(sacks.filter((s) => s.row === 1).length).toBe(2);
  sacks.filter((s) => s.row === 1).forEach(({ at }) => expect(line.closest(at).offset).toBeLessThan(0));
});

test("a rival goes for the nearest sack of the next row it can reach", () => {
  const row = [-1.85, 0, 1.85].map((lane) => ({ d: 100, lane }));
  const next = [{ d: 130, lane: -1 }];
  expect(laneForSack([...row, ...next], 70, 1.5, Infinity)).toBe(1.85);
  expect(laneForSack([...row, ...next], 70, -0.4, Infinity)).toBe(0);
  // One is gone: the nearest of the rest. The whole row: the one behind it.
  expect(laneForSack(row.slice(0, 2), 70, 1.5, Infinity)).toBe(0);
  expect(laneForSack(next, 90, 0, Infinity)).toBe(-1);
  // Too far ahead, behind it, or too far over for the road left.
  expect(laneForSack(row, 40, 0, Infinity)).toBe(null);
  expect(laneForSack(row, 101, 0, Infinity)).toBe(null);
  expect(laneForSack([{ d: 100, lane: 5 }], 95, -1, Infinity)).toBe(null);
  // Round a loop's end.
  expect(laneForSack([{ d: 10, lane: 1 }], 980, 0, 1000)).toBe(1);
});

/** A rival that trails a bale by the rule `asks` until it lets go, or for a minute, with something after it between the times `from` and `to`: { had (when it let go), over (how long it kept it for no reason) }. */
function trailing(asks, from = Infinity, to = Infinity) {
  const it = { item: BALE, held: 1, wait: 1, others: [], place: 1, fast: false };
  const look = overHeld();
  let had = 0, over = 0;
  while (had < 60) {
    const chased = had >= from && had < to ? { kind: NEST, in: 2 } : null;
    over = Math.max(over, look({ item: BALE, had, chaser: chased === null ? 0 : NEST, dt: DT }));
    if (had > 1 && !asks({ ...it, had, chased }).ask) break;
    had += DT;
  }
  return { had, over };
}

test("a rival lets its bale go after 24 seconds, or once what is after it has gone", () => {
  close(trailing(rivalAsks).had, ENOUGH, 0.1);
  // Something comes just before it would have let go, and passes later: the bale goes then, and at no fault.
  const kept = trailing(rivalAsks, 23, 31);
  close(kept.had, 31, 0.1);
  expect(kept.over).toBeLessThan(0.1);
  // Come and gone long before, it changes nothing.
  close(trailing(rivalAsks, 5, 9).had, ENOUGH, 0.1);
});

test("the watch on the rivals catches one that keeps a bale for no reason", () => {
  // One that never lets go, with nothing after it; and one that keeps on long after the danger has passed.
  const never = () => ({ ask: true, back: false });
  expect(trailing(never).over).toBeGreaterThan(LET_GO);
  expect(trailing(never, 23, 31).over).toBeGreaterThan(LET_GO);
  // Kept only for what it is of use against: an egg stops a tomato, and nothing makes a rocket worth keeping.
  const over = (item, chaser) => overHeld()({ item, had: ENOUGH + 5, chaser, dt: DT });
  expect([over(EGG, TOMATO), over(EGG, NEST), over(HONK, NEST), over(ROCKET, NEST), over(0, 0)]).toEqual([0, 5, 0, 5, 0]);
});
