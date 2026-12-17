// The ground laid level between two close roads (components/road.ts, `road_fill`).
// A helper, not a component file.
import { nearestAlong, piece } from "./curves";
import { REACH_ACROSS, REACH_BURY, across, groundOf } from "./ground_fit";
import { roadAsBuilt } from "./as_built";
import { easeAt } from "./junction_table";
import { GRASS, isNatural, laidProfile } from "./profiles";
import { CUT_H, topChain } from "./sections";

// ---- The ground between two close roads ------------------------------------------------------------
// Where two roads run side by side closer than their banks' width, the ground between them was left as it
// was: a ditch along one road's shoulder against a ridge of ground, or a V where two banks met (Home Farm's
// On-ramp beside the Ring). `road_fill` goes on the ground object the roads name as their `ground`, and
// reads every one of them from its back-references. Along each stretch where two roads are nearly parallel
// and the gap between their shoulders' outer edges is under `reach`, it lays the ground between level: a
// straight line from one shoulder's edge to the other's, cut down to where the ground stands above it and
// filled up to where it lies below. Roads further apart, roads that cross, bridges, and gaps steeper than
// `steep` across (one road well above the other) are left alone, so nothing is laid for them. The object
// must be unscaled (a group, or a Height Map at scale 1): on a scaled one it lays nothing.
const FILL_STEP = 4, FILL_PARALLEL = Math.cos(25 * Math.PI / 180), FILL_BRIDGE = 15;
export function buildFill(fill, object) {
  const reach = fill.reach > 0 ? fill.reach : 12, steep = fill.steep > 0 ? fill.steep : 0.5;
  const ground = groundOf(object);
  const unseen = (field, road) => "\"" + road + "\" meets a junction, its " + field + ", that doesn't name this ground: set the junction's ground to it too, or clear it on the road if it is gone.";
  // Every road naming this object as its ground, sampled every FILL_STEP metres.
  const roads = [];
  for (const b of object.backRefs || []) {
    if (b.component !== "road" || b.field !== "ground") continue;
    const c = b.components || {};
    if (!c.curve || !c.road || !c.curve.points || c.curve.points.length < 2) continue;
    // Roads come through in this object's space: on a scaled object (a stretched ground box) every distance
    // would be wrong, and what's laid would stretch with it. Lay nothing there.
    const M = b.matrix, col = (k) => Math.hypot(M[3 * k], M[3 * k + 1], M[3 * k + 2]);
    if ([0, 1, 2].some((k) => Math.abs(col(k) - 1) > 1e-3)) return [];
    // The road as it is built, eased onto its junctions, which this sees because they name it as their ground too.
    const { m, path, mouths } = roadAsBuilt(object, b, object.refs.terrain && object.refs.terrain.id, unseen);
    const chain = topChain(laidProfile(c.road, ground), isNatural(c.road));
    const [sx, sy] = chain[chain.length - 1];               // the shoulder's outer edge, from the middle
    const br = c.road.bridge_to > c.road.bridge_from && c.road.bridge_to > 0 ? [c.road.bridge_from - FILL_BRIDGE, c.road.bridge_to + FILL_BRIDGE] : null;
    const samples = [];
    for (let d = 0; d <= m.total; d += FILL_STEP) {
      const f = path.at(d);
      samples.push({ d, x: f.position[0], y: f.position[1], z: f.position[2], lean: easeAt(mouths, f).lean, rx: f.right[0], rz: f.right[2], ax: f.along[0], az: f.along[2], off: !!(br && d > br[0] && d < br[1]) });
    }
    roads.push({ id: b.id, m, path, mouths, sx, sy, samples, cutting: typeof c.road.terrain === "string" });
  }
  if (roads.length < 2) return [];
  // A grid of every sample, so each finds its near neighbours on the other roads quickly.
  const CELL = 30, grid = new Map(), key = (x, z) => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
  roads.forEach((r, i) => r.samples.forEach((s, k) => {
    const g = key(s.x, s.z);
    if (!grid.has(g)) grid.set(g, []);
    grid.get(g).push([i, k]);
  }));
  // How high a road's shoulder's outer edge is at one of its samples, on the side `l` metres to its right (left: under 0):
  // it leans with the road near a junction.
  const edgeOf = (road, s, l) => s.y + road.sy + s.lean * Math.sign(l) * road.sx;
  // How the gap between road A at sample s and road B at sample t is: null when it isn't one to lay.
  const gapOf = (A, s, B, t) => {
    if (s.off || t.off) return null;
    if (Math.abs(s.ax * t.ax + s.az * t.az) < FILL_PARALLEL) return null;       // crossing, not side by side
    const dx = t.x - s.x, dz = t.z - s.z, D = Math.hypot(dx, dz);
    const l = dx * s.rx + dz * s.rz;
    if (Math.abs(l) < 0.9 * D) return null;                                     // ahead, not beside
    const gap = Math.abs(l) - A.sx - B.sx;
    if (gap < 0.3 || gap > reach) return null;
    const hA = edgeOf(A, s, l), hB = edgeOf(B, t, -(dx * t.rx + dz * t.rz));
    if (Math.abs(hA - hB) > steep * gap) return null;
    return { l, gap, hA, hB };
  };
  // For each sample of each road, the nearest sample on another road that makes a gap to lay. A pair is laid
  // along the road with the smaller id, so it's laid once.
  const out = [];
  let runs = 0;
  roads.forEach((A, i) => {
    let run = null;
    const flush = () => {
      if (run && run.k1 > run.k0) out.push(...layFill(A, roads[run.j], run, reach, gapOf, ++runs, ground));
      run = null;
    };
    A.samples.forEach((s, k) => {
      const gx = Math.floor(s.x / CELL), gz = Math.floor(s.z / CELL);
      let best = null;
      for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
        for (const [j, kk] of grid.get(ix + "," + iz) || []) {
          if (j === i) continue;
          const B = roads[j], t = B.samples[kk];
          const D = Math.hypot(t.x - s.x, t.z - s.z);
          if (D > A.sx + B.sx + reach + 1) continue;
          if (!best || D < best.D) best = { j, kk, D };
        }
      }
      const ok = best && A.id < roads[best.j].id && gapOf(A, s, roads[best.j], roads[best.j].samples[best.kk]);
      if (ok && run && run.j === best.j && run.k1 === k - 1) run.k1 = k;
      else { flush(); if (ok) run = { j: best.j, k0: k, k1: k }; }
    });
    flush();
  });
  return out;
}

// One stretch of level ground between road A and road B, from A's sample k0 to k1: a cut down to the line
// between the two shoulders' outer edges (where the ground stands above it), then a fill up to it. One sample
// on past each end its line sinks below both shoulders and the cut rises above them, so both ease out.
function layFill(A, B, run, reach, gapOf, n, ground) {
  const d0 = Math.max(0, A.samples[run.k0].d - FILL_STEP), d1 = Math.min(A.m.total, A.samples[run.k1].d + FILL_STEP);
  // B's nearest sample to a point, and the gap there.
  // B's point beside a point of A: where A's sideways line through it crosses B (B's samples joined
  // straight). Not B's nearest point: where B runs at an angle that lies metres ahead, and the gap measured to
  // it came out short. Answers B's point there and how far along A's right it is, or null.
  const crossB = (s) => {
    const S = B.samples;
    let best = null;
    for (let i = 0; i + 1 < S.length; i++) {
      const a = S[i], b = S[i + 1];
      // s + u·r = a + v·(b − a), in x and z.
      const ex = b.x - a.x, ez = b.z - a.z;
      const den = s.rx * ez - s.rz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const wx = a.x - s.x, wz = a.z - s.z;
      const u = (wx * ez - wz * ex) / den, v = (wx * s.rz - wz * s.rx) / den;
      if (v < 0 || v > 1 || Math.abs(u) > A.sx + B.sx + reach + 30) continue;
      if (best && Math.abs(u) >= Math.abs(best.l)) continue;
      const lerp = (p, q) => p + (q - p) * v;
      best = { l: u, t: { x: lerp(a.x, b.x), y: lerp(a.y, b.y), z: lerp(a.z, b.z), lean: lerp(a.lean, b.lean), rx: lerp(a.rx, b.rx), rz: lerp(a.rz, b.rz), ax: lerp(a.ax, b.ax), az: lerp(a.az, b.az), off: a.off || b.off } };
    }
    return best;
  };
  const points = [];
  for (let a = d0; a < d1 - 0.01; a += FILL_STEP) {
    const pts = piece(A.m, a, Math.min(d1, a + FILL_STEP));
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    for (const q of pts) points.push(q);
  }
  if (points.length < 2) return [];
  const r = (v) => Math.round(v * 1000) / 1000;
  const cutPts = [];
  let side = 0;
  for (const q of points) {
    const along = nearestAlong(A.m, q.position, d0, d1);
    const f = A.path.at(along);
    const s = { x: f.position[0], y: f.position[1], z: f.position[2], lean: easeAt(A.mouths, f).lean, rx: f.right[0], rz: f.right[2], ax: f.along[0], az: f.along[2], off: false };
    const c = crossB(s);
    // B's shoulder edge is B.sx from its middle square to B; along A's sideways line that's B.sx / cos.
    const cos = c ? Math.max(0.5, Math.abs(s.rx * c.t.rx + s.rz * c.t.rz)) : 1;
    let g = c && gapOf(A, s, B, c.t);
    if (g) side = Math.sign(g.l);
    if (!side) side = c ? Math.sign(c.l) || 1 : 1;
    if (!g) {
      // Past the stretch: carry the last side, sunk (the fill) and raised (the cut), so both ease out.
      const l = c ? Math.abs(c.l) : A.sx + B.sx / cos + 0.3;
      g = { l: side * Math.max(l, A.sx + B.sx / cos + 0.3), hA: s.y + A.sy, hB: (c ? c.t.y : s.y) + B.sy, end: true };
    }
    // Across A, from its shoulder's edge to B's: a little into each, so the laid ground meets them.
    const inner = side * (A.sx - 0.3), outer = side * (Math.abs(g.l) - B.sx / cos + 0.3);
    let hIn = g.hA - s.y, hOut = g.hB - s.y;
    const low = Math.min(hIn, hOut), high = Math.max(hIn, hOut);
    const xl = Math.min(inner, outer), xr = Math.max(inner, outer);
    const hl = xl === inner ? hIn : hOut, hr = xl === inner ? hOut : hIn;
    const sink = g.end ? 1.0 : 0, lift = g.end ? 0.8 : 0;
    q.section = [[r(xl), r(low - 3)], [r(xr), r(low - 3)], [r(xr), r(hr - sink)], [r(xl), r(hl - sink)]];
    q._f = f;
    cutPts.push({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out,
      section: [[r(xl), r(hl + lift)], [r(xr), r(hr + lift)], [r(xr), r(high + CUT_H)], [r(xl), r(high + CUT_H)]] });
  }
  // Over a Height Map (`ground`) the bottom also lies REACH_BURY under the lowest ground across the gap, so
  // where the ground falls away between the roads the ground meets the fill's sides, not its underside.
  if (ground) {
    const under = [], of = [];
    points.forEach((q, i) => {
      const [[xl], [xr]] = q.section;
      const cnt = Math.max(1, Math.ceil((xr - xl) / REACH_ACROSS));
      for (let j = 0; j <= cnt; j++) {
        const at = across(q._f, xl + ((xr - xl) * j) / cnt, 0);
        under.push([at[0], at[2]]);
        of.push([i, at[1]]);
      }
    });
    const lows = points.map(() => Infinity);
    ground.at(under).forEach((g, j) => { if (g) lows[of[j][0]] = Math.min(lows[of[j][0]], g.height - REACH_BURY - of[j][1]); });
    points.forEach((q, i) => {
      const b = r(Math.min(q.section[0][1], lows[i]));
      q.section[0][1] = b;
      q.section[1][1] = b;
    });
  }
  for (const q of points) delete q._f;
  const kids = [];
  if (A.cutting || B.cutting) {
    kids.push({ name: "level cut " + n, components: {
      world_shape: { shape: "Sweep", operation: "Subtract", outline: cutPts[cutPts.length - 1].section, follow: "Upright", rings: "Square", interval: 1 },
      curve: { closed: false, points: cutPts },
    } });
  }
  const shape = { shape: "Sweep", outline: points[points.length - 1].section, follow: "Upright", rings: "Square", interval: 1, faces: {} };
  kids.push({ name: "level fill " + n, components: { world_shape: shape, curve: { closed: false, points }, material: { asset: GRASS } } });
  return kids;
}
