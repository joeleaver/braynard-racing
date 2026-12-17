// Where a slip's ramp road meets its main road (slip.ts): the ramp's last stretch tilted to the main road's
// cross-slope ("ramp tilt"), and the paved gore between the two ("gore"). Both roads are as they are built
// (as_built.ts), eased onto any junction near by, so the tilt and the gore lie on them there too.
// A helper, not a component file.
import { nameItHere, offMouths, roadAsBuilt } from "./as_built";
import { finer, measure, nearestAlong, piece } from "./curves";
import { easeAt } from "./junction_table";
import { DECK_Y, GRASS, KERB, MARKS, isNatural, laidProfile, profileName } from "./profiles";
import { CUT_BELOW, CUT_H, topChain } from "./sections";

const r3 = (v) => Math.round(v * 1000) / 1000;
const LEVEL = { level: 0, lean: 0 };

// A road's top surface `x` metres to the right of its middle (left: under 0), above its curve, from its profile's top
// chain; null beyond its shoulder. `ease` is how it stands across there (easeAt): near a junction its crossfall goes
// and it leans.
function surfaceOf(p, natural) {
  const crowned = topChain(p, natural, 0), level = topChain(p, natural, 1);
  return (x, ease = LEVEL) => {
    const off = Math.abs(x);
    for (let i = 0; i + 1 < crowned.length; i++) {
      const [a] = crowned[i], [b] = crowned[i + 1];
      if (off < a || off > b) continue;
      const at = (k) => crowned[k][1] + (level[k][1] - crowned[k][1]) * ease.level, ya = at(i), yb = at(i + 1);
      return ease.lean * x + (b - a > 1e-6 ? ya + (yb - ya) * (off - a) / (b - a) : Math.max(ya, yb));
    }
    return null;
  };
}

// Where a world point stands against the main road (`main`, as it is built), between w0 and w1 metres along it: how
// far along (`u`), how far across (+ its right) and the main road's surface height under it (null past its shoulder). The main road is sampled once a metre over the window, and each point searches those
// samples rather than walking the curve.
function mainNear(main, w0, w1, surf) {
  const samples = [];
  for (let d = w0; d <= w1; d += 1) {
    const f = main.path.at(d), ease = easeAt(main.mouths, f);
    samples.push([f.position[0], f.position[1], f.position[2], f.right[0], f.right[2], d, ease.level, ease.lean]);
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
    const y = surf(across, { level: a[6] + (b[6] - a[6]) * t, lean: a[7] + (b[7] - a[7]) * t });
    return { u: a[5] + (b[5] - a[5]) * t, across, y: y === null ? null : P[1] + y };
  };
  // The window sampled: a point beyond it is answered at its end, as if it stood there.
  near.from = samples.length ? samples[0][5] : w0;
  near.to = samples.length ? samples[samples.length - 1][5] : w1;
  return near;
}

// The ramp road as the slip sees it: as it is built, in the slip's space, its deck's half width and crossfall, which
// end meets the main road and how much of it from there (`free`) is clear of its own first junction. Null without a
// ramp road. Measuring a curve is most of what this helper costs (a builder has a time budget), so the slip asks once
// and hands the answer to rampTilt and buildGore both. `reach` is the ground the roads are laid over, if any.
export function rampOf(object, kind, reach, terrain) {
  const ramp = object.refs && object.refs.ramp;
  if (!ramp || !ramp.components.curve || !ramp.components.road) return null;
  const rp = laidProfile(ramp.components.road, reach);
  const { path: rpath, m: rm, mouths, gaps } = roadAsBuilt(object, ramp, terrain, nameItHere("slip"));
  const hw = rp.deck + rp.kerb, cf = isNatural(ramp.components.road) ? rp.natural.crossfall : 0;
  const atEnd = kind === "on-ramp";
  const free = atEnd ? rm.total - Math.max(0, ...gaps.map((g) => g[1])) : Math.min(rm.total, ...gaps.map((g) => g[0]));
  return { ramp, rp, rm, rpath, mouths, hw, cf, atEnd, free };
}
// How high the ramp's own deck stands above its curve `x` metres to the right of its middle, standing across as `ease` says.
const ownDeck = (R, x, ease) => DECK_Y - Math.abs(x) * R.cf * (1 - ease.level) + ease.lean * x;

// The ramp's tilted deck at `along` (metres along the ramp): its near edge raised to the main road's
// surface, never lowered, as [left edge, right edge, middle] heights above the ramp's curve, without the
// lift it's laid at; `near` is the side the main road is on (-1 left, +1 right, 0 neither).
function tiltAt(R, mainAt, along) {
  const f = R.rpath.at(along), ease = easeAt(R.mouths, f);
  const lift = (side) => {
    const at = R.rpath.offset(along, side * R.hw, 0);
    const y = mainAt(at).y;
    return y === null ? null : y - f.position[1];
  };
  const left = lift(-1), right = lift(1);
  // The side the main road is on: the edge whose surface it reaches (the higher, if both).
  const near = left === null ? (right === null ? 0 : 1) : right === null ? -1 : (left >= right ? -1 : 1);
  const want = near < 0 ? left : near > 0 ? right : null;
  const ownL = ownDeck(R, -R.hw, ease), ownR = ownDeck(R, R.hw, ease);
  // No easing: where the main road's surface isn't under the edge, or is below it, the raise is nothing.
  const up = want === null ? 0 : Math.min(TILT_MAX, Math.max(0, want - (near < 0 ? ownL : ownR)));
  const yl = ownL + (near < 0 ? up : 0), yr = ownR + (near > 0 ? up : 0);
  return { yl, yr, mid: Math.max(DECK_Y, (yl + yr) / 2), up, near, y: f.position[1] };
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
export function rampTilt(R, main, road, mp, w0, w1) {
  if (!R) return null;
  const run = Math.min(TILT_RUN, R.rm.total - 1, R.free);
  if (run < 5) return null;
  // An on-ramp's curve ends at the mouth; an off-ramp's starts there.
  const d0 = R.atEnd ? R.rm.total - run : 0, d1 = R.atEnd ? R.rm.total : run;
  const mainAt = mainNear(main, w0, w1, surfaceOf(mp, isNatural(road.components.road)));
  // A section every TILT_STEP metres: the curve cut there, as the slip's taper is.
  const points = [];
  for (let a = d0; a < d1 - 0.01; a += TILT_STEP) {
    const pts = piece(R.rm, a, Math.min(d1, a + TILT_STEP));
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    for (const q of pts) points.push(q);
  }
  let raised = 0;
  const hw = R.hw;
  points.forEach((q) => {
    const t = tiltAt(R, mainAt, nearestAlong(R.rm, q.position, d0, d1));
    raised = Math.max(raised, t.up);
    q.section = [[-hw, -0.3], [hw, -0.3], [hw, r3(t.yr + TILT_UP)], [0, r3(t.mid + TILT_UP)], [-hw, r3(t.yl + TILT_UP)]];
  });
  if (raised < 0.005) return null;
  // The gore lies against the ramp's surface as laid: tilted over [d0, d1], crowned elsewhere.
  R.tilted = [d0, d1];
  const faces = { "band 1": GRASS, "band 2": GRASS, "band 5": GRASS };
  const ramp = R.ramp;
  const interval = ramp.components.road.interval > 0 ? ramp.components.road.interval : 2;
  const shape = { shape: "Sweep", outline: points[points.length - 1].section, follow: "Upright", rings: "Square", interval, faces };
  return { name: "ramp tilt", components: { world_shape: shape, curve: { closed: false, points }, material: { asset: R.rp.material } } };
}

// ---- The gore ------------------------------------------------------------------------------------
// A ramp meets its main road at a tangent, so the ground between them closes to a point at the mouth.
// Left as grass, it thinned to a sliver where both decks melted into it, which rounded it into a ridge and a seam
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
// Between roads with beds it ends in dirt as their shoulders do, sinking this far, 1 in GORE_BED_SLOPE.
const GORE_BED_DROP = 0.5, GORE_BED_SLOPE = 8;

// Where the ramp's lane edge stands beyond the main road's deck edge `e`, from the mouth up the ramp
// while it's under GORE_W: [[u along the main road, width, along the ramp]], sorted by u. Empty when the
// ramp never comes that close.
function goreStations(R, mainAt, e, sgn, laneOut) {
  const out = [];
  for (let k = 0; k <= Math.min(GORE_REACH, R.free); k += 1) {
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

// The ramp's top at `along`, as the world height `x` metres to the right of its middle, on the main road's side: the
// tilted deck where rampTilt laid one (R.tilted), its own crowned deck elsewhere.
function rampSurface(R, mainAt, along) {
  if (R.tilted && along >= R.tilted[0] - 0.01 && along <= R.tilted[1] + 0.01) {
    const t = tiltAt(R, mainAt, along);
    return (x) => t.y + t.mid + ((x < 0 ? t.yl : t.yr) - t.mid) * (Math.abs(x) / R.hw) + TILT_UP;
  }
  const f = R.rpath.at(along), ease = easeAt(R.mouths, f);
  return (x) => f.position[1] + ownDeck(R, x, ease);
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
function goreCutOutline(top, mirror) {
  let outline = top.map(([a, b]) => [a, b - CUT_BELOW]);
  outline = outline.concat([[top[top.length - 1][0], CUT_H], [top[0][0], CUT_H]]);
  if (mirror) outline = outline.map(([a, b]) => [-a, b]).reverse();
  return outline.map(([a, b]) => [r3(a), r3(b)]);
}

// The gore between a slip's ramp and its main road: its deck ("gore") and, over a Height Map, its cut
// ("gore clear"); none when the ramp doesn't come within GORE_W of the main road's deck. `R` is the ramp
// (rampOf); `main` is the main road as it is built, in the slip's space, and `road` its object;
// `mouthAt` is where along it the ramp meets the lane, `e` its deck's edge and `sgn` the slip's side
// (+1 right); `cutting`, whether it clears the ground. `shapeOf(outline, faces)` makes the Sweep as the
// taper's (its interval).
export function buildGore(R, main, road, mp, mouthAt, e, sgn, cutting, shapeOf) {
  if (!R) return [];
  const { m, path: mpath } = main, nat = isNatural(road.components.road), surf = surfaceOf(mp, nat);
  const laneOut = rampLaneOut(R);
  // The window the ramp's last GORE_REACH metres can stand beside, round the mouth (`mouthAt` along the main road).
  const mainAt = mainNear(main, Math.max(0, mouthAt - GORE_REACH - 20), Math.min(m.total, mouthAt + GORE_REACH + 20), surf);
  const st = goreStations(R, mainAt, e, sgn, laneOut);
  if (!st.length) return [];
  const u0 = st[0][0], u1 = st[st.length - 1][0];
  if (u1 - u0 < 2) return [];
  // The ramp's own top, where it lies on a bed: its dirt shoulder runs out nearly flat towards the main road.
  const rampSurf = R.rp.bed ? surfaceOf(R.rp, true) : null;
  // Its curve: the main road's, cut over the gore, a section every GORE_EVERY metres.
  const points = finer(piece(m, u0, u1), GORE_EVERY);
  const x0 = e - 0.3;
  // The gore's top at `u` along the main road, `w` wide beyond its deck, lowered by `drop`: straight across
  // from the main road's surface to the ramp's, never under either road's own top (the main road's shoulder
  // rolls over beyond the deck, and a ramp's dirt shoulder falls gently: either would stand through a straight top).
  // GORE_ACROSS points, [x, y] above the main road's curve.
  const topAt = (u, w, drop) => {
    const x1 = e + w + GORE_OVER;
    const f = mpath.at(u), ease = easeAt(main.mouths, f);
    // The ramp's surface at the gore's far side, above the main road's curve here. Each curve is walked once for a
    // section (a builder has a time budget): the points across it are straight out from there.
    const ra = rampAlongAt(st, u), fr = R.rpath.at(ra), rampEase = easeAt(R.mouths, fr);
    const overRamp = (x) => {
      const k = sgn * x, dx = f.position[0] + f.right[0] * k - fr.position[0], dz = f.position[2] + f.right[2] * k - fr.position[2];
      return dx * fr.right[0] + dz * fr.right[2];
    };
    const onDeck = (x) => Math.max(-R.hw, Math.min(R.hw, x));
    const deckAt = rampSurface(R, mainAt, ra), rampY = deckAt(onDeck(overRamp(x1))) - f.position[1], step = (x1 - x0) / (GORE_ACROSS - 1);
    const y0 = surf(sgn * x0, ease);
    const top = [];
    for (let i = 0; i < GORE_ACROSS; i++) {
      const x = x0 + (x1 - x0) * i / (GORE_ACROSS - 1);
      const line = y0 + (rampY - y0) * i / (GORE_ACROSS - 1);
      const own = surf(sgn * x, ease);
      let y = Math.max(line, own === null ? -Infinity : own);
      if (rampSurf) {
        const k = overRamp(x), at = rampSurf(k, rampEase);
        if (at !== null) y = Math.max(y, fr.position[1] + at - f.position[1]);
        // Over its deck too, tilted or not, and as high one point past its edge, or the edge stands through between two.
        if (Math.abs(k) < R.hw + step) y = Math.max(y, deckAt(onDeck(k)) - f.position[1]);
      }
      top.push([x, y + GORE_UP - drop]);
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
    cuts.push(goreCutOutline(top, sgn < 0));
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
    if (k === 1) faces["band " + b] = GRASS;
  }
  // Its marks, in its own u (from its start) and across: [e, side, length, 1 where the nose is at its
  // start, -1 at its end] and the width evenly along it.
  const len = measure({ closed: false, points }).total;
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
  // held at the end's width and lowered over the bank's run. The gore's clear stops where the
  // deck does: cut on over the bank, it would carve a hole in the ground the bank runs into.
  // Where a junction is closer than its run, it falls more steeply, to end there.
  offMouths(main, u0, u1, "The gore of this slip");
  const fall = mp.bed ? GORE_BED_DROP : GORE_DROP;
  const wide = noseAtStart > 0 ? u1 : u0, away = noseAtStart > 0 ? 1 : -1;
  const room = Math.min(Infinity, ...main.gaps.map((g) => (away > 0 ? g[0] - wide : wide - g[1])).filter((d) => d >= 0));
  const run = Math.min(room, fall * (mp.bed ? GORE_BED_SLOPE : nat ? mp.natural.bank : mp.slope));
  const b0 = away > 0 ? wide : Math.max(0, wide - run), b1 = away > 0 ? Math.min(m.total, wide + run) : wide;
  if (b1 - b0 > 0.5) {
    const bank = finer(piece(m, b0, b1), BANK_EVERY);
    const wEnd = Math.max(0, widthAt(st, wide));
    let bankOutline = null;
    for (const q of bank) {
      const u = mainAt(q.position).u;
      const top = topAt(u, wEnd, fall * Math.max(0, Math.min(1, (u - wide) * away / run)));
      q.section = goreOutline(top, Math.min(...top.map((p) => p[1])) - 1.5, sgn < 0);
      if (!bankOutline) bankOutline = q.section;
    }
    out.push({
      name: "gore bank",
      components: { world_shape: shapeOf(bankOutline, {}), curve: { closed: false, points: bank }, material: { asset: mp.bed ? KERB : GRASS } },
    });
  }
  if (cutting) {
    const cutPts = points.map((q, i) => ({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out, section: cuts[i] }));
    out.unshift({
      name: "gore clear",
      components: {
        world_shape: { shape: "Sweep", operation: "Subtract", outline: cuts[0], follow: "Upright", rings: "Square", interval: 1 },
        curve: { closed: false, points: cutPts },
      },
    });
  }
  return out;
}

// Where the ramp's lane edge line stands from its middle: its profile's marks (MARKS, as its deck
// material draws them), or half a metre in from its deck's edge for a profile without.
function rampLaneOut(R) {
  const marks = MARKS[profileName(R.ramp.components.road.profile)];
  return marks ? marks[0][0] : R.hw - 0.5;
}
