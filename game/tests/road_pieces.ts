// How a road is cut into pieces (systems/curves.ts): wherever a cut lands beside one of the author's points, no
// piece starts or ends on two points nearly at one place, none folds, and pieces that meet share one point exactly.
import { SHORTEST, apart, bezier, carriesOn, cutsOf, measure, opening, piece, roundStep, stepped, stretchesOf, taperPaint } from "../systems/curves";

const minus = (a, b) => a.map((v, i) => v - b[i]);
const far = (a, b) => Math.hypot(...minus(a, b));
const spansOf = (points) => measure({ points }).spans;

/** The tightest bend's radius in a span, in metres. */
function tightest(c) {
  let least = Infinity;
  for (let i = 0; i <= 32; i++) {
    const u = i / 32, v = 1 - u;
    const [a, b, d] = [minus(c[1], c[0]), minus(c[2], c[1]), minus(c[3], c[2])];
    const way = a.map((_, k) => 3 * (v * v * a[k] + 2 * u * v * b[k] + u * u * d[k]));
    const turn = a.map((_, k) => 6 * (v * (b[k] - a[k]) + u * (d[k] - b[k])));
    const cross = Math.hypot(way[1] * turn[2] - way[2] * turn[1], way[2] * turn[0] - way[0] * turn[2], way[0] * turn[1] - way[1] * turn[0]);
    least = Math.min(least, Math.hypot(...way) ** 3 / Math.max(cross, 1e-12));
  }
  return least;
}

/** How far a point is from the line some spans draw, in metres: the nearest of a few places along each, then closer. */
function offLine(spans) {
  return (p) => Math.min(...spans.map((c) => {
    let best = 0, least = Infinity;
    for (let i = 0; i <= 16; i++) { const d = far(bezier(c, i / 16), p); if (d < least) { least = d; best = i / 16; } }
    for (let step = 1 / 32; step > 1e-6; step /= 2) for (const u of [best - step, best + step]) {
      if (u < 0 || u > 1) continue;
      const d = far(bezier(c, u), p);
      if (d < least) { least = d; best = u; }
    }
    return least;
  }));
}

// A road like the Lane's far end: points about 10 m apart on a hillside, at odd millimetres, round a 60 m bend.
const round = (v) => Math.round(v * 1000) / 1000;
const LANE = { closed: false, points: [...Array(12).keys()].map((i) => {
  const a = i / 6, h = 60 / 18;
  const way = [Math.cos(a) * h, -0.05 * h, Math.sin(a) * h].map(round);
  return { position: [-658.352 + Math.sin(a) * 60, 52.303 - i * 0.5, 1060.248 - Math.cos(a) * 60].map(round), handle_in: way.map((v) => -v), handle_out: way };
}) };
const m = measure(LANE);
/** How far along the author's point `k` stands. */
const at = (k) => m.lengths[k * 32 - 1];

// Beside the point: on it, a hair off it, the 7.4 cm that lost the Lane's end (2026-12-23), and either side of the limit.
const BESIDE = [0, 0.0005, 0.0011, 0.01, 0.0743, 0.13, SHORTEST - 0.001, SHORTEST + 0.001, 0.6];

/** The road cut in two at `d`, as its builder cuts it. */
function cutAt(d) {
  const before = piece(m, at(2), d), after = piece(m, d, at(9));
  return { before, after };
}

test("a cut beside a point leaves no sliver and no fold, on either side", () => {
  for (const by of BESIDE) for (const side of [-1, 1]) {
    const { before, after } = cutAt(at(5) + side * by);
    for (const points of [before, after]) {
      const spans = spansOf(points);
      expect(Math.min(...spans.map((c) => far(c[0], c[3])))).toBeGreaterThan(SHORTEST - 0.002);
      expect(Math.min(...spans.map(tightest))).toBeGreaterThan(40);
    }
  }
});

test("two pieces meet at one point, heading one way", () => {
  for (const by of BESIDE) for (const side of [-1, 1]) {
    const { before, after } = cutAt(at(5) + side * by), a = before[before.length - 1], b = after[0];
    expect(a.position).toEqual(b.position);
    const [p, q] = [a.handle_out, b.handle_out].map((v) => v.map((x) => x / Math.hypot(...v)));
    expect(far(p, q)).toBeLessThan(0.001);
  }
});

test("a piece still lies on the road's own line", () => {
  const off = offLine([m.spans[4], m.spans[5]]);
  for (const by of [0.0743, SHORTEST - 0.001]) for (const side of [-1, 1]) {
    const { before, after } = cutAt(at(5) + side * by);
    for (const c of [...spansOf(before).slice(-1), ...spansOf(after).slice(0, 1)]) {
      for (const u of [0, 0.1, 0.5, 0.8]) expect(off(bezier(c, u))).toBeLessThan(0.002);
    }
  }
});

test("a piece shorter than the limit is kept, unbent", () => {
  for (const long of [0.02, 0.06, 0.2]) for (const from of [at(5) + 1, at(5) - long / 2]) {
    const points = piece(m, from, from + long);
    expect(Math.abs(far(points[0].position, points[points.length - 1].position) - long)).toBeLessThan(0.001);
    expect(Math.min(...spansOf(points).map(tightest))).toBeGreaterThan(40);
  }
});

test("a corner the author made beside a cut stays", () => {
  const corner = { closed: false, points: [[0, 0, 0], [10, 0, 0], [10, 0, 10]].map((position) => ({ position, handle_in: [0, 0, 0], handle_out: [0, 0, 0] })) };
  const points = piece(measure(corner), 9.9, 20);
  expect(points.length).toBe(3);
  expect(points[1].position).toEqual([10, 0, 0]);
});

test("steps along a road take in a very short rest", () => {
  for (const rest of [0, 0.02, 0.1, SHORTEST + 0.05, 3]) {
    const points = stepped(m, at(3), at(3) + 20 + rest, 4), chords = spansOf(points).map((c) => far(c[0], c[3]));
    expect(Math.min(...chords)).toBeGreaterThan(SHORTEST - 0.002);
    expect(far(points[points.length - 1].position, piece(m, at(3) + 20 + rest, at(9))[0].position)).toBeLessThan(1e-6);
  }
});

/** A road through [position, handle in, handle out] each. */
const road = (...points) => measure({ closed: false, points: points.map(([position, handle_in, handle_out]) => ({ position, handle_in, handle_out })) });
const NONE = [0, 0, 0];
// A straight into a quarter turn of 20 m radius, and one into a span with a short handle and a long one.
const K = 20 * 0.5523;
const INTO_BEND = road([[-20, 0, 0], NONE, [6, 0, 0]], [[0, 0, 0], [-6, 0, 0], [K, 0, 0]], [[20, 0, 20], [0, 0, -K], NONE]);
const UNEVEN = road([[-20, 0, 0], NONE, [6, 0, 0]], [[0, 0, 0], [-3, 0, 0], [3, 0, 0]], [[20, 0, 20], [0, 0, -15], NONE]);

/** The same road from its other end. */
const reversed = ({ spans: all }) => {
  const spans = [...all].reverse().map((c) => [...c].reverse());
  return road(...[...spans, null].map((c, i) => {
    const before = spans[i - 1];
    return [c ? c[0] : before[3], before ? minus(before[2], before[3]) : NONE, c ? minus(c[1], c[0]) : NONE];
  }));
};

for (const [name, r] of [["a 20 m bend", INTO_BEND], ["an uneven one", UNEVEN]]) test("a straight cut just short of " + name + " keeps to the line, from either end", () => {
  const off = offLine(r.spans), back = reversed(r);
  for (const by of [0.02, 0.24]) {
    // The redrawn span is the first of one piece and the last of the other.
    for (const c of [spansOf(piece(r, r.lengths[31] - by, r.total))[0], spansOf(piece(back, 0, back.lengths[31] + by)).pop()]) {
      expect(far(c[0], c[3])).toBeGreaterThan(SHORTEST);
      expect(Math.max(...[0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((u) => off(bezier(c, u))))).toBeLessThan(0.002);
    }
  }
});

test("a point with no handles on a straight gives way too", () => {
  const straight = road([[0, 0, 0], NONE, NONE], [[10, 1, 0], NONE, NONE], [[20, 2, 0], NONE, NONE]);
  for (const [a, b] of [[straight.lengths[31] - 0.1, 20], [2, straight.lengths[31] + 0.1]]) {
    const spans = spansOf(piece(straight, a, b));
    expect(Math.min(...spans.map((c) => far(c[0], c[3])))).toBeGreaterThan(SHORTEST);
    for (const c of spans) for (const u of [0, 0.3, 0.7, 1]) expect(offLine(straight.spans)(bezier(c, u))).toBeLessThan(0.001);
  }
});

test("a turn of over half a degree or so at a point is a corner, a smaller one is not", () => {
  for (const [turn, stays] of [[0.008, false], [0.012, true]]) {
    const way = [Math.cos(turn) * 3, 0, Math.sin(turn) * 3];
    const r = road([[0, 0, 0], NONE, [3, 0, 0]], [[10, 0, 0], [-3, 0, 0], way], [[10 + way[0] * 3, 0, way[2] * 3], way.map((v) => -v), NONE]);
    expect(piece(r, 9.9, 18).some((q) => far(q.position, [10, 0, 0]) < 0.001)).toBe(stays);
  }
});

test("a stretch is never cut within the limit of its ends or of another cut", () => {
  expect(cutsOf(10, 40, [10.06, 20, 39.9])).toEqual([10, 20, 40]);
  expect(cutsOf(10, 40, [30.1, 20, 30, 5, 50])).toEqual([10, 20, 30, 40]);
  expect(cutsOf(10, 10.3, [10.15])).toEqual([10, 10.3]);
});

test("a lane's stretches are long enough and still reach both its ends", () => {
  expect(apart([[0, 1], [0.05, 4], [30, 4]])).toEqual([[0, 1], [SHORTEST, 4], [30, 4]]);
  expect(apart([[0, 1], [29.9, 4], [30, 4]])).toEqual([[0, 1], [30 - SHORTEST, 4], [30, 4]]);
  expect(apart([[0, 1], [10, 4], [30, 4]])).toEqual([[0, 1], [10, 4], [30, 4]]);
  expect(apart([[0, 1], [0, 4], [30, 4]])).toEqual([[0, 4], [30, 4]]);
  expect(apart([[0, 1], [30, 4], [30, 4]])).toEqual([[0, 1], [30, 4]]);
  expect(apart([[0, 1], [0.2, 4], [0.4, 4]])).toEqual([[0, 1], [0.4, 4]]);
});

test("a lane's paint is told the stretches it was built with, one or two", () => {
  expect(taperPaint(apart([[100, 1], [130, 4], [150, 4]]), 100)).toEqual({ taper_w1: [0, 1, 30, 4], taper_w2: [30, 4, 50, 4] });
  // A slip with no full-width part: an off-ramp widens over its whole length, an on-ramp narrows over it.
  expect(taperPaint(apart([[100, 1], [130, 4], [130, 4]]), 100)).toEqual({ taper_w1: [0, 1, 30, 4], taper_w2: [30, 4, 30, 4] });
  expect(taperPaint(apart([[100, 4], [100, 4], [130, 1]]), 100)).toEqual({ taper_w1: [0, 4, 30, 1], taper_w2: [30, 1, 30, 1] });
});

test("a pocket's paint opens where the pocket does, from either end of the road", () => {
  expect(opening(apart([[10, 0], [30, 1], [60, 1]]))).toEqual([10, 30]);
  expect(opening(apart([[10, 0], [10.1, 1], [60, 1]]))).toEqual([10, 10 + SHORTEST]);
  expect(opening(apart([[10, 1], [40, 1], [60, 0]]))).toEqual([60, 40]);
  expect(opening(apart([[10, 1], [59.9, 1], [60, 0]]))).toEqual([60, 60 - SHORTEST]);
  // No room to widen, on an arm toward the junction and on one away from it: open before the lane's start.
  expect(opening(apart([[10, 0], [10, 1], [20, 1]]))).toEqual([8, 9]);
  expect(opening(apart([[10, 1], [20, 1], [20, 0]]))).toEqual([8, 9]);
});

test("a short span after the cut is shared, not run past", () => {
  // The next author's point stands 0.52 m on, so the redrawn span ends half way to it.
  const r = road([[0, 0, 0], NONE, [3, 0, 0]], [[10, 0, 0], [-3, 0, 0], [0.17, 0, 0]], [[10.52, 0, 0], [-0.17, 0, 0], [3, 0, 0]], [[20, 0, 0], [-3, 0, 0], NONE]);
  const spans = spansOf(piece(r, r.lengths[31] - 0.1, r.total));
  expect(spans.length).toBe(3);
  for (const c of spans.slice(0, 2)) expect(far(c[0], c[3])).toBeGreaterThan(SHORTEST);
});

// A closed oval, its length no whole number of dashes: four quarter turns of 40 m with a straight between two pairs.
const Q = 40 * 0.5523;
const OVAL = { closed: true, points: [
  [[0, 0, 0], [-10, 0, 0], [10, 0, 0]], [[30, 0, 0], [-10, 0, 0], [Q, 0, 0]], [[70, 0, 40], [0, 0, -Q], [0, 0, Q]], [[30, 0, 80], [Q, 0, 0], [-10, 0, 0]],
  [[0, 0, 80], [10, 0, 0], [-Q, 0, 0]], [[-40, 0, 40], [0, 0, Q], [0, 0, -Q]],
].map(([position, handle_in, handle_out]) => ({ position, handle_in, handle_out })) };
// (Its last point's handle out and its first's handle in make the turn that closes it.)
OVAL.points[0].handle_in = [-Q, 0, 0];

test("a closed road's pieces meet where it meets itself, at one point and heading one way", () => {
  const o = measure(OVAL), half = o.total / 2;
  const first = piece(o, 0, half), last = piece(o, half, o.total), a = first[0], b = last[last.length - 1];
  expect(o.total).toBeGreaterThan(300);
  expect(far(a.position, b.position)).toBeLessThan(1e-9);
  const way = (v) => v.map((x) => x / Math.hypot(...v));
  expect(far(way(a.handle_out), way(b.handle_in.map((x) => -x)))).toBeLessThan(1e-6);
});

test("a closed road's dashes go a whole number of times round it, an open one's stay as they are", () => {
  for (const total of [464.43, 5, 17.9, 18.1, 1250]) {
    const step = roundStep(total, 12, true), times = total / step;
    expect(Math.abs(times - Math.round(times))).toBeLessThan(1e-9);
    expect(Math.round(times)).toBeGreaterThan(0);
    // Never further off than half a dash period shared among them.
    if (total > 12) expect(Math.abs(step - 12)).toBeLessThan(6 / Math.round(times) + 1e-9);
    expect(roundStep(total, 12, false)).toBe(12);
  }
});

// Pieces from their ends: [0, 40, 100] is one from 0 to 40 and one from 40 to 100.
const run = (...ds) => ds.slice(1).map((d1, i) => ({ d0: ds[i], d1, kind: "road" }));

test("an open road's stretches stop at its junctions, its bridges and its ends", () => {
  const pieces = [...run(0, 40, 90), ...run(110, 200), { d0: 200, d1: 230, kind: "bridge" }, ...run(230, 300, 400)];
  const road = (q) => q.kind !== "bridge";
  expect(stretchesOf(pieces, 400, false, road)).toEqual([{ of: [0, 1], ring: false }, { of: [2], ring: false }, { of: [4, 5], ring: false }]);
  expect(carriesOn(pieces[5], pieces[0], 400, false)).toBe(false);
  expect(stretchesOf([], 400, false)).toEqual([]);
});

test("a closed road with a junction runs on through the place where it meets itself, in one stretch", () => {
  const road = (q) => q.kind !== "bridge";
  // One junction: a single stretch, from its far side round to its near side.
  expect(stretchesOf([...run(0, 40, 90), ...run(110, 250, 400)], 400, true)).toEqual([{ of: [2, 3, 0, 1], ring: false }]);
  // Two: the stretch between them stays its own.
  expect(stretchesOf([...run(0, 90), ...run(110, 250), ...run(270, 400)], 400, true)).toEqual([{ of: [1], ring: false }, { of: [2, 0], ring: false }]);
  // None: the whole ring, its last piece carrying on into its first.
  expect(stretchesOf(run(0, 200, 400), 400, true)).toEqual([{ of: [0, 1], ring: true }]);
  expect(stretchesOf(run(0, 400), 400, true)).toEqual([{ of: [0], ring: true }]);
  // Something at that very place breaks it there: a junction's mouth, or a bridge.
  expect(stretchesOf([...run(12, 200, 388)], 400, true)).toEqual([{ of: [0, 1], ring: false }]);
  expect(stretchesOf([{ d0: 0, d1: 30, kind: "bridge" }, ...run(30, 200, 400)], 400, true, road)).toEqual([{ of: [1, 2], ring: false }]);
});
