// A junction's table, and how its roads ease onto it (components/road.ts). A junction is one flat pad through its
// object's own place, leaning with the ground under it up to the junction's `slope`. Every road that names it, and
// every turn lane on one, works the same table out from the junction's place and the Height Map, and eases onto it:
// its height and grade over the junction's run-in, its tilt across over the last EASE metres. So the roads meet the pad
// in one plane whatever the hill does, and the pad never has to bend between roads that disagree. as_built.ts gives the
// result to everything that follows the road.
// A helper, not a component file.
import { EXACT, STEPS, alongOf, measure, pathOf, piece, within } from "../../systems/curves";

const RUN_IN = 40;              // how far out a road starts to ease its height and grade, when its junction doesn't say
const EASE = 10;                // and its tilt across
const KNOT = 5;                 // how far apart the eased curve's points are there
export const TABLE_CLIMB = 0.15; // how steeply a road may climb to a junction, on average over its run-in, past its own grade
const NEAR = 0.05;              // places along a road closer than this are one
const MEET_STEP = 0.05, MEET_HALF = 4; // the most two touching tables may differ by, and how far to each side of the road
const SLOPE = 6;                // the most a junction leans, in percent, when it doesn't say

// The table in the builder's space, where `M` takes the junction's space to it (none: the junction's own builder):
// its middle and its slope along x and z. Level with no Height Map, or where the junction stands off its edge.
export function tableOf(ground, M, junction, mouth) {
  const at = M ? [M[9], M[10], M[11]] : [0, 0, 0];
  const table = { x: at[0], y: at[1], z: at[2], b: 0, c: 0 };
  if (ground) {
    // The same places under the junction whoever asks: two rings of them in the junction's own space.
    const pts = [];
    for (const r of [mouth, mouth / 2]) for (let k = 0; k < 16; k++) {
      const x = Math.cos(k * Math.PI / 8) * r, z = Math.sin(k * Math.PI / 8) * r;
      pts.push(M ? [M[0] * x + M[6] * z, M[2] * x + M[8] * z] : [x, z]);
    }
    const heights = ground.at(pts.map((q) => [at[0] + q[0], at[2] + q[1]]));
    if (heights.every(Boolean)) {
      let hx = 0, hz = 0, xx = 0, zz = 0;
      heights.forEach((h, i) => { const [x, z] = pts[i]; hx += h.height * x; hz += h.height * z; xx += x * x; zz += z * z; });
      const b = hx / xx, c = hz / zz, steep = Math.hypot(b, c), most = (junction.slope >= 0 ? junction.slope : SLOPE) / 100;
      const k = steep > most ? most / steep : 1;
      table.b = b * k; table.c = c * k;
    }
  }
  return table;
}
export const runInOf = (junction) => (junction.run_in > 0 ? junction.run_in : RUN_IN);

// A junction as a road (or a lane on one) meets it: its table in the road's space, its mouth and its run-in. `ground`
// is the Height Map the road is laid over and `terrain` the id the road names it by. The two must name the same one, and
// the junction stand upright, or each would work out a different table; said plainly rather than left as a step.
export function joinOf(ground, terrain, j, mouth) {
  const own = j.components.junction, M = j.matrix;
  if ((own.terrain || "") !== (terrain || "")) throw new Error("\"" + j.name + "\" and the roads at it must name the same Height Map as their terrain.");
  if (Math.abs(M[1]) > 1e-3 || Math.abs(M[7]) > 1e-3) throw new Error("\"" + j.name + "\" is tilted: turn it only about its upright axis. It leans with the hill by itself, up to its slope.");
  return { id: j.id, name: j.name, table: tableOf(ground, M, own, mouth), mouth, run: runInOf(own) };
}

export const heightOn = (t, q) => t.y + t.b * (q[0] - t.x) + t.c * (q[2] - t.z);

// The stretches of a road its junctions take, from `gaps` in order along it: gaps that touch are one stretch, from its
// `first` junction's mouth to its `last`'s. Round a closed road (`loop`) one that lies over the seam is one stretch too,
// starting before 0; a road that lies in its junctions all the way round has none.
function stretches(gaps, total, loop) {
  const runs = [];
  const join = (g) => {
    const on = runs[runs.length - 1];
    if (!on || g.from > on.to + NEAR) runs.push({ ...g });
    else if (g.to > on.to) { on.to = g.to; on.last = g.last; }
  };
  for (const g of gaps) join({ from: g.from, to: g.to, first: g, last: g });
  if (!loop) return runs;
  const end = runs[runs.length - 1];
  if (runs.length > 1 && end.to > runs[0].from + total - NEAR) {
    runs.pop();
    const on = runs[0];
    on.from = end.from - total; on.first = end.first;
    if (end.to - total > on.to) { on.to = end.to - total; on.last = end.last; }
  }
  return runs[0].to - runs[0].from > total - NEAR ? [] : runs;
}

// Junctions whose mouths touch or overlap along a road have no road between them to ease along, so their tables must be
// one surface where they meet: here and to each side, out to a two-lane road's edges.
function sameWhereTheyMeet(path, gaps, total, loop) {
  gaps.forEach((a, i) => gaps.slice(i + 1).forEach((b) => {
    if (a.id === b.id) return;
    for (const lap of loop ? [0, total] : [0]) {
      const lo = Math.max(a.from + lap, b.from), hi = Math.min(a.to + lap, b.to);
      if (lo > hi + NEAR) continue;
      for (const d of [lo, hi]) {
        const f = path.at(loop ? d % total : Math.min(d, total)), flat = Math.hypot(f.right[0], f.right[2]) || 1;
        for (const side of [0, -MEET_HALF, MEET_HALF]) {
          const q = [f.position[0] + f.right[0] / flat * side, 0, f.position[2] + f.right[2] / flat * side];
          const step = Math.abs(heightOn(a.table, q) - heightOn(b.table, q));
          if (step > MEET_STEP) throw new Error("\"" + a.name + "\" and \"" + b.name + "\" meet on this road with a step of " + step.toFixed(2) + " m between them: move them apart so the road can ease from one to the other, or set both slopes to 0 and stand them at one height.");
        }
      }
    }
  }));
}

// The road's curve eased onto the tables it meets: `joins` is [{ name, table, mouth, run }] (`joinOf`), `bridge` the
// stretch a bridge takes, if any. A bridge is level across, so the road is level again where one starts.
// Answers the curve and its measure `m`; its `mouths`: where each is, its way out along the road, its table and how far out its tilt
// eases; and its `gaps`, the stretches inside its junctions, [from, to, the junction's name, its id], in metres along
// the eased curve.
export function easedCurve(curve, joins, bridge = null) {
  if (!joins.length) return { curve, m: measure(curve), mouths: [], gaps: [] };
  const m = measure(curve), path = pathOf(m);
  const gaps = [];
  for (const j of joins) for (const [from, to] of within(path, [j.table.x, j.table.y, j.table.z], j.mouth)) gaps.push({ from, to, table: j.table, run: j.run, id: j.id, name: j.name });
  gaps.sort((a, b) => a.from - b.from);
  const loop = !!curve.closed;
  // An open road that starts or ends within a few centimetres of a mouth starts or ends at it.
  if (!loop) for (const g of gaps) { if (g.from < NEAR) g.from = 0; if (g.to > m.total - NEAR) g.to = m.total; }
  const mouths = [];
  // What the road's height changes by along it: nodes of [distance, change, change a metre], a cubic between them.
  const nodes = [];
  const onto = (d, out, { table, run: full, name }, room) => {
    const f = path.at(loop ? (d + m.total) % m.total : d), run = Math.hypot(f.along[0], f.along[2]) || 1, ux = f.along[0] / run, uz = f.along[2] / run;
    const over = !bridge ? Infinity : out < 0 ? (bridge[1] <= d ? d - bridge[1] : bridge[0] < d ? 0 : Infinity) : (bridge[0] >= d ? bridge[0] - d : bridge[1] > d ? 0 : Infinity);
    if (over < 1 && Math.abs(table.c * ux - table.b * uz) > 0.005) throw new Error("The bridge reaches a junction that leans across it: end it further out, or set the junction's slope to 0.");
    mouths.push({ p: f.position, u: [out * ux, 0, out * uz], table, ease: Math.max(0.5, Math.min(EASE, room, over)) });
    const rise = heightOn(table, f.position) - f.position[1];
    // The junction itself says when it stands too far off for its whole run-in (junction.ts); only the road knows when
    // it has less than that, with another junction or its own end close by.
    if (room < full && Math.abs(rise) > TABLE_CLIMB * room) throw new Error("\"" + name + "\" stands " + Math.abs(rise).toFixed(1) + " m " + (rise > 0 ? "above" : "below") + " this road, which has only " + room.toFixed(0) + " m to reach it before it must ease to the next junction or its own end: move it " + (rise > 0 ? "down" : "up") + " to the road's height, or give the road more room.");
    return [d, rise, table.b * ux + table.c * uz - f.along[1] / run];
  };
  // Two junctions share the road between them. Where their mouths touch there is none, and the two are one stretch. A
  // closed road has no end: its last junction's neighbour is its first.
  sameWhereTheyMeet(path, gaps, m.total, loop);
  const runs = stretches(gaps, m.total, loop);
  runs.forEach((g, i) => {
    const last = runs[runs.length - 1];
    const before = i ? (g.from - runs[i - 1].to) / 2 : loop ? (g.from + m.total - last.to) / 2 : g.from;
    const after = i + 1 < runs.length ? (runs[i + 1].from - g.to) / 2 : loop ? (runs[0].from + m.total - g.to) / 2 : m.total - g.to;
    const a = loop || g.from > 0 ? onto(g.from, -1, g.first, before) : null, b = loop || g.to < m.total ? onto(g.to, 1, g.last, after) : null;
    if (!a && !b) return;
    if (a) nodes.push([g.from - Math.min(g.first.run, before), 0, 0], a);
    // A road that ends inside the junction carries straight on from its one mouth.
    else nodes.push([0, b[1] - b[2] * b[0], b[2]]);
    if (b) nodes.push(b, [g.to + Math.min(g.last.run, after), 0, 0]);
    else nodes.push([m.total, a[1] + a[2] * (m.total - a[0]), a[2]]);
  });
  if (!nodes.length) return { curve, m, mouths, gaps: gaps.map((g) => [g.from, g.to, g.name, g.id]) };
  // Round a closed road the same changes come again a lap later and a lap before, so a run-in carries on over its seam.
  if (loop) {
    const lap = (by) => nodes.map(([d, c, g]) => [d + by, c, g]);
    nodes.splice(0, nodes.length, ...lap(-m.total), ...nodes, ...lap(m.total));
  }
  const change = (d) => {
    const i = nodes.findIndex((q) => q[0] > d);
    if (i === 0) return [0, 0];
    if (i < 0) { const e = nodes[nodes.length - 1]; return d - e[0] < 1e-6 ? [e[1], e[2]] : [0, 0]; }
    const [d0, c0, g0] = nodes[i - 1], [d1, c1, g1] = nodes[i], R = d1 - d0, t = (d - d0) / R;
    return [
      c0 * (1 + 2 * t) * (1 - t) ** 2 + g0 * R * t * (1 - t) ** 2 + c1 * t * t * (3 - 2 * t) + g1 * R * t * t * (t - 1),
      (c1 - c0) / R * 6 * t * (1 - t) + g0 * (1 - t) * (1 - 3 * t) + g1 * t * (3 * t - 2),
    ];
  };
  const cuts = [0];
  const cutAt = (d) => { if (d - cuts[cuts.length - 1] > NEAR && d <= m.total) cuts.push(d); };
  nodes.forEach((q, i) => {
    if (i && (q[1] || q[2] || nodes[i - 1][1] || nodes[i - 1][2])) {
      const d0 = nodes[i - 1][0], n = Math.max(1, Math.ceil((q[0] - d0) / KNOT));
      for (let k = 1; k < n; k++) cutAt(d0 + (q[0] - d0) * k / n);
    }
    cutAt(q[0]);
  });
  if (m.total - cuts[cuts.length - 1] > NEAR) cuts.push(m.total); else cuts[cuts.length - 1] = m.total;
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  const points = [], at = [0];                // `at`: which of the points stands at each cut
  for (let k = 0; k + 1 < cuts.length; k++) {
    const pts = piece(m, cuts[k], cuts[k + 1], EXACT), along = alongOf(pts, cuts[k], cuts[k + 1]);
    pts.forEach((q, i) => {
      const [c, g] = change(along[i]);
      q.position = [q.position[0], r5(q.position[1] + c), q.position[2]];
      const lift = (h, way) => [h[0], r5(h[1] + way * g * Math.hypot(h[0], h[2])), h[2]];
      q.handle_in = lift(q.handle_in, -1); q.handle_out = lift(q.handle_out, 1);
      if (i === 0 && points.length) points[points.length - 1].handle_out = q.handle_out;
      else points.push(q);
    });
    at.push(points.length - 1);
  }
  // Climbing to a junction makes the road longer, so its junctions stand further along the eased curve. Every mouth is at
  // a cut, or within a few centimetres of one.
  const eased = { closed: false, points }, em = measure(eased);
  const on = (d) => {
    let k = 0;
    while (k + 1 < cuts.length && Math.abs(cuts[k + 1] - d) <= Math.abs(cuts[k] - d)) k++;
    return (at[k] ? em.lengths[at[k] * STEPS - 1] : 0) + d - cuts[k];
  };
  return { curve: eased, m: em, mouths, gaps: gaps.map((g) => [on(g.from), on(g.to), g.name, g.id]) };
}

// How far a point of the road (its frame: position, up and right) has eased across onto a table, 0 to 1, and the
// slope across it that lays it there: full at the mouth, nothing by the mouth's `ease` metres out.
export function easeAt(mouths, frame) {
  let near = null;
  for (const q of mouths) {
    const x = frame.position[0] - q.p[0], z = frame.position[2] - q.p[2], out = x * q.u[0] + z * q.u[2], far = Math.hypot(x, z);
    // A metre inside a mouth is the junction's own: past that it's the mouth across from it that counts.
    if (out >= q.ease || out < -1 || far > 1.5 * q.ease + 1) continue;
    if (!near || far < near.far) near = { q, out, far };
  }
  if (!near) return { level: 0, lean: 0 };
  const { q: { table, ease }, out } = near, t = out <= 0 ? 1 : 1 - out / ease, level = t * t * (3 - 2 * t);
  const { right: r, up } = frame, rise = (v) => v[1] - table.b * v[0] - table.c * v[2];
  return { level, lean: -level * rise(r) / rise(up) };
}
// A section's outline leaning `k` up per metre across. A whole section's bottom stays where it is (`keep`).
export function leaning(outline, k, keep = true) {
  if (!k) return outline;
  const low = keep ? Math.min(...outline.map((q) => q[1])) : -Infinity;
  return outline.map(([a, b]) => [a, b <= low + 1e-6 ? b : Math.round((b + k * a) * 1000) / 1000]);
}
