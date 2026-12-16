// Where a slip's ramp road meets its main road (components/road.ts, the `slip` builder): the ramp's last
// stretch tilted to the main road's cross-slope ("ramp tilt"), and the paved gore between the two
// ("gore"). A helper, not a component file: road.ts hands it the road builder's own tools in `L`
// (profileOf, profileName, MARKS, isNatural, throughMatrix, measure, piece, finer, nearestAlong, topChain,
// DECK_Y, GRASS, JOINS, CUT_BELOW, CUT_H), since a helper can't import a file that defines components.

const r3 = (v) => Math.round(v * 1000) / 1000;

// The main road's top surface `x` metres from its middle (either side), above its curve, along its
// top chain; null beyond its shoulder.
export function surfaceOf(chain) {
  return (x) => {
    x = Math.abs(x);
    for (let i = 0; i + 1 < chain.length; i++) {
      const [a, ya] = chain[i], [b, yb] = chain[i + 1];
      if (x >= a && x <= b) return b - a > 1e-6 ? ya + (yb - ya) * (x - a) / (b - a) : Math.max(ya, yb);
    }
    return null;
  };
}

// Where a world point stands against the main road, between w0 and w1 metres along it: how far along
// (`u`), how far across (+ its right) and the main road's surface height under it (null past its
// shoulder). The main road is sampled once a metre over the window, and each point searches those
// samples rather than walking the curve.
export function mainNear(mpath, w0, w1, surf) {
  const samples = [];
  for (let d = w0; d <= w1; d += 1) {
    const f = mpath.at(d);
    samples.push([f.position[0], f.position[1], f.position[2], f.right[0], f.right[2], d]);
  }
  const d2 = (i, q) => (samples[i][0] - q[0]) ** 2 + (samples[i][2] - q[2]) ** 2;
  let last = -1;
  const near = (q) => {
    // The nearest sample: the first question searches them all; later ones, which come in order along
    // a ramp or across a section, walk downhill from the last answer (within the window a road doesn't
    // come back on itself). A builder has a time budget, and a full search per point ran out of it.
    let k = 0, bd = Infinity;
    if (last < 0) {
      for (let i = 0; i < samples.length; i++) {
        const e = d2(i, q);
        if (e < bd) { bd = e; k = i; }
      }
    } else {
      k = last; bd = d2(k, q);
      for (;;) {
        if (k + 1 < samples.length && d2(k + 1, q) < bd) { k++; bd = d2(k, q); }
        else if (k > 0 && d2(k - 1, q) < bd) { k--; bd = d2(k, q); }
        else break;
      }
    }
    last = k;
    // Between the nearest sample and its better neighbour, where q's foot falls.
    const j = k + 1 < samples.length && (k === 0 || (samples[k + 1][0] - q[0]) ** 2 + (samples[k + 1][2] - q[2]) ** 2 < (samples[k - 1][0] - q[0]) ** 2 + (samples[k - 1][2] - q[2]) ** 2) ? k + 1 : k - 1;
    const a = samples[Math.min(k, j)], b = samples[Math.max(k, j)];
    const ux = b[0] - a[0], uz = b[2] - a[2], ll = ux * ux + uz * uz;
    const t = ll > 1e-9 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * ux + (q[2] - a[2]) * uz) / ll)) : 0;
    const P = [a[0] + ux * t, a[1] + (b[1] - a[1]) * t, a[2] + uz * t];
    const across = (q[0] - P[0]) * (a[3] + (b[3] - a[3]) * t) + (q[2] - P[2]) * (a[4] + (b[4] - a[4]) * t);
    const y = surf(across);
    return { u: a[5] + (b[5] - a[5]) * t, across, y: y === null ? null : P[1] + y };
  };
  // The window sampled: a point beyond it is answered at its end, as if it stood there.
  near.from = samples.length ? samples[0][5] : w0;
  near.to = samples.length ? samples[samples.length - 1][5] : w1;
  return near;
}

// The ramp road as the slip sees it: its curve in the slip's space, how it's measured, its deck's half
// width and crossfall, and which end meets the main road. Null without a ramp road. Measuring a curve is
// most of what this helper costs (a builder has a time budget), so the slip asks once and hands the
// answer to rampTilt and buildGore both.
export function rampOf(object, kind, L) {
  const ramp = object.refs && object.refs.ramp;
  if (!ramp || !ramp.components.curve || !ramp.components.road) return null;
  const rp = L.profileOf(ramp.components.road.profile);
  const rc = L.throughMatrix(ramp.components.curve, ramp.matrix);
  const rm = L.measure(rc);
  const hw = rp.deck + rp.kerb, cf = L.isNatural(ramp.components.road) ? rp.natural.crossfall : 0;
  return { ramp, rp, rc, rm, rpath: pw.curve.path(rc), hw, cf, edgeY: L.DECK_Y - hw * cf, atEnd: kind === "on-ramp" };
}

// The ramp's tilted deck at `along` (metres along the ramp): its near edge raised to the main road's
// surface, never lowered, as [left edge, right edge, middle] heights above the ramp's curve, without the
// lift it's laid at; `near` is the side the main road is on (-1 left, +1 right, 0 neither).
function tiltAt(R, mainAt, along, L) {
  const f = R.rpath.at(along);
  const lift = (side) => {
    const at = R.rpath.offset(along, side * R.hw, 0);
    const y = mainAt(at).y;
    return y === null ? null : y - f.position[1];
  };
  const left = lift(-1), right = lift(1);
  // The side the main road is on: the edge whose surface it reaches (the higher, if both).
  const near = left === null ? (right === null ? 0 : 1) : right === null ? -1 : (left >= right ? -1 : 1);
  const want = near < 0 ? left : near > 0 ? right : null;
  // No easing: where the main road's surface isn't under the edge, or is below it, the raise is nothing.
  const up = want === null ? 0 : Math.min(TILT_MAX, Math.max(0, want - R.edgeY));
  const yl = R.edgeY + (near < 0 ? up : 0), yr = R.edgeY + (near > 0 ? up : 0);
  return { yl, yr, mid: Math.max(L.DECK_Y, (yl + yr) / 2), up, near, y: f.position[1] };
}

// A slip's ramp road tilts over its last TILT_RUN metres before the mouth, from crowned to the main road's
// one-way cross-slope, so its edge on the main road's side meets the main road's surface exactly: a crowned
// ramp's edge sits below its crown, and where it ran beside the Ring it left a step and a trough (Home Farm's
// On-ramp). The slip lays it, since it names both roads and reads the main road's own section (its profile's
// crossfall and shoulder) from its ref: the ramp's back-reference to the slip carries the slip alone.
// It's the ramp's deck laid again over that stretch, TILT_UP above it, its near edge raised to the main
// road's surface (never lowered: where the ramp stands above the main road it stays as it is), its far
// edge and its crown as the ramp's own. Nothing is laid where no raise is needed.
const TILT_RUN = 40, TILT_UP = 0.01, TILT_MAX = 0.3, TILT_STEP = 4;
export function rampTilt(object, R, main, mp, mpath, w0, w1, L) {
  if (!R) return null;
  const run = Math.min(TILT_RUN, R.rm.total - 1);
  if (run < 5) return null;
  // An on-ramp's curve ends at the mouth; an off-ramp's starts there.
  const d0 = R.atEnd ? R.rm.total - run : 0, d1 = R.atEnd ? R.rm.total : run;
  const mainAt = mainNear(mpath, w0, w1, surfaceOf(L.topChain(mp, L.isNatural(main.components.road))));
  // A section every TILT_STEP metres: the curve cut there, as the slip's taper is.
  const points = [];
  for (let a = d0; a < d1 - 0.01; a += TILT_STEP) {
    const pts = L.piece(R.rm, a, Math.min(d1, a + TILT_STEP));
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    for (const q of pts) points.push(q);
  }
  let raised = 0;
  const hw = R.hw;
  points.forEach((q) => {
    const t = tiltAt(R, mainAt, L.nearestAlong(R.rm, q.position, d0, d1), L);
    raised = Math.max(raised, t.up);
    q.section = [[-hw, -0.3], [hw, -0.3], [hw, r3(t.yr + TILT_UP)], [0, r3(t.mid + TILT_UP)], [-hw, r3(t.yl + TILT_UP)]];
  });
  if (raised < 0.005) return null;
  // The gore lies against the ramp's surface as laid: tilted over [d0, d1], crowned elsewhere.
  R.tilted = [d0, d1];
  const faces = { "band 1": L.GRASS, "band 2": L.GRASS, "band 5": L.GRASS };
  const ramp = R.ramp;
  const blend = ramp.components.road.blend != null ? ramp.components.road.blend : 1.5;
  const interval = ramp.components.road.interval > 0 ? ramp.components.road.interval : 2;
  const shape = { shape: "Sweep", outline: points[points.length - 1].section, follow: "Upright", rings: "Square", interval, faces, blend };
  const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
  if (ground) shape[L.JOINS] = ground;
  return { name: "ramp tilt", components: { world_shape: shape, curve: { closed: false, points }, material: { asset: R.rp.material } } };
}

// ---- The gore ------------------------------------------------------------------------------------
// A ramp meets its main road at a tangent, so the ground between them closes to a point at the mouth.
// Left as grass, it thinned to a sliver under both decks' blends, which rounded it into a ridge and a seam
// (Home Farm's On-ramp, 2026-12-15). As on US freeways (MUTCD), that narrow end is paved instead: a flat
// tarmac wedge from the main road's deck edge to the ramp's lane edge, from the mouth back to where the
// two are GORE_W metres apart, its ground cut away under it, with white chevrons pointing at the nose
// and a white channelizing line along the ramp side where the ramp's own left edge line was.
const GORE_W = 4;            // the gore ends where the ramp's lane edge is this far beyond the main deck's
const GORE_REACH = 200;      // how far up the ramp to look for it
const GORE_OVER = 0.2;       // how far past the ramp's lane edge line the gore's deck runs, over its paint
const GORE_UP = 0.012;       // how far above both decks the gore's top lies
const GORE_ACROSS = 8;       // points across its top: the same at every section, so they loft
const GORE_EVERY = 2;        // a section at least this often along it
const GORE_MARKS = 8;        // widths handed to the material, evenly along it
const GORE_DROP = 1.5;       // its grass bank at the wide end runs this far down into the ground…
const BANK_EVERY = 1;        // …with a section at least this often

// Where the ramp's lane edge stands beyond the main road's deck edge `e`, from the mouth up the ramp
// while it's under GORE_W: [[u along the main road, width, along the ramp]], sorted by u. Empty when the
// ramp never comes that close.
function goreStations(R, mainAt, e, sgn, laneOut) {
  const out = [];
  for (let k = 0; k <= Math.min(GORE_REACH, R.rm.total); k += 1) {
    const a = R.atEnd ? R.rm.total - k : k;
    const n = mainAt(R.rpath.at(a).position);
    const w = sgn * n.across - laneOut - e;
    // Past the sampled window (or either end of the main road) the answer is its end's, not the ramp's.
    if (n.u <= mainAt.from + 0.01 || n.u >= mainAt.to - 0.01) break;
    out.push([n.u, w, a]);
    if (w > GORE_W) break;
  }
  if (out.length < 2 || out[0][1] > GORE_W) return [];
  return out.sort((p, q) => p[0] - q[0]);
}

// The ramp's top `l` metres from its middle on the main road's side, at `along`, in world height: the
// tilted deck where rampTilt laid one (R.tilted), its own crowned deck elsewhere.
function rampSurface(R, mainAt, along, l, L) {
  if (R.tilted && along >= R.tilted[0] - 0.01 && along <= R.tilted[1] + 0.01) {
    const t = tiltAt(R, mainAt, along, L);
    const edge = t.near < 0 ? t.yl : t.near > 0 ? t.yr : R.edgeY;
    return t.y + t.mid + (edge - t.mid) * (l / R.hw) + TILT_UP;
  }
  return R.rpath.at(along).position[1] + L.DECK_Y - l * R.cf;
}

// How far along the ramp its middle stands beside `u` on the main road, linear between stations.
function rampAlongAt(st, u) {
  if (u <= st[0][0]) return st[0][2];
  for (let i = 0; i + 1 < st.length; i++) {
    if (u <= st[i + 1][0]) {
      const [a, , ra] = st[i], [b, , rb] = st[i + 1];
      return b - a > 1e-6 ? ra + (rb - ra) * (u - a) / (b - a) : rb;
    }
  }
  return st[st.length - 1][2];
}

// Linear between stations, by u.
function widthAt(st, u) {
  if (u <= st[0][0]) return st[0][1];
  for (let i = 0; i + 1 < st.length; i++) {
    if (u <= st[i + 1][0]) {
      const [a, wa] = st[i], [b, wb] = st[i + 1];
      return b - a > 1e-6 ? wa + (wb - wa) * (u - a) / (b - a) : wb;
    }
  }
  return st[st.length - 1][1];
}

// The gore's outline at one section, unmirrored (on the main road's right), round the same way as the
// taper's: bottom, the ramp-side face up, the top back from the ramp to the main road, the main-side face
// down. `top` is GORE_ACROSS [x, y] from the main road's side to the ramp's.
function goreOutline(top, floor, mirror) {
  let outline = [[top[0][0], floor], [top[top.length - 1][0], floor]];
  for (let i = top.length - 1; i >= 0; i--) outline.push(top[i]);
  if (mirror) outline = outline.map(([a, b]) => [-a, b]).reverse();
  return outline.map(([a, b]) => [r3(a), r3(b)]);
}

// Its cut: under the top by CUT_BELOW across it, then straight up to CUT_H on both sides (the decks either
// side cover the faces), round as the taper's cut goes: the chain along the bottom, left to right.
function goreCutOutline(top, mirror, L) {
  let outline = top.map(([a, b]) => [a, b - L.CUT_BELOW]);
  outline = outline.concat([[top[top.length - 1][0], L.CUT_H], [top[0][0], L.CUT_H]]);
  if (mirror) outline = outline.map(([a, b]) => [-a, b]).reverse();
  return outline.map(([a, b]) => [r3(a), r3(b)]);
}

// The gore between a slip's ramp and its main road: its deck ("gore") and, over a Height Map, its cut
// ("gore clear"); none when the ramp doesn't come within GORE_W of the main road's deck. `R` is the ramp
// (rampOf); `m` and `mpath` are the main road's curve measured and as a path, in the slip's space;
// `mouthAt` is where along it the ramp meets the lane, `e` its deck's edge and `sgn` the slip's side
// (+1 right). `shapeOf(outline, faces)` makes the Sweep as the taper's (its blend, interval and ground).
export function buildGore(R, main, mp, m, mpath, mouthAt, e, sgn, terrain, shapeOf, L) {
  if (!R) return [];
  const nat = L.isNatural(main.components.road);
  const chain = L.topChain(mp, nat), surf = surfaceOf(chain);
  const laneOut = rampLaneOut(R, L);
  // The window the ramp's last GORE_REACH metres can stand beside, round the mouth (`mouthAt` along the main road).
  const mainAt = mainNear(mpath, Math.max(0, mouthAt - GORE_REACH - 20), Math.min(m.total, mouthAt + GORE_REACH + 20), surf);
  const st = goreStations(R, mainAt, e, sgn, laneOut);
  if (!st.length) return [];
  const u0 = st[0][0], u1 = st[st.length - 1][0];
  if (u1 - u0 < 2) return [];
  // Its curve: the main road's, cut over the gore, a section every GORE_EVERY metres.
  const points = L.finer(L.piece(m, u0, u1), GORE_EVERY);
  const x0 = e - 0.3;
  // The gore's top at `u` along the main road, `w` wide beyond its deck, lowered by `drop`: straight across
  // from the main road's surface to the ramp's, never under the main road's own top (its shoulder rolls
  // over beyond the deck and would stand through a straight top). GORE_ACROSS points, [x, y] above the
  // main road's curve.
  const topAt = (u, w, drop) => {
    const x1 = e + w + GORE_OVER;
    const f = mpath.at(u);
    // The ramp's surface at the gore's far side, above the main road's curve here.
    const Q = mpath.offset(u, sgn * x1, 0);
    const ra = rampAlongAt(st, u);
    const l = Math.min(R.hw, Math.abs(rampAcross(R, ra, Q)));
    const rampY = rampSurface(R, mainAt, ra, l, L) - f.position[1];
    const y0 = surf(x0);
    const top = [];
    for (let i = 0; i < GORE_ACROSS; i++) {
      const x = x0 + (x1 - x0) * i / (GORE_ACROSS - 1);
      const line = y0 + (rampY - y0) * i / (GORE_ACROSS - 1);
      const own = surf(x);
      top.push([x, Math.max(line, own === null ? -Infinity : own) + GORE_UP - drop]);
    }
    return top;
  };
  const sections = [], cuts = [];
  for (const q of points) {
    // A builder has a time budget: where along the main road and the ramp each point is comes from the
    // samples and the stations, not from walking either curve.
    const u = Math.max(u0, Math.min(u1, mainAt(q.position).u));
    const w = Math.max(0, widthAt(st, u));
    const top = topAt(u, w, 0);
    const floor = Math.min(...top.map((p) => p[1])) - 1.5;
    sections.push(goreOutline(top, floor, sgn < 0));
    cuts.push(goreCutOutline(top, sgn < 0, L));
    q._w = w;
  }
  const widths = points.map((q) => q._w);
  points.forEach((q, i) => { delete q._w; q.section = sections[i]; });
  // Bands: bottom, the ramp-side face, the top (deck), the main-side face; mirrored, round the other way.
  // Only the bottom is grass: the side faces and the ends stand GORE_UP proud of the decks they lie on (in
  // grass they showed as a green hairline along the channelizing line), and the wide end meets its bank.
  const bands = GORE_ACROSS + 2;
  const faces = {};
  for (let b = 1; b <= bands; b++) {
    const k = sgn < 0 ? (b < bands ? bands - b : bands) : b;     // the band's place in the unmirrored round
    if (k === 1) faces["band " + b] = L.GRASS;
  }
  // Its marks, in its own u (from its start) and across: [e, side, length, 1 where the nose is at its
  // start, -1 at its end] and the width evenly along it.
  const len = L.measure({ closed: false, points }).total;
  const noseAtStart = R.atEnd ? (st[0][2] > st[st.length - 1][2] ? 1 : -1) : (st[0][2] < st[st.length - 1][2] ? 1 : -1);
  const marks = [];
  for (let i = 0; i < GORE_MARKS; i++) marks.push(r3(Math.max(0, widthAt(st, u0 + (u1 - u0) * i / (GORE_MARKS - 1)))));
  const out = [{
    name: "gore",
    components: {
      world_shape: shapeOf(sections[0], faces), curve: { closed: false, points }, material: { asset: mp.material },
      material_values: { role: 6, gore_e: [r3(e), sgn, r3(len), noseAtStart], gore_w1: marks.slice(0, 4), gore_w2: marks.slice(4, 8) },
    },
  }];
  // The wide end runs on as a grass bank down into the ground between the two roads, as a road's own bank
  // does: ending square, the gore stood over that ground as a tarmac shelf. Its sections are the end's,
  // held at the end's width and lowered GORE_DROP over the bank's run. The gore's clear stops where the
  // deck does: cut on over the bank, it would carve a hole in the ground the bank runs into.
  const run = GORE_DROP * (nat ? mp.natural.bank : mp.slope);
  const wide = noseAtStart > 0 ? u1 : u0, away = noseAtStart > 0 ? 1 : -1;
  const b0 = away > 0 ? wide : Math.max(0, wide - run), b1 = away > 0 ? Math.min(m.total, wide + run) : wide;
  if (b1 - b0 > 0.5) {
    const bank = L.finer(L.piece(m, b0, b1), BANK_EVERY);
    const wEnd = Math.max(0, widthAt(st, wide));
    let bankOutline = null;
    for (const q of bank) {
      const u = mainAt(q.position).u;
      const top = topAt(u, wEnd, GORE_DROP * Math.max(0, Math.min(1, (u - wide) * away / run)));
      q.section = goreOutline(top, Math.min(...top.map((p) => p[1])) - 1.5, sgn < 0);
      if (!bankOutline) bankOutline = q.section;
    }
    out.push({
      name: "gore bank",
      components: { world_shape: shapeOf(bankOutline, {}), curve: { closed: false, points: bank }, material: { asset: L.GRASS } },
    });
  }
  if (terrain) {
    const cutPts = points.map((q, i) => ({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out, section: cuts[i] }));
    out.unshift({
      name: "gore clear",
      components: {
        world_shape: { shape: "Sweep", operation: "Subtract", outline: cuts[0], follow: "Upright", rings: "Square", interval: 1, cuts: terrain, blend: 0 },
        curve: { closed: false, points: cutPts },
      },
    });
  }
  return out;
}

// How far across the ramp's middle a point is (+ its right), at `along`.
function rampAcross(R, along, q) {
  const f = R.rpath.at(along);
  return (q[0] - f.position[0]) * f.right[0] + (q[2] - f.position[2]) * f.right[2];
}

// Where the ramp's lane edge line stands from its middle: its profile's marks (road.ts's MARKS, as its deck
// material draws them), or half a metre in from its deck's edge for a profile without.
function rampLaneOut(R, L) {
  const marks = L.MARKS[L.profileName(R.ramp.components.road.profile)];
  return marks ? marks[0][0] : R.hw - 0.5;
}
