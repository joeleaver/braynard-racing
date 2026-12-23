// The shapes a junction's pad is made of: its outline, corners, islands and crossings (junction.ts).
// A helper, not a component file.
import { arcCurve } from "./corner_curve";
import { add, len, scaled, split, sub } from "../../systems/curves";
import { fitBanks, pointFrames } from "./ground_fit";
import { GRASS } from "./profiles";
import { shoulderOut } from "./sections";

// ---- Junctions ----------------------------------------------------------------------------------
export const flat = (v) => { const l = Math.hypot(v[0], v[2]); return l > 0 ? [v[0] / l, 0, v[2] / l] : [1, 0, 0]; };
export const dotXZ = (a, b) => a[0] * b[0] + a[2] * b[2];

const r2 = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

// Where two lines cross, in x and z: p + u·t = q + w·s. Answers [t, s], or null when they run parallel.
function cross2(p, u, q, w) {
  const det = u[0] * -w[2] - u[2] * -w[0];
  if (Math.abs(det) < 1e-6) return null;
  const ox = q[0] - p[0], oz = q[2] - p[2];
  return [(ox * -w[2] - oz * -w[0]) / det, (u[0] * oz - u[2] * ox) / det];
}

// The outline round the arms, at `widen` metres beyond each deck's edge, with corners of `radius`
// (less `widen`, so the corners of a verge ring share their centres with the pad's). Each mouth is
// carried `reach` metres out along its arm, into the road, so the pad covers the road's end.
export function outlineOf(arms, widen, radius, reach) {
  const ring = [];
  const n = arms.length;
  // Each arm's two edges, as seen going round: its "back" edge (towards the arm before) and its "front"
  // edge (towards the arm after), the front being to the right of its heading.
  const edges = arms.map((arm) => {
    const left = [-arm.u[2], 0, arm.u[0]];
    const hb = arm.half + widen + (arm.wBack || 0), hf = arm.half + widen + (arm.wFront || 0);
    return { back: add(arm.p, scaled(left, -hb)), front: add(arm.p, scaled(left, hf)) };
  });
  // Two arms so close that their decks overlap at the mouths: their edges cross outside the circle,
  // and the pad runs out to where they cross, so the outline never crosses itself. (A larger `mouth`
  // gives them room for a corner.)
  const hits = arms.map((arm, i) => {
    const next = arms[(i + 1) % n], e = edges[i], en = edges[(i + 1) % n];
    return n < 2 ? null : cross2(e.front, arm.u, en.back, next.u);
  });
  const mouthEnd = (i, side) => {
    const arm = arms[i], e = edges[i];
    const hit = side === "front" ? hits[i] : hits[(i + n - 1) % n];
    if (hit && hit[0] >= 0 && hit[1] >= 0) {
      return side === "front" ? add(e.front, scaled(arm.u, Math.max(hit[0], reach))) : add(e.back, scaled(arm.u, Math.max(hit[1], reach)));
    }
    return add(side === "front" ? e.front : e.back, scaled(arm.u, reach));
  };
  // Each corner's run, from one arm's front mouth end to the next arm's back mouth end, and its radius.
  ring.corners = [];
  for (let i = 0; i < n; i++) {
    const arm = arms[i];
    ring.push(mouthEnd(i, "back"), mouthEnd(i, "front"));
    const corner = { from: i, points: [ring[ring.length - 1]], radius: Infinity };
    ring.corners.push(corner);
    if (n < 2) break;
    const next = arms[(i + 1) % n], e = edges[i];
    // The corner between this arm's front edge and the next arm's back edge.
    const hit = hits[i];
    const r = Math.max(0, radius - widen);
    if (hit && hit[0] < 0 && hit[1] < 0 && r > 0.05) {
      // The edge lines meet inside, -t and -s metres in from the two mouths.
      const q = add(e.front, scaled(arm.u, hit[0]));
      const ta = -hit[0], tb = -hit[1];
      const cos = Math.max(-0.999, Math.min(0.999, dotXZ(arm.u, next.u)));
      const theta = Math.acos(cos);
      const tan = Math.tan(theta / 2);
      const rr = Math.min(r, Math.min(ta, tb) * tan);
      const t = rr / tan;
      const bis = flat(add(arm.u, next.u));
      const centre = add(q, scaled(bis, rr / Math.sin(theta / 2)));
      const t1 = add(q, scaled(arm.u, t)), t2 = add(q, scaled(next.u, t));
      const a1 = Math.atan2(t1[2] - centre[2], t1[0] - centre[0]);
      let sweep = Math.atan2(t2[2] - centre[2], t2[0] - centre[0]) - a1;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      ring.push(t1);
      corner.points.push(t1);
      corner.radius = rr;
      const steps = Math.max(4, Math.ceil(Math.abs(sweep) * rr / 0.75));
      for (let k = 1; k < steps; k++) {
        const ang = a1 + sweep * (k / steps);
        const q2 = [centre[0] + Math.cos(ang) * rr, 0, centre[2] + Math.sin(ang) * rr];
        ring.push(q2);
        corner.points.push(q2);
      }
      ring.push(t2);
      corner.points.push(t2);
    }
    // Otherwise the edges part (the straight side of a T, a wide bend): the outline runs straight on
    // from this mouth to the next.
  }
  if (n >= 2) ring.corners.forEach((c, i) => c.points.push(mouthEnd((i + 1) % n, "back")));
  return ring;
}

// An Extrude's outline, counter-clockwise seen from above, about `at`.
function extrudeOutline(ring, at) {
  let outline = ring.map((q) => r2([q[0] - at[0], q[2] - at[2]]));
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const u = outline[i], v = outline[(i + 1) % outline.length];
    area += u[0] * v[1] - v[0] * u[1];
  }
  if (area > 0) outline = outline.reverse();
  return outline;
}

// A flat Extrude laid on the plane y = top + b·x + c·z: where it stands, how it's turned (Euler
// degrees, Y then X then Z, as a built child takes them) and its outline in its own space.
export function onPlane(ring, top, b, c, depth) {
  const len = Math.hypot(b, 1, c);
  const N = [-b / len, 1 / len, -c / len];
  const rz = Math.asin(-N[0]), rx = Math.atan2(N[2], N[1]);
  const O = [0, top, 0];
  // Into the shape's own space: undo X, then undo Z.
  const local = (P) => {
    const d = sub(P, O);
    const cx = Math.cos(-rx), sx = Math.sin(-rx);
    const e = [d[0], d[1] * cx - d[2] * sx, d[1] * sx + d[2] * cx];
    const cz = Math.cos(-rz), sz = Math.sin(-rz);
    return [e[0] * cz - e[1] * sz, e[0] * sz + e[1] * cz, e[2]];
  };
  const pts = ring.map((q) => local([q[0], top + b * q[0] + c * q[2], q[2]]));
  return {
    position: sub(O, scaled(N, depth / 2)).map((x) => Math.round(x * 10000) / 10000),
    rotation: [rx * 180 / Math.PI, 0, rz * 180 / Math.PI].map((x) => Math.round(x * 10000) / 10000),
    outline: extrudeOutline(pts, [0, 0, 0]),
    // A point of the junction's space (on the plane) into the shape's own space, for its material values.
    local: (P) => local([P[0], top + b * P[0] + c * P[2], P[2]]),
  };
}

// A roundabout's outline: the ring's outer circle (radius `outer` + widen) joined to each arm's edges by
// an arc of `flare` (less widen) tangent to both the edge and the circle, the arms carried `reach`
// metres out past their mouths. Answers the ring of points (going round as outlineOf does) with
// `corners`: each run from one arm's front mouth end round the circle to the next arm's back mouth end.
export function roundaboutOutline(arms, widen, outer, flare, reach) {
  const R = outer + widen, rf = Math.max(0.5, flare - widen), n = arms.length;
  const ring = [];
  ring.corners = [];
  const ang = (p) => Math.atan2(p[2], p[0]);
  const arcPts = (c, r, a1, a2, step) => {
    let sweep = a2 - a1;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const k = Math.max(2, Math.ceil(Math.abs(sweep) * r / step));
    const out = [];
    for (let i = 1; i < k; i++) {
      const a = a1 + sweep * (i / k);
      out.push([c[0] + Math.cos(a) * r, 0, c[2] + Math.sin(a) * r]);
    }
    return out;
  };
  // The fillet from one edge of an arm to the circle: the points from the edge's tangent point to the
  // circle's, or null when the edge passes too far out to meet it.
  const fillet = (arm, side) => {
    const left = [-arm.u[2], 0, arm.u[0]];
    const sgn = side === "front" ? 1 : -1;
    const h = arm.half + widen + (side === "front" ? (arm.wFront || 0) : (arm.wBack || 0));
    const E = add(arm.p, scaled(left, sgn * h));
    const nrm = scaled(left, sgn);
    const A = add(E, scaled(nrm, rf));
    const au = dotXZ(A, arm.u), aa = A[0] * A[0] + A[2] * A[2];
    const disc = au * au - aa + (R + rf) * (R + rf);
    if (disc < 0) return null;
    const t = au - Math.sqrt(disc);
    if (t < -reach) return null;
    const C = sub(A, scaled(arm.u, t));
    const Tl = sub(E, scaled(arm.u, t));
    const cl = Math.hypot(C[0], C[2]);
    const Tc = [C[0] * R / cl, 0, C[2] * R / cl];
    const pts = [Tl].concat(arcPts(C, rf, Math.atan2(Tl[2] - C[2], Tl[0] - C[0]), Math.atan2(Tc[2] - C[2], Tc[0] - C[0]), 0.75), [Tc]);
    return { E, pts, Tc };
  };
  const ends = arms.map((arm) => ({ front: fillet(arm, "front"), back: fillet(arm, "back") }));
  for (let i = 0; i < n; i++) {
    const arm = arms[i], next = arms[(i + 1) % n];
    const left = [-arm.u[2], 0, arm.u[0]];
    const hb = arm.half + widen + (arm.wBack || 0), hf = arm.half + widen + (arm.wFront || 0);
    const backEnd = add(add(arm.p, scaled(left, -hb)), scaled(arm.u, reach));
    const frontEnd = add(add(arm.p, scaled(left, hf)), scaled(arm.u, reach));
    ring.push(backEnd, frontEnd);
    const corner = { from: i, points: [frontEnd], radius: rf };
    const f = ends[i].front, b = ends[(i + 1) % n].back;
    if (f && b) {
      // Out along this arm's front edge, round its flare, round the circle, round the next arm's flare.
      // The circle runs from this flare round to the next, counter-clockwise; it can't be longer than
      // the gap between the two arms, so a longer one means the flares already meet (no circle between).
      const a1 = ang(f.Tc);
      let a2 = ang(b.Tc);
      while (a2 < a1) a2 += 2 * Math.PI;
      let gap = ang(next.p) - ang(arm.p);
      while (gap <= 0) gap += 2 * Math.PI;
      let run;
      if (a2 - a1 < gap) run = f.pts.concat(bigArc(R, a1, a2), b.pts.slice().reverse());
      else {
        // The two flares cross before they reach the ring: cut both where they cross, so the outline
        // meets in a point there and never crosses itself. The shoulder splits at that point too.
        const x = crossing(f.pts, b.pts);
        if (x) {
          run = f.pts.slice(0, x.i + 1).concat([x.p], b.pts.slice(0, x.j + 1).reverse());
          corner.split = x.i + 2;                    // the index of the meeting point in corner.points
        } else run = f.pts.concat(b.pts.slice().reverse());
      }
      for (const q of run) { ring.push(q); corner.points.push(q); }
    }
    const nl = [-next.u[2], 0, next.u[0]];
    const nb = add(add(next.p, scaled(nl, -(next.half + widen + (next.wBack || 0)))), scaled(next.u, reach));
    corner.points.push(nb);
    ring.corners.push(corner);
  }
  return ring;
}

// Where two polylines cross (in x and z): the segment indices and the point, or null.
function crossing(a, b) {
  for (let i = 0; i + 1 < a.length; i++) {
    for (let j = 0; j + 1 < b.length; j++) {
      const p = a[i], r = sub(a[i + 1], a[i]), q = b[j], t2 = sub(b[j + 1], b[j]);
      const den = r[0] * t2[2] - r[2] * t2[0];
      if (Math.abs(den) < 1e-9) continue;
      const qp = sub(q, p);
      const t = (qp[0] * t2[2] - qp[2] * t2[0]) / den, u = (qp[0] * r[2] - qp[2] * r[0]) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { i, j, p: add(p, scaled(r, t)) };
    }
  }
  return null;
}

// Points along the circle of radius R from angle a1 up to a2 (counter-clockwise in atan2's sense).
function bigArc(R, a1, a2) {
  const k = Math.max(2, Math.ceil((a2 - a1) * R / 1.0));
  const out = [];
  for (let i = 1; i < k; i++) {
    const a = a1 + (a2 - a1) * (i / k);
    out.push([Math.cos(a) * R, 0, Math.sin(a) * R]);
  }
  return out;
}

// A junction corner's run for its shoulder: each of the corner's points with the natural profile there,
// eased from the arm it leaves (`na`) to the arm it reaches (`nb`) by distance along, and the room its
// shoulder has: whole at the two mouths, where it meets the roads' own, and along the arc less than the
// arc's radius, or it folds over the arc's centre into a fin. The whole shoulder narrows to the arc's
// room on the straight run in from each mouth, at a point added before the arc begins; where there is no
// straight run to do it on, the mouth's end is narrowed too. `split` (a corner meeting in a point) is
// carried over to the run's own numbering as run.split.
const EASED = ["edge", "shoulder", "drop", "bank", "depth"];
const SHOULDER_EASE = 2;        // at most this far before the arc, the shoulder is narrowed to fit it
export function runOf(corner, na, nb) {
  const src = corner.points, last = src.length - 1;
  const room = isFinite(corner.radius) ? 0.8 * corner.radius : Infinity;
  const arc = isFinite(room) && src.length >= 4;
  // Each point, and whether it may keep the whole shoulder (a mouth's end, before the run narrows).
  const pts = [];
  let split;
  src.forEach((q, i) => {
    if (corner.split === i) split = pts.length;
    const towards = i === 0 ? src[1] : i === last ? src[last - 1] : null;
    if (!towards || !arc) { pts.push({ q, whole: !arc || towards !== null }); return; }
    const gap = Math.hypot(towards[0] - q[0], towards[2] - q[2]);
    const back = Math.min(SHOULDER_EASE, 0.6 * gap);
    const at = add(towards, scaled(sub(q, towards), back / Math.max(gap, 1e-6)));
    const roomy = gap - back > 0.3;
    if (i === last && roomy) pts.push({ q: at, whole: false });
    pts.push({ q, whole: roomy });
    if (i === 0 && roomy) pts.push({ q: at, whole: false });
  });
  const steps = pts.map((pt, i) => (i ? Math.hypot(pt.q[0] - pts[i - 1].q[0], pt.q[2] - pts[i - 1].q[2]) : 0));
  const total = steps.reduce((a, b) => a + b, 0) || 1;
  let d = 0;
  const run = pts.map((pt, i) => {
    d += steps[i];
    const t = d / total, n = {};
    for (const key of EASED) n[key] = na[key] + (nb[key] - na[key]) * t;
    return { q: pt.q, n, room: pt.whole ? Infinity : room };
  });
  run.split = split;
  return run;
}

// A Sweep of a natural shoulder along a junction corner's run (runOf): the run's points at the top's
// height, each with its own section, starting half a metre in on the pad and rolling down outward (to the
// right going round). Where the room is short the bank is shallower, and if even the shallowest is too
// wide the part beyond the rolled shoulder is squeezed in. Over a Height Map (`ground`) every bank reaches
// the ground.
const LEAST_BANK = 0.2;
export function shoulderSweep(run, heightAt, ground) {
  const pts = [];
  run.forEach((r, i) => {
    const pt = { p: [r.q[0], heightAt(r.q), r.q[2]], n: r.n, room: r.room };
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(r.q[0] - prev.p[0], r.q[2] - prev.p[2]) < 0.2) {
      // Too close to the last: the run's end (a mouth) wins over the point before it.
      if (i === run.length - 1 && pts.length > 1) pts[pts.length - 1] = pt;
      return;
    }
    pts.push(pt);
  });
  if (pts.length < 2) return null;
  const squeezed = (pt, depth) => {
    const out = shoulderOut(pt.n, 0, 0, 0, depth);
    const foot = out[out.length - 1][0];
    const keep = out[4][0];                                  // the end of the rolled shoulder
    // The rolled shoulder narrows only where the corner is too tight for it with LEAST_BANK beyond, whatever the
    // bank's depth, so its line runs smooth where the depth varies; the bank takes what room is left.
    const s = Math.min(1, pt.room / (keep + LEAST_BANK));
    const k = Math.min(1, (pt.room - keep * s) / Math.max(0.01, foot - keep));
    return out.map(([a, b, r], i) => [i > 4 ? keep * s + (a - keep) * k : a * s, b, r]);
  };
  for (const pt of pts) {
    pt.depth = pt.n.depth;
    while (shoulderOut(pt.n, 0, 0, 0, pt.depth).at(-1)[0] > pt.room && pt.depth > 0.3) pt.depth = Math.max(0.3, pt.depth - 0.1);
  }
  // The outline at a point, its bank `d` deep over a bottom no higher than `bottom`, and each band's role.
  const outlineOf = (pt, d, bottom) => {
    const out = squeezed(pt, d), floor = Math.min(bottom, -d);
    const outline = [[-0.5, floor], [out[out.length - 1][0], floor]];
    const roles = ["grass"];
    for (let i = out.length - 2; i >= 0; i--) { outline.push([out[i][0], out[i][1]]); roles.push(out[i + 1][2]); }
    outline.push([0, 0]); roles.push(out[0][2]);
    outline.push([-0.5, 0]); roles.push("deck");
    roles.push("grass");                                    // the inside wall, back to the start
    // Going round the pad this way the pad is on the run's right (a Sweep's +across), so the shoulder
    // goes on its left: the same shape mirrored, still going round the same way.
    const r3o = (a) => [Math.round(a[0] * 1000) / 1000, Math.round(a[1] * 1000) / 1000];
    return {
      outline: outline.map(([a, b]) => [-a, b]).reverse().map(r3o),
      roles: roles.slice(0, -1).reverse().concat(roles.slice(-1)),
    };
  };
  // The end faces stay the pad's tarmac: they stand at the mouths, where a grass face showed as a thin
  // green line across the road wherever it rose a hair above the deck.
  const faces = {};
  outlineOf(pts[0], pts[0].depth, -pts[0].depth).roles.forEach((role, i) => {
    if (role === "grass") faces["band " + (i + 1)] = GRASS;
  });
  // The run as a curve whose arcs stay true circles (corner_curve.ts).
  const points = arcCurve(pts.map((pt) => pt.p)).points;
  if (ground) {
    // The shoulder is on the run's left: its toe stands at minus the squeezed foot.
    const least = Math.min(...pts.map((pt) => pt.depth));
    const { deep, low } = fitBanks(ground, pointFrames(points), [(i, t) => -squeezed(pts[i], t).at(-1)[0]], least, false, { atLeast: (i) => pts[i].depth });
    points.forEach((q, i) => { q.section = outlineOf(pts[i], deep[i][0], low).outline; });
  } else points.forEach((q, i) => { q.section = outlineOf(pts[i], pts[i].depth, -pts[i].depth).outline; });
  return {
    shape: { shape: "Sweep", outline: points[0].section, follow: "Upright", rings: "Square", interval: 1, faces },
    curve: { closed: false, points },
  };
}
