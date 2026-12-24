// What stands along a course's edges (systems/course_edges.ts), and how it gives way to a track's permanent
// pieces and lies on the ground (systems/course_dressing.ts). Pure: nothing here runs the game.
import { buildGraph, LANE } from "../systems/road_graph";
import { courseLine } from "../systems/course_line";
import { BARRIER, cornersOf, dropsOf, edgesOf } from "../systems/course_edges";
import { dressingOf, roadsOff, roomFor, standOf } from "../systems/course_dressing";

const close = (got, want, within) => expect(Math.abs(got - want)).toBeLessThanOrEqual(within);
/** A road through `points`, `half` metres to either side, sampled every 10 m or so. */
function road(points, half = 4) {
  const out = [];
  points.slice(1).forEach((b, i) => {
    const a = points[i];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 10));
    for (let s = 0; s < n; s++) out.push(a.map((v, k) => v + ((b[k] - v) * s) / n));
  });
  out.push(points[points.length - 1]);
  return { name: "", points: out, width: half * 2, speed: LANE };
}
const lanesOf = (roads) => roads.map((r) => ({ half: r.width / 2, side: 0 }));
/** East for 200 m, round a quarter circle of `radius` to the right (south), and 200 m on. */
function bend(radius) {
  const points = [[-200, 0, 0], [0, 0, 0]];
  const n = Math.round((radius * Math.PI) / 20);
  for (let i = 1; i <= n; i++) { const a = (i / n) * (Math.PI / 2); points.push([radius * Math.sin(a), 0, radius * (1 - Math.cos(a))]); }
  points.push([radius, 0, radius + 200]);
  return points;
}
/** The course along the first road, from end to end, with whatever other roads there are. */
function course(points, others = []) {
  const roads = [road(points), ...others];
  const g = buildGraph(roads), lanes = lanesOf(roads);
  return { g, lanes, line: courseLine(g, lanes, [points[0], points[points.length - 1]]) };
}
const edges = ({ g, lanes, line }, fixtures = [], ground = null) => edgesOf(g, lanes, line, 20, line.length - 20, fixtures, ground);
const of = (up, piece) => up.filter((p) => p.piece === piece);
/** [x, y, z] turned by a quaternion. */
function turned([x, y, z], [qx, qy, qz, w]) {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + w * tx + qy * tz - qz * ty, y + w * ty + qz * tx - qx * tz, z + w * tz + qx * ty - qy * tx];
}
/** How far a point is from the edge of the road, positive outside it. */
const past = (line, p) => { const by = line.closest(p); return by.off - line.halfAt(by.d); };
/** The course's pieces as they stand on `ground` ([x, y, z] to a height), as systems/race_dressing.ts puts them up: a barrier's `top` and `foot` are the heights of its middle's. */
function stood({ g, lanes, line }, ground, fixtures = []) {
  const within = (deep) => (p) => { const y = ground(p); return y === null || y < p[1] - deep ? null : y; };
  return dressingOf(g, lanes, line, { start: 20, finish: line.length - 20, closed: false }, fixtures, within(400))
    .map((p) => ({ ...p, y: standOf(p, ([x, z]) => within(8)([x, p.at[1], z])).y }));
}
/** Every barrier guards the road at 0 (its rail is 0.9 m up), and has ground under it. */
function guards(line, up, ground) {
  for (const p of of(up, "barrier")) {
    expect(p.y).toBeGreaterThan(-0.45);
    expect(p.y).toBeLessThan(0.1);
    // The side of it nearer the road stands on something.
    const inner = [p.at[0] + Math.sin(p.heading) * 0.25, 0, p.at[2] + Math.cos(p.heading) * 0.25];
    expect(ground(inner)).toBeGreaterThan(p.y - 0.4);
    expect(past(line, p.at)).toBeGreaterThan(-0.3);
  }
}
/** Whether a length of barrier stands beside each metre from `from` to `to` on `side`. */
const unbroken = (line, up, side, from, to) => {
  const near = of(up, "barrier").map((p) => line.closest(p.at)).filter((n) => Math.sign(n.offset) === side).map((n) => n.d);
  for (let d = from; d <= to; d++) if (!near.some((n) => Math.abs(n - d) <= BARRIER / 2 + 0.3)) return false;
  return true;
};
/** How many pairs of barriers stand in each other. */
const overlaps = (up) => { const b = of(up, "barrier"); return b.reduce((n, p, i) => n + b.slice(i + 1).filter((q) => Math.hypot(p.at[0] - q.at[0], p.at[2] - q.at[2]) < 3.5).length, 0); };
/** Both ends of a barrier. */
const endsOf = ({ at, heading }) => [-1, 1].map((s) => [at[0] + (s * Math.cos(heading) * BARRIER) / 2, at[1], at[2] - (s * Math.sin(heading) * BARRIER) / 2]);

test("a corner is found where the road bends, with its way, its size and its middle", () => {
  const { line } = course(bend(30));
  const corners = cornersOf(line);
  expect(corners.length).toBe(1);
  expect(corners[0].way).toBe(1);
  close(corners[0].from, 200, 8);
  close(corners[0].to, 200 + 15 * Math.PI, 8);
  close(corners[0].apex, 200 + 7.5 * Math.PI, 8);
  close(corners[0].turn, Math.PI / 2, 0.2);
  close(corners[0].radius, 30, 6);
  // One wide enough to be taken flat out is not one.
  expect(cornersOf(course(bend(100)).line).length).toBe(0);
});

test("a loop's corner that runs over its first metre is one corner", () => {
  const points = [[0, 0, 0], [100, 0, 0]];
  for (const [cx, cz, from] of [[100, 30, -1], [100, 130, 0], [0, 130, 1], [0, 30, 2]])
    for (let i = 0; i <= 8; i++) { const a = ((from + i / 8) * Math.PI) / 2; points.push([cx + 30 * Math.cos(a), 0, cz + 30 * Math.sin(a)]); }
  const seen = [];
  // The same loop, begun on a straight and in the middle of a corner.
  for (const first of [1, points.length - 5]) {
    const list = [...points.slice(first), ...points.slice(1, first)];
    const roads = [road([...list, list[0]])];
    const via = [0.1, 0.4, 0.7].map((t) => roads[0].points[Math.floor(t * roads[0].points.length)]);
    const line = courseLine(buildGraph(roads), lanesOf(roads), via, true);
    seen.push(cornersOf(line).length);
  }
  expect(seen).toEqual([4, 4]);
});

test("barriers stand round the outside of a corner, clear of the road, with ways back onto it", () => {
  for (const flip of [1, -1]) {
    const c = course(bend(30).map(([x, y, z]) => [x, y, z * flip]));
    const up = of(edges(c), "barrier");
    expect(up.length).toBeGreaterThan(6);
    for (const p of up) {
      // The outside of a right-hander is the left.
      expect(Math.sign(c.line.closest(p.at).offset)).toBe(-flip);
      for (const end of endsOf(p)) expect(past(c.line, end)).toBeGreaterThan(2);
      expect(past(c.line, p.at)).toBeLessThan(4);
      // Its front (-Z) is turned away from the road, so its painted side faces the driver.
      expect(past(c.line, [p.at[0] - Math.sin(p.heading), p.at[1], p.at[2] - Math.cos(p.heading)])).toBeGreaterThan(past(c.line, p.at) + 0.7);
    }
    // No run is longer than three lengths, and the ways through are wide enough for a kart.
    let run = 1, longest = 1;
    for (let i = 1; i < up.length; i++) {
      const gap = Math.min(...endsOf(up[i]).flatMap((a) => endsOf(up[i - 1]).map((b) => Math.hypot(a[0] - b[0], a[2] - b[2]))));
      if (gap < 0.5) longest = Math.max(longest, ++run);
      else {
        expect(gap).toBeGreaterThan(3.5);
        run = 1;
        // Either side of a way through the ends are turned out, so a kart sliding along meets a face, not an end.
        for (const p of [up[i - 1], up[i]]) {
          const [near, far] = endsOf(p).map((e) => past(c.line, e)).sort((a, b) => a - b);
          expect(far - near).toBeGreaterThan(1);
        }
      }
    }
    expect(longest).toBe(3);
  }
});

test("no barrier, kerb or board stands on another road, but one passing overhead is not in the way", () => {
  // A road that leaves the outside of the corner.
  const off = (y) => road([[30 / Math.SQRT2 + 6, y, 30 - 30 / Math.SQRT2 - 6], [90, y, -60]]);
  const free = edges(course(bend(30)));
  const crossed = course(bend(30), [off(0)]);
  const up = edges(crossed);
  expect(of(up, "barrier").length).toBeLessThan(of(free, "barrier").length);
  expect(of(up, "barrier").length).toBeGreaterThan(0);
  const side = off(0).points;
  for (const p of up) for (const q of [p.at, ...(p.piece === "barrier" ? endsOf(p) : [])])
    for (let i = 1; i < side.length; i++) for (let t = 0; t <= 1; t += 0.1)
      expect(Math.hypot(side[i - 1][0] + (side[i][0] - side[i - 1][0]) * t - q[0], side[i - 1][2] + (side[i][2] - side[i - 1][2]) * t - q[2])).toBeGreaterThan(p.piece === "kerb" ? 4 : 5);
  expect(of(edges(course(bend(30), [off(12)])), "barrier").length).toBe(of(free, "barrier").length);
});

test("a kerb lies along the inside of the corner, at the road's edge and round its middle", () => {
  const c = course(bend(30));
  const up = of(edges(c), "kerb");
  expect(up.length).toBeGreaterThan(4);
  const middle = cornersOf(c.line)[0].apex;
  for (const p of up) {
    const by = c.line.closest(p.at);
    expect(by.offset).toBeGreaterThan(0);
    close(past(c.line, p.at), 0.2, 0.4);
    expect(Math.abs(by.d - middle)).toBeLessThan(14);
  }
  // Painted ground: a kart can stand on one as it goes down.
  expect(roomFor(up[0], [up[0].at])).toBe(true);
  expect(roomFor(of(edges(c), "barrier")[0], [of(edges(c), "barrier")[0].at])).toBe(false);
});

test("a slow corner has boards 100 and 50 m before it, facing the driver, and a quicker one has none", () => {
  const c = course(bend(20));
  const from = cornersOf(c.line)[0].from;
  for (const [piece, before] of [["board100", 100], ["board50", 50]]) {
    const up = of(edges(c), piece);
    expect(up.length).toBe(1);
    close(c.line.closest(up[0].at).d, from - before, 1);
    expect(past(c.line, up[0].at)).toBeGreaterThan(2);
    // Its back is to the way the race runs.
    close(-Math.sin(up[0].heading), 1, 0.01);
  }
  expect(edges(course(bend(45))).filter((p) => p.piece.startsWith("board")).length).toBe(0);
  // None before the start.
  expect(of(edgesOf(c.g, c.lanes, c.line, 130, c.line.length), "board100").length).toBe(0);
  expect(of(edgesOf(c.g, c.lanes, c.line, 130, c.line.length), "board50").length).toBe(1);
});

test("no board counts down to a corner with another still to come before it", () => {
  // Right round 20 m, 40 m on, and left round 20 m.
  const s = [[-200, 0, 0], [0, 0, 0]];
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); s.push([20 * Math.sin(a), 0, 20 * (1 - Math.cos(a))]); }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); s.push([40 - 20 * Math.cos(a), 0, 60 + 20 * Math.sin(a)]); }
  s.push([240, 0, 80]);
  const c = course(s);
  const [first, second] = cornersOf(c.line);
  expect(second.way).toBe(-1);
  const boards = edges(c).filter((q) => q.piece.startsWith("board"));
  // The first corner's own two, and none for the second.
  expect(boards.map((p) => p.piece).sort()).toEqual(["board100", "board50"]);
  for (const p of boards) expect(c.line.closest(p.at).d).toBeLessThan(first.from);
});

test("where the ground falls away there is a barrier all along, and none beside level ground", () => {
  const c = course([[0, 0, 0], [300, 0, 0]]);
  // A drop on the right (south) from 100 to 160 m, and a cliff there from 200 to 220.
  const ground = ([x, , z]) => (z > 5 && x > 200 && x < 220 ? -300 : z > 5 && x > 100 && x < 160 ? -6 : 0);
  expect(edges(c, [], () => 0).length).toBe(0);
  expect(edges(c).length).toBe(0);
  const drops = dropsOf(c.line, ground, 20, 280);
  expect(drops.map((d) => d.side)).toEqual([1, 1]);
  const up = edges(c, [], ground);
  for (const p of up) {
    expect(c.line.closest(p.at).offset).toBeGreaterThan(0);
    // The ground goes a metre past the edge: it stands on that metre, nowhere on the road.
    if ((p.at[0] > 100 && p.at[0] < 160) || (p.at[0] > 200 && p.at[0] < 220)) expect(past(c.line, p.at)).toBeLessThan(1.05);
    expect(past(c.line, p.at)).toBeGreaterThan(0.4);
  }
  // No way through over the drop: every metre of it is behind a length.
  for (let x = 102; x < 158; x += 2) expect(up.some((p) => Math.abs(p.at[0] - x) <= BARRIER / 2 + 0.3)).toBe(true);
  // A dip of a step is no drop.
  expect(edges(c, [], ([, , z]) => (z > 5 ? -1 : 0)).length).toBe(0);
  // Nor is ground that can't be read, as before it has loaded.
  expect(edges(c, [], () => null).length).toBe(0);
});

test("a corner with a drop outside it has a barrier with no way through", () => {
  const c = course(bend(30));
  const up = of(edges(c, [], ([x, , z]) => (x > 0 && Math.hypot(x, z - 30) > 35 && z < 30 ? -9 : 0)), "barrier");
  // Seen from the corner's centre, every direction out over the drop meets a length of it.
  for (let a = 0.1; a < 1.5; a += 0.05) {
    const met = up.filter((p) => { const at = Math.atan2(p.at[0], 30 - p.at[2]); return Math.abs(at - a) * 36.6 < BARRIER / 2 + 0.7; }).length;
    expect(met).toBeGreaterThan(0);
  }
  // One row, end to end: the drop's own barrier is not behind the corner's, nor in place of an opening in it.
  const round = up.map((p) => Math.atan2(p.at[0], 30 - p.at[2]) * Math.hypot(p.at[0], 30 - p.at[2])).filter((d) => d > 5 && d < 50).sort((a, b) => a - b);
  expect(round.length).toBeGreaterThan(6);
  round.slice(1).forEach((d, i) => close(d - round[i], BARRIER, 0.5));
});

// How soon the ground falls, and how steeply. Several short tests, for each has only so long to run.
for (const [from, slope] of [[0, 1], [0.8, 0.67], [0.8, 2], [2, 1]]) {
  test(`beside a bank that falls ${slope} to 1 from ${from} m past the road, a barrier stands at the road's height`, () => {
    const c = course([[0, 0, 0], [140, 0, 0]]);
    const ground = ([, , z]) => -Math.max(0, z - 4 - from) * slope;
    const up = stood(c, ground);
    guards(c.line, up, ground);
    expect(unbroken(c.line, up, 1, 25, 115)).toBe(true);
  });
}

test("a drop with room before it is guarded from as far out as a corner is", () => {
  const c = course([[0, 0, 0], [140, 0, 0]]);
  for (const p of of(stood(c, ([, , z]) => (z > 7.2 ? -9 : 0)), "barrier").slice(1, -1)) close(past(c.line, p.at), 2.6, 0.05);
});

test("a corner's barriers stand at the road's height where the ground beside it falls, drop or not", () => {
  const c = course(bend(30));
  // Down from a metre past the outside edge, its radius 34 m: to a drop, and to a dip too shallow for one.
  for (const deep of [9, 1.2]) {
    const ground = ([x, , z]) => (x > 0 && z < 30 ? -Math.min(deep, Math.max(0, Math.hypot(x, z - 30) - 35) * 1.5) : 0);
    const up = stood(c, ground);
    expect(of(up, "barrier").length).toBeGreaterThan(6);
    guards(c.line, up, ground);
  }
});

test("a bridge is guarded all along both sides, on the bridge, with nothing on the road under it", () => {
  // Over a lane 6 m down, on a deck that ends at the road's edge, from 60 to 100 m.
  const c = course([[0, 0, 0], [160, 0, 0]], [road([[80, -6, -60], [80, -6, 60]])]);
  const ground = ([x, , z]) => (x > 60 && x < 100 && Math.abs(z) > 4 ? -6 : 0);
  const up = stood(c, ground);
  guards(c.line, up, ground);
  for (const side of [1, -1]) expect(unbroken(c.line, up, side, 60, 100)).toBe(true);
});

test("barriers come in to a bridge gradually", () => {
  const c = course([[0, 0, 0], [160, 0, 0]]);
  // Where a row that began further out comes in to the bridge it does so gradually, so a kart sliding along it is led on and not stopped.
  const led = stood(c, ([x, , z]) => (z > (x > 60 && x < 100 ? 4 : 7.2) ? -6 : 0));
  expect(unbroken(c.line, led, 1, 25, 135)).toBe(true);
  const row = of(led, "barrier").filter((p) => p.at[0] > 30 && p.at[0] < 130);
  expect(Math.max(...row.map((p) => past(c.line, p.at)))).toBeGreaterThan(2.5);
  for (const p of row) expect(Math.abs(Math.sin(p.heading))).toBeLessThan(0.35);
});

test("round a slow corner on a bridge the barriers and kerb stand on the deck, and there is no room for a board", () => {
  // On level ground there is a board where the lane goes under (the test of boards, above).
  const b = course(bend(20).map(([x, y, z]) => [Math.max(x, -90), y, Math.min(z, 80)]), [road([[-50, -6, -30], [-50, -6, 30]])]);
  const off = ([x, , z]) => (x < 0 ? Math.abs(z) : z > 20 ? Math.abs(x - 20) : Math.abs(Math.hypot(x, z - 20) - 20));
  const deck = (p) => (off(p) > 4 ? -6 : 0);
  const round = stood(b, deck);
  expect(of(round, "kerb").length).toBeGreaterThan(2);
  for (const p of of(round, "kerb")) expect(past(b.line, p.at)).toBeLessThan(0.05);
  expect(round.filter((p) => p.piece.startsWith("board")).length).toBe(0);
  for (const p of round.filter((q) => q.piece !== "finish")) expect(p.y).toBeGreaterThan(-0.1);
  guards(b.line, round, deck);
});

test("along a drop a permanent barrier does only for its own length", () => {
  const c = course([[0, 0, 0], [180, 0, 0]]);
  const ground = ([, , z]) => (z > 7.2 ? -30 : 0);
  const bare = of(stood(c, ground), "barrier");
  // Ten metres of wall: at the barriers' own distance, and further out.
  for (const z of [6.6, 7]) {
    const wall = [85, 90].map((x) => ({ fills: "barrier", at: [x, 0, z], heading: Math.PI, half: [2.5, 0.3] }));
    const up = of(stood(c, ground, wall), "barrier");
    expect(up.length).toBeLessThan(bare.length);
    expect(up.length).toBeGreaterThan(bare.length - 4);
    // No gap either side of it.
    for (let x = 30; x < 150; x += 0.5) expect(Math.abs(x - 87.5) <= 5 || up.some((p) => Math.abs(p.at[0] - x) <= BARRIER / 2 + 0.3)).toBe(true);
  }
});

/** Ground as a ray from 3 m over the road finds it: the deck of a road `up` metres over the course between x 75.5 and 84.5, else what `below` answers. */
const under = (up, below) => ([x, y, z]) => (x > 75.5 && x < 84.5 && up <= y + 3 ? up : below([x, y, z]));

for (const high of [2, 3, 3.9, 6]) {
  test(`a bridge ${high} m over a lane is guarded all along both sides`, () => {
    const c = course([[0, 0, 0], [160, 0, 0]], [road([[80, -high, -40], [80, -high, 40]])]);
    const ground = ([x, , z]) => (x > 65 && x < 95 && Math.abs(z) > 4 ? -high : 0);
    const up = stood(c, ground);
    guards(c.line, up, ground);
    for (const side of [1, -1]) expect(unbroken(c.line, up, side, 65, 95)).toBe(true);
  });
}

test("on a bridge with parapets the barriers stand on the deck before them, not on top", () => {
  const c = course([[0, 0, 0], [140, 0, 0]]);
  // As the county's are: half a metre wide and a metre high, from the deck's edge.
  const ground = ([x, , z]) => (x < 50 || x > 80 || Math.abs(z) < 4 ? 0 : Math.abs(z) < 4.5 ? 1 : -6);
  const up = stood(c, ground);
  expect(unbroken(c.line, up, 1, 50, 80)).toBe(true);
  guards(c.line, up, ground);
});

for (const [down, gap] of [[2, 2.5], [2.3, 7.5], [3, 2], [3.9, 3]]) {
  test(`a bank with a lane ${down} m below and ${gap} m to the side is guarded all along`, () => {
    const z = 8 + gap;
    // The lane begins and ends beside the course: the bank there is no way down to it.
    const c = course([[0, 0, 0], [160, 0, 0]], [road([[50, -down, z], [110, -down, z]])]);
    const ground = ([, , q]) => (q < 4.5 ? 0 : -Math.min(down, (q - 4.5) * 3));
    const up = stood(c, ground);
    guards(c.line, up, ground);
    expect(unbroken(c.line, up, 1, 25, 135)).toBe(true);
  });
}

test("a road beside the course at its level is kept clear, and so is one a step up or down", () => {
  for (const y of [0, 0.7, -0.7]) {
    const c = course([[0, 0, 0], [160, 0, 0]], [road([[40, y, 11], [120, y, 11]])]);
    // A ditch between the two that would be fenced.
    const up = stood(c, ([, , z]) => (z > 4.5 && z < 6.8 ? -4 : z >= 6.8 ? y : 0));
    const walls = of(up, "barrier");
    expect(walls.length).toBeGreaterThan(0);
    for (const p of walls) for (const e of endsOf(p)) expect(e[0] < 39 || e[0] > 121).toBe(true);
  }
});

test("a slope down to a road that joins the course has no barrier across it", () => {
  // It leaves the outside of the corner, falling one in eight: from the middle of the course, and drawn from 10 m past its edge.
  const k = Math.SQRT1_2;
  for (const short of [0, 14]) {
    const from = [(30 + short) * k, 0, 30 - (30 + short) * k];
    const up = of(edges(course(bend(30), [road([from, [from[0] + 80 * k, -10, from[2] - 80 * k]])])), "barrier");
    expect(up.length).toBeGreaterThan(3);
    for (const p of up) for (const [x, , z] of [p.at, ...endsOf(p)]) expect(Math.abs(x * k + (z - 30) * k)).toBeGreaterThan(4.5);
  }
});

test("under a bridge the course is guarded as anywhere, and nothing is put up on the bridge", () => {
  const drop = ([, , z]) => (z > 7.2 ? -6 : 0);
  for (const high of [2, 2.9, 3.5, 6]) {
    const c = course([[0, 0, 0], [160, 0, 0]], [road([[80, high, -40], [80, high, 40]])]);
    const up = stood(c, under(high, drop));
    guards(c.line, up, under(high, drop));
    // Under 3 m there is no room for a kart, and what is put there would land on the bridge.
    if (high > 3) expect(unbroken(c.line, up, 1, 25, 135)).toBe(true);
    else for (const p of of(up, "barrier")) for (const e of endsOf(p)) expect(Math.abs(e[0] - 80)).toBeGreaterThan(4);
  }
});

test("a side road is closed at the first metre that is clear of the course", () => {
  // At 45 degrees off a straight: both roads' halves and 2 m between are 10 m to the side, 14.2 m along it.
  const c = course([[0, 0, 0], [200, 0, 0]], [road([[100, 0, 0], [160, 0, 60]])]);
  const [off] = roadsOff(c.g, c.lanes, c.line);
  close(Math.hypot(off.at[0] - 100, off.at[2]), 15, 0.5);
});

test("a kerb and a board are not put up on a low bridge over the course", () => {
  // One over the board 50 m before the corner, and one over its kerb.
  for (const [x, z] of [[-50, 0], [20 * Math.SQRT1_2, 0]]) {
    const c = course(bend(20), [road([[x, 2.5, z - 40], [x, 2.5, z + 40]])]);
    const up = stood(c, (p) => (Math.abs(p[0] - x) < 4.5 && p[1] + 3 >= 2.5 ? 2.5 : 0));
    expect(of(up, "kerb").length).toBeGreaterThan(0);
    for (const p of up.filter((q) => q.piece === "kerb" || q.piece.startsWith("board"))) expect(p.y).toBeLessThan(0.1);
  }
});

test("a wall that belongs to the road below, or over it, does not leave the course's own out", () => {
  const c = course([[0, 0, 0], [160, 0, 0]]);
  const ground = ([, , z]) => (z > 4.5 ? -3 : 0);
  const bare = of(stood(c, ground), "barrier").length;
  for (const y of [-3, 3]) {
    const walls = Array.from({ length: 30 }, (_, i) => ({ fills: "barrier", at: [5 + i * 5, y, 7], heading: Math.PI, half: [2.5, 0.3] }));
    expect(of(stood(c, ground, walls), "barrier").length).toBe(bare);
  }
  const corner = course(bend(30));
  const dress = (fixtures) => of(dressingOf(corner.g, corner.lanes, corner.line, { start: 20, finish: corner.line.length - 20, closed: false }, fixtures), "barrier").length;
  const wall = of(edges(corner), "barrier")[2];
  const low = (fills) => [{ fills, at: [wall.at[0], -3, wall.at[2]], heading: 0, half: [2, 0.4] }];
  expect(dress(low("barrier"))).toBe(dress([]));
  // But a grandstand down there is tall enough to be in the way.
  expect(dress(low("nothing"))).toBeLessThan(dress([]));
});

test("an opening 4 m long is found wherever it is", () => {
  const c = course([[0, 0, 0], [120, 0, 0]]);
  for (let from = 50; from < 58; from++) {
    const up = edges(c, [], ([x, , z]) => (x > from && x < from + 4.2 && z > 4 ? -6 : 0));
    expect(unbroken(c.line, up, 1, from, from + 4)).toBe(true);
  }
});

/** The metres of each barrier that lie inside a wall from `a` to `b` along x. */
const inside = (up, a, b) => up.map((p) => { const xs = endsOf(p).map((e) => e[0]); return Math.min(b, Math.max(...xs)) - Math.max(a, Math.min(...xs)); }).filter((m) => m > 0.35);

test("one permanent wall in line with the row beside a drop has none of the row inside it", () => {
  const c = course([[0, 0, 0], [160, 0, 0]]);
  // The ground is level far enough out for an end to be turned out, but not one that meets a wall.
  const ground = ([, , z]) => (z > 8.4 ? -30 : 0);
  const wall = (x) => ({ fills: "barrier", at: [x, 0, 6.6], heading: Math.PI, half: [2.5, 0.3] });
  for (const xs of [[80], [81.7], [60, 78]]) {
    const up = of(stood(c, ground, xs.map(wall)), "barrier");
    for (const x of xs) expect(inside(up, x - 2.5, x + 2.5)).toEqual([]);
    for (let x = 30; x < 130; x += 0.5) expect(xs.some((w) => Math.abs(x - w) <= 2.9) || up.some((p) => Math.abs(p.at[0] - x) <= BARRIER / 2 + 0.3)).toBe(true);
    for (const p of up.filter((q) => q.at[0] > 35 && q.at[0] < 125)) close(p.at[2], 6.6, 0.05);
  }
  // Between two nearer each other than a length, one runs into them: a gap would be a way over the drop.
  expect(of(stood(c, ground, [77, 85].map(wall)), "barrier").some((p) => Math.abs(p.at[0] - 81) < 1.2)).toBe(true);
});

test("the openings between groups of permanent walls along a bank are all closed", () => {
  const c = course([[0, 0, 0], [160, 0, 0]]);
  // Too far out for the nearer readings to see it fall.
  const ground = ([, , z]) => -Math.min(12, Math.max(0, z - 6.8));
  for (const first of [36, 39, 42, 45]) {
    // Threes, as round the Barnyard Loop, with 4 m between them.
    const xs = Array.from({ length: 15 }, (_, i) => first + (i % 3) * 4.2 + Math.floor(i / 3) * 17);
    const walls = xs.map((x, i) => ({ fills: "barrier", at: [x, 0, i % 3 === 1 ? 6.5 : 7.2], heading: Math.PI, half: [2.4, 0.35] }));
    const up = of(stood(c, ground, walls), "barrier");
    for (let x = first; x < xs[14]; x += 0.5) expect(xs.some((w) => Math.abs(x - w) <= 2.8) || up.some((p) => Math.abs(p.at[0] - x) <= BARRIER / 2 + 0.3)).toBe(true);
  }
});

/** A loop through `points`, begun at the `first` of them. */
function loop(points, first = 0) {
  const list = [...points.slice(first), ...points.slice(0, first)];
  const roads = [road([...list, list[0]])];
  const g = buildGraph(roads), lanes = lanesOf(roads);
  return { g, lanes, line: courseLine(g, lanes, [0, 0.35, 0.7].map((t) => roads[0].points[Math.floor(t * roads[0].points.length)]), true) };
}
const round = (radius) => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI; return [radius * Math.cos(a), 0, radius * Math.sin(a)]; });

for (const radius of [15, 25]) {
  test(`a loop ${radius} m round its middle has one row of barriers, none in another`, () => {
    const { g, lanes, line } = loop(round(radius));
    const up = edgesOf(g, lanes, line, 0, line.length);
    expect(of(up, "barrier").length).toBeGreaterThan(10);
    expect(overlaps(up)).toBe(0);
    // With a drop all round it too, and no way through.
    const over = edgesOf(g, lanes, line, 0, line.length, [], ([x, , z]) => (Math.hypot(x, z) > radius + 6 ? -9 : 0));
    // Where it closes, the last length may run into the first: a gap would be a way over the drop.
    expect(overlaps(over)).toBeLessThan(2);
    const row = of(over, "barrier").map((p) => line.closest(p.at).d).sort((a, b) => a - b);
    row.forEach((d, i) => expect((row[i + 1] ?? row[0] + line.length) - d).toBeLessThan(BARRIER + 0.6));
  });
}

// Inside a tight loop a length of barrier covers more of the road than its own.
for (const radius of [12, 15, 18]) {
  test(`a loop ${radius} m round with a drop in its middle has no gap where the row closes`, () => {
    const { g, lanes, line } = loop(round(radius));
    const ground = ([x, , z]) => (Math.hypot(x, z) < radius - 4.8 ? -9 : 0);
    // With no wall, one, and another over the place the loop's metres begin.
    const wall = (x, z) => ({ fills: "barrier", at: [x * (radius - 4.5), 0, z * (radius - 4.5)], heading: x * Math.PI / 2, half: [2.4, 0.3] });
    for (const walls of [[], [wall(0, 1)], [wall(1, 0), wall(0, 1)]]) {
      const row = of(edgesOf(g, lanes, line, 0, line.length, walls, ground), "barrier").filter((p) => p.guards);
      // One lies over another where the row closes, or before each wall, and none stands in a wall.
      expect(overlaps(row)).toBeLessThan(Math.max(1, walls.length) + 1);
      for (const p of row) for (const w of walls) expect(Math.hypot(p.at[0] - w.at[0], p.at[2] - w.at[2])).toBeGreaterThan(4.2);
      const inner = [...row, ...walls].map((p) => { const [a, b] = endsOf(p).map((e) => Math.atan2(e[0], e[2])); return [a, b]; });
      // Every way out from the middle meets a length.
      for (let a = 0; a < 6.28; a += 0.02) {
        expect(inner.some(([p, q]) => { const wide = Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q))) / 2, mid = Math.atan2(Math.sin(p) + Math.sin(q), Math.cos(p) + Math.cos(q)); return Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid))) < wide + 0.05; })).toBe(true);
      }
    }
  });
}

test("a wall just before or after the place a loop's metres begin has none of the row beside a drop there inside it", () => {
  const { g, lanes, line } = loop(round(25));
  const ground = ([x, , z]) => (x > 0 && Math.abs(z) < 12 && Math.hypot(x, z) < 20.2 ? -9 : 0);
  for (const turn of [-0.2, 0.2]) {
    const at = [20.5 * Math.cos(turn), 0, 20.5 * Math.sin(turn)];
    const wall = { fills: "barrier", at, heading: Math.PI / 2 - turn, half: [2.4, 0.3] };
    const row = of(edgesOf(g, lanes, line, 0, line.length, [wall], ground), "barrier").filter((p) => p.guards);
    expect(row.length).toBeGreaterThan(3);
    for (const p of row) expect(Math.hypot(p.at[0] - at[0], p.at[2] - at[2])).toBeGreaterThan(4.2);
  }
});

// Where the loop's metres begin: before the drop, in its first metres, in its middle and in its last.
for (const [first, where] of [[21, "before"], [0, "just before"], [3, "in"], [5, "at the end of"]]) {
  test(`a loop that begins ${where} a drop round its corner has that guarded in one row`, () => {
    // A rounded square, with the ground gone outside its north-east corner and beside the straight before it.
    const points = [[45, 0, 0]];
    for (const [cx, cz, from] of [[60, 30, -1], [60, 90, 0], [0, 90, 1], [0, 30, 2]])
      for (let i = 0; i <= 4; i++) { const a = ((from + i / 4) * Math.PI) / 2; points.push([cx + 30 * Math.cos(a), 0, cz + 30 * Math.sin(a)]); }
    const ground = ([x, , z]) => ((x > 60 ? z < 30 && Math.hypot(x - 60, z - 30) > 35 : x > 30 && z < -5) ? -9 : 0);
    const { g, lanes, line } = loop(points, first);
    const up = edgesOf(g, lanes, line, 0, line.length, [], ground);
    expect(overlaps(up)).toBe(0);
    const row = of(up, "barrier");
    for (let x = 32; x < 60; x++) expect(row.some((p) => p.at[2] < 0 && Math.abs(p.at[0] - x) < BARRIER / 2 + 0.7)).toBe(true);
    for (let a = 0.05; a < 1.52; a += 0.05) {
      expect(row.some((p) => p.at[0] > 55 && p.at[2] < 35 && Math.abs(Math.atan2(p.at[0] - 60, 30 - p.at[2]) - a) * 36.6 < BARRIER / 2 + 0.7)).toBe(true);
    }
  });
}

test("a permanent piece fills its slot: that corner is left alone and the next is not", () => {
  // Two right-handers.
  const u = bend(30);
  const list = [...u, [30, 0, 230]];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); list.push([30 * Math.cos(a), 0, 230 + 30 * Math.sin(a)]); }
  list.push([-200, 0, 260]);
  const c = course(list);
  const [one, two] = cornersOf(c.line);
  const bare = edges(c);
  const near = (up, piece, corner) => of(up, piece).filter((p) => { const { d } = c.line.closest(p.at); return d > corner.from - 5 && d < corner.to + 20; }).length;
  const wall = of(bare, "barrier")[2];
  const fixture = (fills, at) => ({ fills, at, heading: wall.heading, half: [2, 0.4] });
  const up = edges(c, [fixture("barrier", wall.at)]);
  expect(near(up, "barrier", one)).toBe(0);
  expect(near(up, "barrier", two)).toBe(near(bare, "barrier", two));
  expect(near(up, "barrier", two)).toBeGreaterThan(0);
  // It is only a barrier: the kerb and boards still go up.
  expect(near(up, "kerb", one)).toBe(near(bare, "kerb", one));
});

test("a permanent piece only fills a slot of its own kind, on its own side of the road", () => {
  const c = course(bend(30));
  const bare = edges(c);
  const [walls, kerbs] = ["barrier", "kerb"].map((piece) => of(bare, piece));
  const count = (fills, at, piece) => of(edges(c, [{ fills, at, heading: 0, half: [2, 0.4] }]), piece).length;
  // One on the inside doesn't guard the outside.
  expect(count("barrier", kerbs[1].at, "barrier")).toBe(walls.length);
  expect(count("kerb", kerbs[1].at, "kerb")).toBe(0);
  expect(count("nothing", walls[2].at, "barrier")).toBe(walls.length);
});

test("a fixed arch at the line is the race's, and nothing is put up inside a grandstand", () => {
  const c = course(bend(30));
  const dress = (fixtures) => dressingOf(c.g, c.lanes, c.line, { start: 20, finish: c.line.length - 40, closed: false }, fixtures);
  const bare = dress([]);
  const arch = of(bare, "finish")[0];
  expect(of(dress([{ fills: "arch", at: arch.at, heading: arch.heading, half: [8.8, 0.6] }]), "finish").length).toBe(0);
  expect(of(dress([{ fills: "arch", at: c.line.at(30), heading: 0, half: [8.8, 0.6] }]), "finish").length).toBe(1);
  // A stand, turned, over some of the barriers: those are left out and the rest are not.
  const wall = of(bare, "barrier")[3];
  const stand = { fills: "nothing", at: wall.at, heading: wall.heading + 0.4, half: [5, 2] };
  const left = of(dress([stand]), "barrier");
  expect(left.some((p) => p.at[0] === wall.at[0])).toBe(false);
  expect(left.length).toBeGreaterThan(0);
  expect(left.length).toBeLessThan(of(bare, "barrier").length);
});

test("a long piece lies along a slope, and a sign on it stands upright", () => {
  // The ground climbs one in five to the east.
  const height = ([x]) => x / 5;
  for (const heading of [0, Math.PI, 0.7]) {
    const lying = standOf({ piece: "barrier", at: [10, 0, 0], heading }, height);
    close(lying.y, 2, 0.001);
    // Its own X, turned, runs up the slope.
    const [x, y] = turned([1, 0, 0], lying.rotation);
    close(y / x, 0.2, 0.001);
    const nose = turned([0, 0, -1], lying.rotation);
    close(nose[1], 0, 0.001);
    close(Math.atan2(-nose[0], -nose[2]), Math.atan2(Math.sin(heading), Math.cos(heading)), 0.001);
    const up = turned([0, 1, 0], standOf({ piece: "board50", at: [10, 0, 0], heading }, height).rotation);
    close(up[1], 1, 0.001);
  }
  // A gap it reaches over, or a road far below, is not what it stands on.
  for (const height of [() => -6, ([x]) => (Math.abs(x - 10) < 1 ? -6 : 0)]) {
    const over = standOf({ piece: "barrier", at: [10, 0, 0], heading: 0 }, height);
    close(over.y, 0, 0.001);
    close(turned([1, 0, 0], over.rotation)[1], 0, 0.001);
  }
  // With no ground there, on the course's own height.
  expect(standOf({ piece: "barrier", at: [10, 7, 0], heading: 0 }, () => null).y).toBe(7);
});
