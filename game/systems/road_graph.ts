// The county's roads as a graph, for routes along them (systems/map.ts). Pure: it registers no system,
// so the tests read it too (tests/route.ts).
//
// Each road is its centre line sampled every 10 m or so, and every sample is a node that belongs to that
// one road. Where two roads meet (they cross, or one ends beside the other) a link joins a node of each.
// Heights must agree, so a bridge never joins the road under it.

import type { GraphRoad, Road, RoadGraph, Vec2, Vec3 } from "../data/shapes";

/** How fast each kind of road is driven, in metres a second: what makes one way quicker than another. */
export const FREEWAY = 33;
export const LANE = 16;
/** Roads whose heights differ by more than this pass over each other, in metres. */
const SAME_LEVEL = 2.5;
/** How far past the two roads' edges a road's end still counts as meeting another, in metres. */
const REACH = 8;
/** A point this close to a sample uses it rather than adding one, in metres. */
const ON_IT = 1;

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Where segment ab crosses segment cd, seen from above: [along ab, along cd] from 0 to 1, or null. */
function crossing(a: Vec3, b: Vec3, c: Vec3, d: Vec3): Vec2 | null {
  const rx = b[0] - a[0], rz = b[2] - a[2], sx = d[0] - c[0], sz = d[2] - c[2];
  const k = rx * sz - rz * sx;
  if (Math.abs(k) < 1e-9) return null;
  const u = ((c[0] - a[0]) * sz - (c[2] - a[2]) * sx) / k;
  const v = ((c[0] - a[0]) * rz - (c[2] - a[2]) * rx) / k;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [u, v] : null;
}

/** The point of a road's line nearest `p` at its level: { d, s (segment and share of it), at }, or null. */
function nearestOn(line: Vec3[], p: Vec3) {
  let best: { d: number; s: number; at: Vec3 } | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const x = b[0] - a[0], z = b[2] - a[2];
    const long = x * x + z * z;
    const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[2] - a[2]) * z) / long));
    const at = mix(a, b, t);
    const d = flat(at, p);
    if (Math.abs(at[1] - p[1]) <= SAME_LEVEL && (best === null || d < best.d)) best = { d, s: i - 1 + t, at };
  }
  return best;
}

/** A road's box seen from above, to skip the ones that can't meet. */
function boxOf(line: Vec3[]) {
  const xs = line.map((p) => p[0]), zs = line.map((p) => p[2]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/** A place on a road while the graph is made: how far along its list, where, and its node once it has one. */
type Sample = { s: number; at: Vec3; id: number };

/**
 * The graph of `roads`, each { points: [[x, y, z], ...], width, speed }:
 * - nodes: every node's [x, y, z]; roadOf and placeOf: which road it is on, and where in that road's list
 * - next: every node's neighbours, [node, seconds]
 * - roads: each road's { ids, cum (metres along to each), loop (its ends meet) }
 */
export function buildGraph(roads: Road[]): RoadGraph {
  // Where roads meet: [road, s, road, s], s the segment and the share of it.
  const meets: [road: number, s: number, other: number, t: number][] = [];
  const boxes = roads.map((r) => boxOf(r.points));
  const apart = (i: number, j: number) => boxes[i][0] > boxes[j][2] || boxes[j][0] > boxes[i][2] || boxes[i][1] > boxes[j][3] || boxes[j][1] > boxes[i][3];
  const crossings: [at: Vec3, road: number][][] = roads.map(() => []);
  for (let i = 0; i < roads.length; i++) for (let j = i + 1; j < roads.length; j++) {
    if (apart(i, j)) continue;
    const A = roads[i].points, B = roads[j].points;
    const found: Vec3[] = [];
    for (let m = 1; m < A.length; m++) for (let n = 1; n < B.length; n++) {
      const at = crossing(A[m - 1], A[m], B[n - 1], B[n]);
      if (at === null) continue;
      const p = mix(A[m - 1], A[m], at[0]), q = mix(B[n - 1], B[n], at[1]);
      // A crossing at a sample shows on both segments beside it: keep one.
      if (Math.abs(p[1] - q[1]) > SAME_LEVEL || found.some((f) => flat(f, p) < 3 * ON_IT)) continue;
      found.push(p);
      crossings[i].push([p, j]);
      crossings[j].push([p, i]);
      meets.push([i, m - 1 + at[0], j, n - 1 + at[1]]);
    }
  }
  const loops = roads.map((r) => r.points.length > 3 && flat(r.points[0], r.points[r.points.length - 1]) < ON_IT);
  // A road's end joins the nearest road beside it, unless the two already cross just there.
  roads.forEach((r, i) => {
    if (loops[i]) return;
    for (const s of [0, r.points.length - 1]) {
      const p = r.points[s];
      let best: { d: number; s: number; j: number } | null = null;
      for (let j = 0; j < roads.length; j++) {
        const o = roads[j];
        if (j === i) continue;
        const reach = r.width / 2 + o.width / 2 + REACH;
        if (crossings[i].some(([q, other]) => other === j && flat(p, q) < reach)) continue;
        const near = nearestOn(o.points, p);
        if (near !== null && near.d < reach && (best === null || near.d < best.d)) best = { d: near.d, s: near.s, j };
      }
      if (best !== null) meets.push([i, s, best.j, best.s]);
    }
  });

  // Each road's samples, with one added wherever another road meets it between two.
  const g: RoadGraph = { nodes: [], next: [], roadOf: [], placeOf: [], roads: [] };
  const lists: Sample[][] = roads.map((r) => r.points.map((at, s) => ({ s, at, id: -1 })));
  const sampleAt = (r: number, s: number) => {
    const list = lists[r], line = roads[r].points;
    const k = Math.min(line.length - 2, Math.floor(s));
    const at = mix(line[k], line[k + 1], s - k);
    const near = list.find((q) => Math.abs(q.s - s) <= 1 && flat(q.at, at) < ON_IT);
    if (near !== undefined) return near;
    const made: Sample = { s, at, id: -1 };
    list.push(made);
    return made;
  };
  const links = meets.map(([i, s, j, t]) => [sampleAt(i, s), sampleAt(j, t)]);
  const join = (a: number, b: number, seconds: number) => {
    g.next[a].push([b, seconds]);
    g.next[b].push([a, seconds]);
  };
  lists.forEach((list, r) => {
    list.sort((a, b) => a.s - b.s);
    const road: GraphRoad = { ids: [], cum: [], loop: loops[r] };
    list.forEach((q, k) => {
      q.id = g.nodes.length;
      g.nodes.push(q.at);
      g.next.push([]);
      g.roadOf.push(r);
      g.placeOf.push(k);
      road.ids.push(q.id);
      const d = k === 0 ? 0 : flat(q.at, list[k - 1].at);
      road.cum.push(k === 0 ? 0 : road.cum[k - 1] + d);
      if (k > 0) join(list[k - 1].id, q.id, d / roads[r].speed);
    });
    if (road.loop) join(road.ids[0], road.ids[road.ids.length - 1], 0);
    g.roads.push(road);
  });
  for (const [a, b] of links) join(a.id, b.id, flat(a.at, b.at) / LANE);
  return g;
}

/** The node nearest [x, y, z], counting height past 3 m four times over, so a bridge isn't the road below; `y` null for the nearest from above. */
export function nearestNode(g: RoadGraph, x: number, y: number | null, z: number): number {
  let best = -1;
  let bestD = Infinity;
  g.nodes.forEach((p, i) => {
    const d = Math.hypot(p[0] - x, p[2] - z) + (y === null ? 0 : Math.max(0, Math.abs(p[1] - y) - 3) * 4);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** The quickest way to node `to` from everywhere: each node's next node, -1 at `to`, and null where no road leads. */
export function waysTo(g: RoadGraph, to: number): (number | null)[] {
  const time = g.nodes.map(() => Infinity);
  const hop: (number | null)[] = g.nodes.map(() => null);
  time[to] = 0;
  hop[to] = -1;
  const heap = [[0, to]];
  const swap = (a: number, b: number) => { const t = heap[a]; heap[a] = heap[b]; heap[b] = t; };
  while (heap.length > 0) {
    const [t, u] = heap[0];
    const last = heap[heap.length - 1];
    heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        if (l >= heap.length) break;
        const c = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (heap[i][0] <= heap[c][0]) break;
        swap(i, c);
        i = c;
      }
    }
    if (t > time[u]) continue;
    for (const [v, s] of g.next[u]) {
      if (t + s >= time[v]) continue;
      time[v] = t + s;
      hop[v] = u;
      heap.push([time[v], v]);
      for (let i = heap.length - 1; i > 0;) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        swap(i, up);
        i = up;
      }
    }
  }
  return hop;
}

/** How far a node's road goes on from it, in metres: `way` 1 towards the end of its line, -1 towards its start. */
export function goesOn(g: RoadGraph, node: number, way: number): number {
  const road = g.roads[g.roadOf[node]];
  if (road.loop) return Infinity;
  const at = road.cum[g.placeOf[node]];
  return way > 0 ? road.cum[road.cum.length - 1] - at : at;
}
