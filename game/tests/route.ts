// The way to a waypoint along the roads (systems/road_graph.ts, systems/route.ts): where roads join, the
// quickest way, and the next turn.
import { FREEWAY, LANE, buildGraph, nearestNode, waysTo } from "../systems/road_graph";
import { alongRoute, crumbsAhead, crumbsAlong, nextTurn, routeFrom } from "../systems/route";

/** A straight road from a to b ([x, y, z]), sampled every 10 m. */
function road(a, b, { width = 8, speed = LANE } = {}) {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 10));
  return { points: [...Array(n + 1).keys()].map((i) => a.map((v, k) => v + ((b[k] - v) * i) / n)), width, speed };
}
/** The route over `roads` from one spot to another, seen from above. */
function go(roads, from, to) {
  const g = buildGraph(roads);
  return routeFrom(g, waysTo(g, nearestNode(g, to[0], null, to[1])), nearestNode(g, from[0], 0, from[1]), to);
}
const close = (a, b, within) => expect(Math.abs(a - b)).toBeLessThan(within);

// North–south through the middle, and east–west across it (not on a sample of either).
const NS = road([0, 0, 203], [0, 0, -203]);
const EW = road([-203, 0, 3], [203, 0, 3]);

test("a turn where the route leaves the road you're on", () => {
  const right = go([NS, EW], [0, 150], [150, 3]);
  close(right.length - alongRoute(right, 0, 150).along, 297, 1);
  const turn = nextTurn(right, alongRoute(right, 0, 150).along, 0);
  expect(turn.turn).toBe(2);
  close(turn.d, 147, 2);
  expect(nextTurn(go([NS, EW], [0, 150], [-150, 3]), 0, 0).turn).toBe(-2);
});

test("the distance to a turn counts down as you drive", () => {
  const route = go([NS, EW], [0, 150], [150, 3]);
  const far = nextTurn(route, alongRoute(route, 0, 150).along, 0).d;
  close(far - nextTurn(route, alongRoute(route, 1, 146).along, 0).d, 4, 0.1);
});

test("out in a field, how far off the road you are is known", () => {
  const at = alongRoute(go([NS, EW], [60, 150], [150, 3]), 60, 150);
  close(at.off, 60, 0.1);
  close(at.along, 3.5, 1);
});

test("no turn when the route carries straight on", () => {
  expect(nextTurn(go([NS, EW], [0, 150], [0, -150]), 0, 0)).toBe(null);
});

test("no turn where one road runs into the next end to end, bend or not", () => {
  const on = road([0, 0, -203], [0, 0, -400]);
  expect(nextTurn(go([NS, on], [0, 0], [0, -390]), 0, 0)).toBe(null);
  const bent = road([0, 0, -203], [200, 0, -203]);
  expect(nextTurn(go([NS, bent], [0, 0], [190, -203]), 0, 0)).toBe(null);
});

test("a road ending at another is a turn", () => {
  const stem = road([0, 0, 200], [0, 0, 8]);
  expect(nextTurn(go([stem, EW], [0, 150], [150, 3]), 0, 0).turn).toBe(2);
});

test("a slip road is a bear", () => {
  const slip = road([0, 0, 0], [80, 0, -180]);
  const turn = nextTurn(go([NS, slip], [0, 150], [80, -180]), 0, 0);
  expect(turn.turn).toBe(1);
});

test("a road that doubles back is a sharp turn", () => {
  const back = road([0, 0, 0], [60, 0, 180]);
  expect(nextTurn(go([NS, back], [0, 150], [60, 180]), 0, 0).turn).toBe(3);
});

test("no cue while facing back up the route", () => {
  expect(nextTurn(go([NS, EW], [0, 150], [150, 3]), 0, 180)).toBe(null);
});

test("a bridge doesn't join the road under it", () => {
  const over = road([-203, 6, 3], [203, 6, 3]);
  const g = buildGraph([NS, over]);
  expect(routeFrom(g, waysTo(g, nearestNode(g, 200, 6, 3)), nearestNode(g, 0, 0, 150), [200, 3])).toBe(null);
});

test("the freeway is worth a longer drive", () => {
  // Two ways from the south end to the north: straight up the lane, or round by a freeway 1.4 times as long.
  const lane = road([0, 0, 500], [0, 0, -500]);
  const out = road([0, 0, 500], [200, 0, 500]);
  const fast = road([200, 0, 500], [200, 0, -500], { width: 30, speed: FREEWAY });
  const back = road([200, 0, -500], [0, 0, -500]);
  close(go([lane, out, fast, back], [0, 490], [0, -490]).length, 1420, 60);
});

test("a road that is a loop goes both ways round", () => {
  const points = [...Array(41).keys()].map((i) => [100 * Math.cos((i / 20) * Math.PI), 0, 100 * Math.sin((i / 20) * Math.PI)]);
  points[40] = [...points[0]];
  const ring = { points, width: 8, speed: LANE };
  close(go([ring], [98, 20], [98, -20]).length, 40, 5);
});

test("no roads, no way there", () => {
  const g = buildGraph([]);
  expect(g.nodes.length).toBe(0);
  expect(nearestNode(g, 0, 0, 0)).toBe(-1);
});

test("breadcrumbs: evenly along what's left, and the near ones staying put", () => {
  const route = go([NS, EW], [0, 150], [150, 3]);
  expect(crumbsAlong(route, 0, 30, 64).length).toBe(Math.ceil(route.length / 30) - 1);
  expect(crumbsAlong(route, 0, 1, 64).length).toBeLessThan(65);
  const a = crumbsAhead(route, 10, 14, 5);
  const b = crumbsAhead(route, 12, 14, 5);
  expect(a.length).toBe(5);
  expect(a.some(([x, z]) => Math.hypot(x - b[0][0], z - b[0][1]) < 0.01)).toBe(true);
  expect(crumbsAhead(route, route.length - 5, 14, 5).length).toBe(0);
});
