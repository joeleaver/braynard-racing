// A route along the roads to a waypoint: its line, how much of it is left, the next turn, and the
// breadcrumbs the maps draw. Pure, like systems/road_graph.ts; systems/map.ts keeps one for each player.
import { goesOn } from "./road_graph";
import type { RoadGraph, Vec2 } from "../data/shapes";

/** A line [x, z], ... with the metres along to each point. */
type FlatLine = { points: Vec2[]; cum: number[]; length: number };
type RouteTurn = { d: number; angle: number; turn: number };
/** A way to a waypoint: its line, and the turns on it. */
export type Route = FlatLine & { turns: RouteTurn[] };

/** Clockwise from north (−Z), in degrees, for a direction [x, z]. */
export const compass = (x: number, z: number) => (Math.atan2(x, -z) * 180) / Math.PI;
/** An angle as −180 to 180. */
export const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** A road that ends within this of a junction doesn't go on past it, in metres. */
const STUB = 20;
/** The way in and the way out are each read between these distances from the junction, in metres. */
const READ_FROM = 4;
const READ_TO = 22;
/** Where the road you're on ends, one ahead within this many degrees of it is straight on. */
const STRAIGHT = 25;
/** Below this many degrees a turn is a bear; above SHARP it doubles back. */
const BEAR = 50;
const SHARP = 125;

/** A line [x, z], ... with the metres along to each point. */
function lineOf(points: Vec2[]): FlatLine {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return { points, cum, length: cum[cum.length - 1] };
}

/** The point `d` metres along a line, held to its ends. */
export function pointAt(line: FlatLine, d: number): Vec2 {
  const { points, cum } = line;
  let i = 1;
  while (i < points.length - 1 && cum[i] < d) i++;
  if (points.length < 2) return points[0];
  const long = cum[i] - cum[i - 1];
  const t = long === 0 ? 0 : Math.max(0, Math.min(1, (d - cum[i - 1]) / long));
  return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t];
}

/** Which way a line runs between two distances along it, as a compass bearing. */
function bearingAlong(line: FlatLine, from: number, to: number): number {
  const a = pointAt(line, from), b = pointAt(line, to);
  return compass(b[0] - a[0], b[1] - a[1]);
}

/** How many ways lead off the junction these nodes and the ones linked to them make. */
function armsAt(g: RoadGraph, nodes: number[]): number {
  const all = new Set(nodes);
  for (const n of nodes) for (const [m] of g.next[n]) if (g.roadOf[m] !== g.roadOf[n]) all.add(m);
  let arms = 0;
  for (const n of all) arms += (goesOn(g, n, 1) > STUB ? 1 : 0) + (goesOn(g, n, -1) > STUB ? 1 : 0);
  return arms;
}

/**
 * Every turn on a route through `ids`: { d (metres along), angle (clockwise), turn }. `turn` is 1 to bear,
 * 2 to turn, 3 to turn sharply back, and negative to the left. A turn is a junction where the route leaves a
 * road that goes on, or where the road ends at others and the way on isn't straight ahead. Following your
 * road through a crossroads, round a bend, or into the next road end to end is not one.
 */
function turnsOf(g: RoadGraph, ids: number[], line: FlatLine): RouteTurn[] {
  const turns: RouteTurn[] = [];
  for (let i = 0; i + 1 < ids.length; i++) {
    if (g.roadOf[ids[i + 1]] === g.roadOf[ids[i]]) continue;
    // Several roads can meet here: the way out is where the route next follows one.
    let j = i + 1;
    while (j + 1 < ids.length && g.roadOf[ids[j + 1]] !== g.roadOf[ids[j]]) j++;
    const a = ids[i];
    if (i > 0 && j + 1 < ids.length) {
      const road = g.roads[g.roadOf[a]];
      let way = Math.sign(g.placeOf[a] - g.placeOf[ids[i - 1]]);
      if (road.loop && Math.abs(g.placeOf[a] - g.placeOf[ids[i - 1]]) > 1) way = -way;
      const through = goesOn(g, a, way) > STUB;
      const angle = wrap(bearingAlong(line, line.cum[j] + READ_FROM, line.cum[j] + READ_TO) - bearingAlong(line, line.cum[i] - READ_TO, line.cum[i] - READ_FROM));
      const size = Math.abs(angle);
      if (through || (size >= STRAIGHT && armsAt(g, ids.slice(i, j + 1)) >= 3))
        turns.push({ d: line.cum[through ? i : j], angle, turn: (angle < 0 ? -1 : 1) * (size < BEAR ? 1 : size < SHARP ? 2 : 3) });
    }
    i = j - 1;
  }
  return turns;
}

/** The route from node `from` by `hop` (road_graph's waysTo), ending at [x, z]: its line and turns, or null where no road leads. */
export function routeFrom(g: RoadGraph, hop: (number | null)[], from: number, end: Vec2): Route | null {
  if (hop[from] === null) return null;
  const ids: number[] = [];
  for (let u: number | null = from; u !== null && u !== -1; u = hop[u]) ids.push(u);
  // The end can lie just short of the last sample: stop there rather than drive past and come back.
  const [last, before] = [ids[ids.length - 1], ids[ids.length - 2]];
  if (before !== undefined && g.roadOf[last] === g.roadOf[before]) {
    const [p, q] = [g.nodes[before], g.nodes[last]];
    if ((end[0] - q[0]) * (q[0] - p[0]) + (end[1] - q[2]) * (q[2] - p[2]) < 0) ids.pop();
  }
  const line = lineOf([...ids.map((i): Vec2 => [g.nodes[i][0], g.nodes[i][2]]), end]);
  return { ...line, turns: turnsOf(g, ids, line) };
}

/**
 * Where [x, z] is on a route, looking only at its first few pieces (it starts at the nearest node):
 * { along (metres; below 0 before its start), off (metres to the side of it) }.
 */
export function alongRoute(route: Route, x: number, z: number) {
  let best = { d: Infinity, along: 0, off: 0 };
  for (let i = 1; i < Math.min(route.points.length, 4); i++) {
    const [ax, az] = route.points[i - 1];
    const dx = route.points[i][0] - ax, dz = route.points[i][1] - az;
    const long = dx * dx + dz * dz;
    if (long === 0) continue;
    const t = ((x - ax) * dx + (z - az) * dz) / long;
    const k = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - ax - dx * k, z - az - dz * k);
    // Before the start, the way to it counts as road still to drive.
    if (d < best.d) best = i === 1 && t < 0 ? { d, along: -d, off: 0 } : { d, along: route.cum[i - 1] + (route.cum[i] - route.cum[i - 1]) * k, off: d };
  }
  return { along: best.along, off: best.off };
}

/** The next turn from `along` for someone facing `heading`: { turn, d (metres to go) }, or null with none ahead or while facing back up the route. */
export function nextTurn(route: Route, along: number, heading: number) {
  if (Math.abs(wrap(bearingAlong(route, Math.max(0, along), Math.max(0, along) + 12) - heading)) > 110) return null;
  const t = route.turns.find((q) => q.d - along > 0);
  return t === undefined ? null : { turn: t.turn, d: t.d - along };
}

/** At most `most` breadcrumbs over what's left of a route, evenly spaced and at least `gap` apart. */
export function crumbsAlong(route: Route, along: number, gap: number, most: number): Vec2[] {
  const left = route.length - along;
  const step = Math.max(gap, left / most);
  const out: Vec2[] = [];
  for (let d = along + step; d < route.length && out.length < most; d += step) out.push(pointAt(route, d));
  return out;
}

/**
 * The next `most` breadcrumbs, `gap` apart. They're counted from the route's end, so they stay put on the
 * ground and go one by one as you pass them.
 */
export function crumbsAhead(route: Route, along: number, gap: number, most: number): Vec2[] {
  const out: Vec2[] = [];
  for (let k = Math.ceil((route.length - Math.max(0, along)) / gap) - 1; k > 0 && out.length < most; k--) out.push(pointAt(route, route.length - k * gap));
  return out;
}
