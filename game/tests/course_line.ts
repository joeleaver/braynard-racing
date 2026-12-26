// The line of a race over the county's roads (systems/course_line.ts), what is put up along it
// (systems/course_dressing.ts), and the rules read off a course's data (data/courses.ts).
import { LANE, buildGraph } from "../systems/road_graph";
import { courseLine, trackLine, turnOf } from "../systems/course_line";
import { axesOf, headingOf } from "../systems/axes";
import { dressingOf, groundUnder, roadsOff, roomFor } from "../systems/course_dressing";
import { COURSES, courseAt, courseNumber, earned, gridPlace, lapsOf, medalFor, outOfTime, problemWith } from "../data/courses";

/** A straight road from a to b ([x, y, z]), sampled every 10 m. */
function road(a, b) {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 10));
  return { points: [...Array(n + 1).keys()].map((i) => a.map((v, k) => v + ((b[k] - v) * i) / n)), width: 8, speed: LANE };
}
const lanesOf = (roads) => roads.map(() => ({ half: 4, side: 0 }));
const close = (a, b, within) => expect(Math.abs(a - b)).toBeLessThan(within);

// North–south through the middle, and east–west across it (not on a sample of either).
const NS = road([0, 0, 203], [0, 0, -203]);
const EW = road([-203, 0, 3], [203, 0, 3]);
const CROSS = [NS, EW];
const right = () => courseLine(buildGraph(CROSS), lanesOf(CROSS), [[0, 0, 203], [203, 0, 3]]);

test("a course rounds the corner from one road onto another, and says which way", () => {
  const line = right();
  expect(line.closed).toBe(false);
  expect(line.turns.length).toBe(1);
  close(line.turns[0].angle, Math.PI / 2, 0.1);
  // Shorter than the corner driven square, by less than the corner itself.
  expect(line.length).toBeLessThan(403);
  expect(line.length).toBeGreaterThan(385);
  // No sharper anywhere than a kart can follow: 25 degrees in a couple of metres would be a kink.
  for (let d = 2; d < line.length; d += 1) expect(Math.abs(turnOf(line.headingAt(d - 1), line.headingAt(d)))).toBeLessThan(0.2);
});

test("where a kart is along a course, and which side of it", () => {
  const line = right();
  const at = line.closest([2, 0, 150]);
  close(at.d, 53, 1);
  // Driving north (towards -Z), east is to the right.
  close(at.offset, 2, 0.1);
  close(line.closest([-3, 0, 150]).offset, -3, 0.1);
  // Past either end it is held at the end.
  close(line.closest([0, 0, 260]).d, 0, 0.01);
  close(line.closest([300, 0, 3]).d, line.length, 0.01);
  // Looking only near where it was, a kart can't jump along the course by cutting across to it.
  expect(line.closest([150, 0, 3], 50, 40).d).toBeLessThan(92);
});

test("a course nothing leads along has no line", () => {
  const apart = [NS, road([900, 0, 0], [900, 0, 200])];
  expect(courseLine(buildGraph(apart), lanesOf(apart), [[0, 0, 203], [900, 0, 200]])).toBe(null);
  expect(courseLine(buildGraph([NS]), lanesOf([NS]), [[0, 0, 203]])).toBe(null);
});

test("a closed course goes round and round", () => {
  const box = [road([0, 0, 0], [200, 0, 0]), road([200, 0, 0], [200, 0, 200]), road([200, 0, 200], [0, 0, 200]), road([0, 0, 200], [0, 0, 0])];
  const line = courseLine(buildGraph(box), lanesOf(box), [[100, 0, 0], [200, 0, 100], [100, 0, 200], [0, 0, 100]], true);
  expect(line.closed).toBe(true);
  expect(line.turns.length).toBe(4);
  close(line.length, 780, 25);
  const a = line.at(5), b = line.at(line.length + 5);
  close(Math.hypot(a[0] - b[0], a[2] - b[2]), 0, 0.5);
});

/** One closed road: a circle of `radius` metres about the middle, its last sample where its first is. */
function circle(radius) {
  const n = Math.ceil((2 * Math.PI * radius) / 10);
  return { points: [...Array(n + 1).keys()].map((i) => [radius * Math.cos((i / n) * 2 * Math.PI), 0, radius * Math.sin((i / n) * 2 * Math.PI)]), width: 8, speed: LANE };
}

test("a course round one closed road runs on through the road's own join, whichever way it is raced", () => {
  const roads = [circle(60)];
  for (const way of [1, -1]) {
    const via = [0.6, 0.6 + way * 0.3, 0.6 + way * 0.6].map((t) => [60 * Math.cos(t * 2 * Math.PI), 0, 60 * Math.sin(t * 2 * Math.PI)]);
    const line = courseLine(buildGraph(roads), lanesOf(roads), via, true);
    expect(line.closed).toBe(true);
    close(line.length, 2 * Math.PI * 60, 1);
    // A circle all the way: as far from its middle, and as gently bent, at the join as anywhere.
    for (let d = 0; d < line.length; d += 1) {
      const [x, , z] = line.at(d);
      close(Math.hypot(x, z), 60, 0.1);
      const bend = turnOf(line.headingAt(d), line.headingAt(d + 5));
      expect(bend * way).toBeGreaterThan(0.05);
      expect(bend * way).toBeLessThan(0.12);
    }
  }
});

test("a road that ends beside a closed one joins it, and a race round it keeps to the loop", () => {
  const roads = [circle(60), road([200, 0, 0], [72, 0, 0])];
  const g = buildGraph(roads);
  const via = [0.2, 0.5, 0.8].map((t) => [60 * Math.cos(t * 2 * Math.PI), 0, 60 * Math.sin(t * 2 * Math.PI)]);
  close(courseLine(g, lanesOf(roads), via, true).length, 2 * Math.PI * 60, 1);
  expect(courseLine(g, lanesOf(roads), [[200, 0, 0], [-60, 0, 0]]) === null).toBe(false);
});

test("the next corner is told of round a loop's end too, and never one behind on an open course", () => {
  const box = [road([0, 0, 0], [200, 0, 0]), road([200, 0, 0], [200, 0, 200]), road([200, 0, 200], [0, 0, 200]), road([0, 0, 200], [0, 0, 0])];
  const loop = courseLine(buildGraph(box), lanesOf(box), [[100, 0, 0], [200, 0, 100], [100, 0, 200], [0, 0, 100]], true);
  const first = loop.turns.reduce((a, b) => (b.d < a.d ? b : a));
  const last = loop.turns.reduce((a, b) => (b.d > a.d ? b : a));
  const past = loop.turnAhead(last.d + 1, 300);
  close(past.in, loop.length - last.d - 1 + first.d, 0.01);
  expect(loop.turnAhead(last.d + 1, 10)).toBe(null);
  const open = right();
  close(open.turnAhead(open.turns[0].d - 30, 160).in, 30, 0.01);
  expect(open.turnAhead(open.turns[0].d + 1, 1000)).toBe(null);
});

test("a loop's finish arch stands at its start", () => {
  // Wide enough to be taken flat out, so nothing stands along it.
  const roads = [circle(100)];
  const g = buildGraph(roads);
  const line = courseLine(g, lanesOf(roads), [0.2, 0.5, 0.8].map((t) => [100 * Math.cos(t * 2 * Math.PI), 0, 100 * Math.sin(t * 2 * Math.PI)]), true);
  const up = dressingOf(g, lanesOf(roads), line, { start: 40, closed: true });
  expect(up.map((p) => p.piece)).toEqual(["finish"]);
  close(line.closest(up[0].at).d, 40, 0.5);
});

test("a track's own curve makes a line the same way", () => {
  const curve = { length: 2 * Math.PI * 50, at: (t) => [50 * Math.cos(t * 2 * Math.PI), 0, 50 * Math.sin(t * 2 * Math.PI)] };
  const line = trackLine(curve, 5.5);
  expect(line.closed).toBe(true);
  close(line.closest([0, 0, 52]).d, curve.length / 4, 0.6);
  expect(line.halfAt(10)).toBe(5.5);
});

test("roads leading off the course are closed, the way in and the way it goes are not", () => {
  const line = right();
  const shut = roadsOff(buildGraph(CROSS), lanesOf(CROSS), line);
  expect(shut.length).toBe(2);
  // Straight on (north) and left (west), clear of the road that is raced.
  expect(shut.some((c) => Math.abs(c.at[0]) < 1 && c.at[2] < -8)).toBe(true);
  expect(shut.some((c) => c.at[0] < -8 && Math.abs(c.at[2] - 3) < 1)).toBe(true);
  for (const c of shut) expect(line.closest(c.at).off).toBeGreaterThan(8);
});

test("an arrow board stands beyond the corner, and nothing solid that is put up is on the course", () => {
  const line = right();
  const up = dressingOf(buildGraph(CROSS), lanesOf(CROSS), line, { start: 40, finish: 300, closed: false });
  const boards = up.filter((p) => p.piece === "left" || p.piece === "right");
  expect(boards.length).toBe(1);
  expect(boards[0].piece).toBe("right");
  expect(boards[0].at[2]).toBeLessThan(-8);
  expect(up.filter((p) => p.piece === "finish").length).toBe(1);
  for (const p of up) if (p.piece !== "finish" && p.piece !== "kerb") expect(line.closest(p.at).off).toBeGreaterThan(5);
});

test("the grid is two abreast behind the line, the front row first", () => {
  const course = courseAt(1);
  const places = [...Array(course.field).keys()].map((i) => gridPlace(course, i + 1));
  for (const p of places) expect(p.d).toBeLessThan(course.start);
  for (let i = 1; i < places.length; i++) expect(places[i].d).toBeLessThan(places[i - 1].d);
  // The last of them still on the line, which starts at 0.
  expect(places[places.length - 1].d).toBeGreaterThan(5);
  for (let i = 1; i < places.length; i++) expect(Math.sign(places[i].side)).toBe(-Math.sign(places[i - 1].side));
});

test("a time earns the best egg it beats, and no time earns none", () => {
  const course = { medals: { gold: 80, silver: 90, bronze: 100 } };
  expect(medalFor(course, 80)).toBe(3);
  expect(medalFor(course, 80.01)).toBe(2);
  expect(medalFor(course, 100)).toBe(1);
  expect(medalFor(course, 100.5)).toBe(0);
  expect(medalFor(course, 0)).toBe(0);
});

test("every course's data holds together", () => {
  expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
  for (const c of COURSES) {
    expect(courseNumber(c.id)).toBe(COURSES.indexOf(c) + 1);
    expect(c.medals.gold < c.medals.silver && c.medals.silver < c.medals.bronze).toBe(true);
    expect(c.slot >= 1 && c.slot <= c.field && c.field <= 8).toBe(true);
    for (let i = 1; i < c.checkpoints.length; i++) expect(c.checkpoints[i]).toBeGreaterThan(c.checkpoints[i - 1]);
    if (!c.closed) {
      expect(c.checkpoints[0]).toBeGreaterThan(c.start);
      expect(c.checkpoints[c.checkpoints.length - 1]).toBeLessThan(c.finish);
      expect(lapsOf(c)).toBe(null);
    }
  }
  expect(courseNumber("no such course")).toBe(0);
  expect(courseAt(0)).toBe(undefined);
});

test("a course that could never be finished is refused, with why", () => {
  const line = right();
  const course = { id: "x", closed: false, laps: 1, start: 60, finish: 300, checkpoints: [] };
  expect(problemWith(course, line)).toBe(null);
  expect(problemWith(course, null).includes("no road")).toBe(true);
  // At the line's very end, or past it: a kart is never further along than the end.
  for (const finish of [line.length, line.length + 200]) expect(problemWith({ ...course, finish }, line).includes("its line ends at")).toBe(true);
  expect(problemWith({ ...course, finish: 60 }, line).includes("not after its start")).toBe(true);
  // A loop finishes where it starts, so only its start has to be on the line.
  expect(problemWith({ ...course, closed: true, finish: 9999 }, line)).toBe(null);
  expect(problemWith({ ...course, closed: true, start: line.length + 5 }, line).includes("its start is at")).toBe(true);
});

test("a finish earns its place's prize, and a new best only by beating the old one", () => {
  const course = courseAt(1);
  const gold = course.medals.gold;
  const first = earned(course, 1, gold - 1, { medal: 0, best: 0 });
  expect(first).toEqual({ time: gold - 1, prize: course.prize[0], medal: 3, kept: { medal: 3, best: gold - 1 }, isNew: true });
  // Slower: the best and its egg stay.
  const slower = earned(course, 2, gold + 1, first.kept);
  expect([slower.prize, slower.medal, slower.isNew]).toEqual([course.prize[1], 2, false]);
  expect(slower.kept).toEqual(first.kept);
  // Times are kept to the millisecond: the same one again is not a new best, whichever way it rounds.
  for (const finished of [80.6864, 80.6856]) {
    const kept = earned(course, 4, finished, { medal: 0, best: 0 }).kept;
    expect(kept.best).toBe(80.686);
    expect(earned(course, 4, finished, kept).isNew).toBe(false);
  }
  expect(earned(course, 4, 80.6844, { medal: 2, best: 80.686 }).isNew).toBe(true);
  // Past the end of the prizes there is nothing to win.
  expect(earned(course, 99, 200, { medal: 0, best: 0 }).prize).toBe(0);
});

test("a piece stands on the road, not on a kart parked there", () => {
  // The road at 10, and two karts on it, one on the other.
  const things = [{ top: 12, kart: true }, { top: 11, kart: true }, { top: 10, kart: false }];
  const cast = ([x, y, z]) => {
    const under = things.find((t) => t.top < y);
    return under === undefined ? null : { object: under, point: [x, under.top, z] };
  };
  const isKart = (o) => o.kart;
  expect(groundUnder([0, 13, 0], cast, isKart)).toBe(10);
  expect(groundUnder([0, 10.5, 0], cast, isKart)).toBe(10);
  expect(groundUnder([0, 9, 0], cast, isKart)).toBe(null);
});

test("a piece waits for a kart to leave its place", () => {
  // Closing a road that leads off along z, so its bales reach across x; and turned a quarter, across z.
  const bales = { piece: "closed", at: [10, 5, 20], heading: 0 };
  const turned = { ...bales, heading: Math.PI / 2 };
  expect(roomFor(bales, [])).toBe(true);
  for (const p of [bales, turned]) expect(roomFor(p, [[10, 5.3, 20]])).toBe(false);
  // 3 m to the side: still at the bales' end, but clear in front of them.
  expect([roomFor(bales, [[13, 5, 20]]), roomFor(turned, [[13, 5, 20]])]).toEqual([false, true]);
  expect([roomFor(bales, [[10, 5, 23]]), roomFor(turned, [[10, 5, 23]])]).toEqual([true, false]);
  // Any one kart is enough, but not one on the bridge above.
  expect(roomFor(bales, [[90, 5, 20], [10, 5, 21]])).toBe(false);
  expect(roomFor(bales, [[10, 12, 20]])).toBe(true);
  // Only the finish arch's legs are in the way: karts go under it.
  const arch = { piece: "finish", at: [0, 0, 0], heading: 0 };
  expect([roomFor(arch, [[0, 0, 0]]), roomFor(arch, [[8, 0, 1]]), roomFor(arch, [[-8, 0, -1]])]).toEqual([true, false, false]);
});

test("a race ends two minutes after the first racer is home, or after ten whoever is", () => {
  const card = { limit: 120, longest: 600 };
  expect(outOfTime(500, 0, card)).toBe(false);
  expect(outOfTime(600, 0, card)).toBe(false);
  expect(outOfTime(600.1, 0, card)).toBe(true);
  expect(outOfTime(200, 80, card)).toBe(false);
  expect(outOfTime(200.1, 80, card)).toBe(true);
  // Home late in it: the ten minutes still hold.
  expect(outOfTime(600.1, 590, card)).toBe(true);
});

/** Numbers from 0 to 1 that look drawn at random and are the same every time. */
function numbers(seed) {
  let n = seed;
  return () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
}
/** A road from a to b that wanders `off` metres about and goes over humps. */
function winding(a, b, next, off = 6) {
  const r = road(a, b), last = r.points.length - 1;
  return { ...r, points: r.points.map((p, i) => (i === 0 || i === last ? p : [p[0] + off * (next() - 0.5), 6 * Math.sin(i / 5), p[2] + off * (next() - 0.5)])) };
}
/** The lines to compare on, each { line, gaps (how many there are between its samples) }. */
const KINDS = { "an open course": () => course(false), "a closed course": () => course(true), "a track's own curve": track };
function course(closed) {
  const next = numbers(7);
  const box = [winding([0, 0, 0], [90, 0, 0], next), winding([90, 0, 0], [90, 0, 70], next), winding([90, 0, 70], [0, 0, 70], next), winding([0, 0, 70], [0, 0, 0], next)];
  const line = courseLine(buildGraph(box), box.map(() => ({ half: 4, side: 1.5 })), [[40, 0, 0], [90, 0, 40], [50, 0, 70], [0, 0, 30]], closed);
  return { line, gaps: Math.round(line.length) };
}
function track() {
  const ring = { length: 2 * Math.PI * 40, at: (t) => [40 * Math.cos(t * 2 * Math.PI), 3 * Math.sin(t * 4 * Math.PI), 40 * Math.sin(t * 2 * Math.PI)] };
  return { line: trackLine(ring, 4), gaps: Math.ceil(ring.length) };
}
/** A line's samples: how far apart they are, and each one's place and heading. */
function samplesOf({ line, gaps }) {
  const each = line.length / gaps, count = line.closed ? gaps : gaps + 1;
  return { each, points: [...Array(count).keys()].map((i) => line.at(i * each)), headings: [...Array(count).keys()].map((i) => line.headingAt(i * each)) };
}

// The two that every kart asks each tick pass over samples and use sums made beforehand. These are the plain ways,
// which look at every sample: what they answer is what a race was measured by, so the quick ways must say the same.
for (const [kind, make] of Object.entries(KINDS)) {
  test(`the nearest place on ${kind} is the one found by looking at every sample`, () => {
    const next = numbers(11), made = make(), { line } = made, { each, points, headings } = samplesOf(made), n = points.length;
    const wrap = (i) => (line.closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)));
    const plain = (p, from, within) => {
      let best = 0, bestD = Infinity;
      const first = from === null ? 0 : Math.floor((from - within) / each), last = from === null ? n - 1 : Math.ceil((from + within) / each);
      for (let i = first; i <= last; i++) {
        const q = points[wrap(i)];
        const d = (q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2 + (Math.max(0, Math.abs(q[1] - p[1]) - 3) * 4) ** 2;
        if (d < bestD) [bestD, best] = [d, wrap(i)];
      }
      const q = points[best], [hx, hz] = headings[best], dx = p[0] - q[0], dz = p[2] - q[2];
      const along = Math.min(each, Math.max(-each, dx * hx + dz * hz)), d = best * each + along;
      return { d: line.closed ? ((d % line.length) + line.length) % line.length : Math.min(line.length, Math.max(0, d)), offset: dz * hx - dx * hz, off: Math.hypot(dx - along * hx, dz - along * hz) };
    };
    for (let i = 0; i < 250; i++) {
      // Near the line and far off it, above it and below, by both ends, from where it was and from nowhere.
      const d = (next() * 1.1 - 0.05) * line.length, [x, y, z] = line.at(d), far = next() < 0.2 ? 150 : 12;
      const p = [x + (next() - 0.5) * far, y + (next() - 0.5) * (next() < 0.3 ? 30 : 3), z + (next() - 0.5) * far];
      const from = next() < 0.1 ? null : d + (next() - 0.5) * (next() < 0.2 ? 90 : 6);
      const got = line.closest(p, from), want = plain(p, from, 40);
      for (const part of ["d", "offset", "off"]) close(got[part], want[part], 1e-6);
    }
  });
}

test("how a road bends ahead is the turn from each two metres to the next", () => {
  const next = numbers(13);
  for (const make of Object.values(KINDS)) {
    const { line } = make();
    for (let i = 0; i < 150; i++) {
      const d = (next() * 1.1 - 0.05) * line.length, metres = 10 + next() * 60, got = line.bends(d, metres);
      expect(got.length).toBe(Math.floor(metres / 2));
      got.forEach((turn, k) => close(turn, turnOf(line.headingAt(d + 2 * k), line.headingAt(d + 2 * k + 2)), 1e-9));
    }
  }
});

test("the ways a thing faces are what turning each way by hand gives, and a rotation that is none says so", () => {
  const next = numbers(17);
  // Turned by the rotation's nine cosines and sines, written out the long way.
  const turned = ([a, b, c], [x, y, z, w]) => {
    const n = x * x + y * y + z * z + w * w;
    return [
      ((w * w + x * x - y * y - z * z) * a + 2 * (x * y - w * z) * b + 2 * (x * z + w * y) * c) / n,
      (2 * (x * y + w * z) * a + (w * w - x * x + y * y - z * z) * b + 2 * (y * z - w * x) * c) / n,
      (2 * (x * z - w * y) * a + 2 * (y * z + w * x) * b + (w * w - x * x - y * y + z * z) * c) / n,
    ];
  };
  for (let i = 0; i < 200; i++) {
    const q = [next() - 0.5, next() - 0.5, next() - 0.5, next() - 0.5], got = axesOf(q);
    const want = { forward: turned([0, 0, -1], q), right: turned([1, 0, 0], q), up: turned([0, 1, 0], q) };
    for (const way of ["forward", "right", "up"]) got[way].forEach((v, k) => close(v, want[way][k], 1e-12));
    close(headingOf(q), Math.atan2(-want.forward[0], -want.forward[2]), 1e-12);
  }
  const said = (ask, q) => { try { ask(q); return ""; } catch (e) { return e.message; } };
  for (const q of [[0, 0, 0, 0], [NaN, 0, 0, 1], [0, 0, Infinity, 1], [0, 0, 1]]) for (const ask of [axesOf, headingOf]) expect(said(ask, q).startsWith("A rotation is four numbers")).toBe(true);
});
