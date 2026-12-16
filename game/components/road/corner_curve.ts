// Curves along a junction's corners (components/road.ts): a run of points made into a curve whose arcs stay
// true circles, and the rolled grass edge a junction's formation slab gets along each corner. A helper, not a
// component file: road.ts hands it what it needs, since a helper can't import a file that defines components.

const r3 = (a) => [Math.round(a[0] * 1000) / 1000, Math.round(a[1] * 1000) / 1000, Math.round(a[2] * 1000) / 1000];
const rd = (a, places) => { const k = 10 ** places; return [Math.round(a[0] * k) / k, Math.round(a[1] * k) / k, Math.round(a[2] * k) / k]; };
// A curve handle rounded so its heading is kept: to the millimetre, but under a metre long to the micrometre.
const rh = (a, places = 3) => rd(a, Math.max(places, Math.hypot(a[0], a[1], a[2]) >= 1 ? 3 : 6));

// A corner's run of points ([x, y, z], on straights and circular arcs) as curve points with handles, and each
// point's heading across the ground ([x, z], unit).
export function arcCurve(ps) {
  const pts = ps.map((p) => ({ p }));
  // Handles that keep the run's arcs true circles and its straights straight. A corner's points stand on
  // straight runs and circular arcs, so each point's heading is that of the circle (or line) through it and
  // two neighbours that it lies on: a line where there is one, else the most evenly spaced three, which lie on
  // one arc. Catmull-Rom's heading turned the curve early where a straight met its arc, bending it tighter
  // than the arc, and a shoulder sized for the arc folded there. Each step's handles are a circular arc's
  // between its two headings.
  const flat2 = (a, b) => [b[0] - a[0], b[2] - a[2]];
  const heading = (i) => {
    const near = [[i - 1, i, i + 1], [i, i + 1, i + 2], [i - 2, i - 1, i]].filter((t) => t[0] >= 0 && t[2] < pts.length);
    let best = null, even = Infinity;
    for (const t of near) {
      const [a, b, c] = t.map((k) => pts[k].p);
      const u = flat2(a, b), v = flat2(b, c), lu = Math.hypot(...u), lv = Math.hypot(...v);
      const turn = (u[0] * v[1] - u[1] * v[0]) / (lu * lv);
      if (Math.abs(turn) < 1e-3) { const w = flat2(a, c), lw = Math.hypot(...w); return [w[0] / lw, w[1] / lw]; }
      const spread = Math.max(lu, lv) / Math.min(lu, lv);
      if (spread < even) { even = spread; best = [a, b, c]; }
    }
    if (!best) { const w = flat2(pts[Math.max(0, i - 1)].p, pts[Math.min(pts.length - 1, i + 1)].p), lw = Math.hypot(...w) || 1; return [w[0] / lw, w[1] / lw]; }
    // The circle through the three: its centre, and the heading at this point square to its radius, going
    // the run's way.
    const [a, b, c] = best;
    const ax = a[0], az = a[2], bx = b[0], bz = b[2], cx = c[0], cz = c[2];
    const d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz));
    const ux = ((ax * ax + az * az) * (bz - cz) + (bx * bx + bz * bz) * (cz - az) + (cx * cx + cz * cz) * (az - bz)) / d;
    const uz = ((ax * ax + az * az) * (cx - bx) + (bx * bx + bz * bz) * (ax - cx) + (cx * cx + cz * cz) * (bx - ax)) / d;
    const q = pts[i].p, r = [q[0] - ux, q[2] - uz], lr = Math.hypot(...r);
    let h = [-r[1] / lr, r[0] / lr];
    const way = flat2(a, c);
    if (h[0] * way[0] + h[1] * way[1] < 0) h = [-h[0], -h[1]];
    return h;
  };
  const heads = pts.map((_, i) => heading(i));
  // Each point's grade: its two steps' grades, evened, so both its handles share one slope and the run has
  // no kink up or down where the top's sectors meet.
  const stepGrade = (i) => { const a = pts[i].p, b = pts[i + 1].p; return (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[2] - a[2]) || 1); };
  const grades = pts.map((_, i) => {
    const g = [i > 0 ? stepGrade(i - 1) : null, i + 1 < pts.length ? stepGrade(i) : null].filter((x) => x !== null);
    return g.reduce((a, b) => a + b, 0) / g.length;
  });
  const points = pts.map(({ p: q }, i) => {
    const handle = (j, sign) => {
      // The step between this point and point j: a circular arc's handle along this point's heading, at its
      // grade.
      if (j < 0 || j >= pts.length) return [0, 0, 0];
      const o = pts[j].p, chord = Math.hypot(o[0] - q[0], o[2] - q[2]);
      const ha = heads[i], hb = heads[j];
      const phi = Math.acos(Math.max(-1, Math.min(1, ha[0] * hb[0] + ha[1] * hb[1])));
      const k = phi > 1e-6 ? (2 / 3) * Math.tan(phi / 4) / Math.sin(phi / 2) : 1 / 3;
      const l = chord * k;
      return [ha[0] * l * sign, grades[i] * l * sign, ha[1] * l * sign];
    };
    return { position: r3(q), handle_in: rh(handle(i - 1, -1)), handle_out: rh(handle(i + 1, 1)) };
  });
  return { points, heads };
}

// The rolled verge along a junction's formation slab, from one arm's mouth round the corner to the next: a
// Sweep along the slab's rim at its top's height (`ps`, going round with the slab on the right), whose section
// starts half a metre in on the slab and rolls down outward by `roll` ([across, down] steps, as the beds' own
// verges roll past their rims), then straight down until it is buried under the ground. A level bed end and
// the corner beside it then roll alike, so neither stands as a wall where the slab meets it: an Extrude can't
// round its own edge (Playweft, "outline-bevel"), and the ground's blend only fills hollows. Where an arc's
// `room` is less than the roll's reach the roll is narrowed to fit, so it never folds. `groundAt` answers the
// ground's height (or null) under each of a list of [x, z]. Null when the run is too short for a curve.
const BURY = 0.5;            // how far under the ground the roll's foot reaches
const LEAST_DEPTH = 1;       // and at least this far under its top
export function rimRoll(run, room, roll, groundAt) {
  const ps = [];
  run.forEach((p, i) => {
    const prev = ps[ps.length - 1];
    if (prev && Math.hypot(p[0] - prev[0], p[2] - prev[2]) < 0.2) {
      if (i === run.length - 1 && ps.length > 1) ps[ps.length - 1] = p;   // the run's end (a mouth) wins
      return;
    }
    ps.push(p);
  });
  if (ps.length < 2) return null;
  const reachOut = roll.reduce((s, [dx]) => s + dx, 0);
  const k = Math.min(1, room / reachOut);
  const steps = [[0, 0]];
  for (const [dx, dy] of roll) { const [x, y] = steps[steps.length - 1]; steps.push([x + dx * k, y - dy]); }
  const foot = steps[steps.length - 1];
  const { points, heads } = arcCurve(ps);
  // The roll is on the run's left: its foot stands `foot[0]` out that way.
  const feet = ps.map((p, i) => [p[0] - heads[i][1] * foot[0], p[2] + heads[i][0] * foot[0]]);
  const under = groundAt(feet), at = groundAt(ps.map((p) => [p[0], p[2]]));
  const r3o = (a) => [Math.round(a[0] * 1000) / 1000, Math.round(a[1] * 1000) / 1000];
  points.forEach((q, i) => {
    const lows = [under[i], at[i]].filter((g) => g !== null && g !== undefined);
    const bottom = -Math.max(LEAST_DEPTH, ...lows.map((g) => ps[i][1] - g + BURY));
    // Outward positive, round from the bottom on the slab's side: then mirrored onto the run's left.
    const out = [[-0.5, bottom], [foot[0], bottom]];
    for (let s = steps.length - 1; s >= 0; s--) out.push(steps[s]);
    out.push([-0.5, 0]);
    q.section = out.map(([a, b]) => [-a, b]).reverse().map(r3o);
  });
  return {
    shape: { shape: "Sweep", outline: points[0].section, follow: "Upright", rings: "Square", interval: 1 },
    curve: { closed: false, points },
  };
}
