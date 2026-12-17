// A slip road's taper, its clearance and what it lays where its ramp meets the main road (components/road.ts, the
// `slip` component). It is laid along the main road as it is built (as_built.ts). A helper, not a component file.
import { nameItHere, offMouths, roadAsBuilt } from "./as_built";
import { REACH_EVERY, groundOf, pointFrames } from "./ground_fit";
import { easeAt, leaning } from "./junction_table";
import { THIN, alongRoad, joinOn, laneClears, reachTaper, taperCut, taperSection } from "./lanes";
import { SIDES, SLIP_KINDS } from "./markings";
import { GRASS, KERB, crossfallAt, isNatural, laidProfile, pick, profileOf } from "./profiles";
import { buildGore, rampOf, rampTilt } from "./ramp_meet";

// How far a slip's ground cut runs on past the ramp mouth, so it overlaps the ramp road's own cut.
const MOUTH_CUT = 6;

// How far, up or down, a ramp's end may stand from the slip's mouth, and how near to it an end counts as meeting it.
const MEETS = 0.15, MEETS_WITHIN = 5;

// The ramp's end is the author's, so it stays where it was put when a junction moves the main road under the slip.
function rampMeets(R, mouth, name) {
  const end = R.rpath.at(R.atEnd ? R.rm.total : 0).position, up = mouth[1] - end[1];
  if (Math.hypot(mouth[0] - end[0], mouth[2] - end[2]) > MEETS_WITHIN || Math.abs(up) <= MEETS) return;
  throw new Error("The " + (R.atEnd ? "last" : "first") + " point of \"" + name + "\" stands " + Math.abs(up).toFixed(2) + " m " + (up > 0 ? "below" : "above") + " the main road where this slip meets it: " + (up > 0 ? "raise" : "lower") + " it by that.");
}

export function buildSlip(slip, object) {
  const road = object.refs && object.refs.main;
  if (!road || !road.components.curve || !road.components.road) return [];
  const kind = pick(slip.kind, SLIP_KINDS), side = pick(slip.side, SIDES);
  // Over a Height Map the taper's bank (or bed) reaches the ground, with a section at least every REACH_EVERY metres.
  const reach = groundOf(object);
  const mp = laidProfile(road.components.road, reach);
  const nat = isNatural(road.components.road);
  const ramp = object.refs && object.refs.ramp;
  const rp = ramp && ramp.components.road ? laidProfile(ramp.components.road, reach) : profileOf("slip road");
  const main = roadAsBuilt(object, road, slip.terrain, nameItHere("slip")), { m, path } = main;
  const e = mp.deck + mp.kerb, width = 2 * rp.deck;
  // The taper's outer shoulder is the ramp's: the lane it adds is the ramp's lane, and the ramp ends against it
  // at the mouth. With the main road's own (a freeway's 1 m edge strip and 2 m roll against a slip road's 0.3 m
  // and 1.2 m) the taper's tarmac strip stood over the ramp's grass there, and the melt rounded it into a lump
  // under the edge line. The deck keeps the main road's cross-slope. Without a natural ramp road, the main road's.
  const tp = ramp && ramp.components.road && isNatural(ramp.components.road) && nat
    ? Object.assign({}, mp, { natural: Object.assign({}, rp.natural, { crossfall: mp.natural.crossfall }), bed: mp.bed && (rp.bed || mp.bed) })
    : mp;
  // Off-ramp: thin end at `at`, widening to full over the taper, then full to the mouth.
  // On-ramp: the mouth at `at`, full along the parallel, then narrowing to nothing.
  // Braynard drives on the right (Joe, 2026-11-22): on the main road's right its traffic runs along the
  // curve, on its left against it, so a slip on the left is laid back along the curve from `at`.
  let t = Math.max(1, slip.taper), par = Math.max(0, slip.parallel);
  const travel = pick(slip.side, SIDES) === "left" ? -1 : 1;
  const at = Math.max(0, Math.min(m.total, slip.at));
  const from = travel > 0 ? at : Math.max(0, at - t - par), to = travel > 0 ? Math.min(m.total, at + t + par) : at;
  if (to - from < 1) return [];
  offMouths(main, from, to, "This slip's lane");
  // Where the road ends before the slip does, the taper and the full lane both shorten to what is left, so the lane
  // still reaches its full width at the ramp's mouth.
  const fit = (to - from) / (t + par);
  if (fit < 1) { t *= fit; par *= fit; }
  const stations = travel > 0
    ? (kind === "off-ramp" ? [[from, THIN], [from + t, width], [to, width]] : [[from, width], [from + par, width], [to, THIN]])
    : (kind === "off-ramp" ? [[from, width], [to - t, width], [to, THIN]] : [[from, THIN], [to - par, width], [to, width]]);
  const mirror = side === "left";
  const interval = road.components.road.interval > 0 ? road.components.road.interval : 2;
  // How wide the lane is at `d` metres along the main road, held past either end.
  const wAt = (d) => {
    if (d <= stations[0][0]) return stations[0][1];
    for (let k = 0; k + 1 < stations.length; k++) {
      const [a, wa] = stations[k], [b, wb] = stations[k + 1];
      if (d <= b) return b - a > 0.01 ? wa + (wb - wa) * (d - a) / (b - a) : wb;
    }
    return stations[stations.length - 1][1];
  };
  // The taper's curve: the main road's curve cut at each station, every point carrying its own section, level and
  // leaning across as the main road is there.
  const points = [], widths = [];
  for (let k = 0; k + 1 < stations.length; k++) {
    const [d0, w0] = stations[k], [d1, w1] = stations[k + 1];
    if (d1 - d0 < 0.01) continue;
    const run = alongRoad(main, d0, d1, !reach ? 0 : w0 === w1 ? REACH_EVERY : interval);
    joinOn(points, run.points);
    widths.push(...run.along.slice(widths.length ? 1 : 0).map(wAt));
  }
  const eased = pointFrames(points).map((f) => easeAt(main.mouths, f)), edges = points.map(() => e), levels = eased.map((q) => q.level);
  if (reach) reachTaper(reach, points, tp, edges, widths, mirror, nat, levels);
  else points.forEach((q, i) => { q.section = taperSection(tp, e, widths[i], mirror, nat, undefined, undefined, levels[i]).outline; });
  points.forEach((q, i) => { q.section = leaning(q.section, eased[i].lean); });
  const { outline, roles } = taperSection(tp, e, width, mirror, nat);
  const faces = {};
  roles.forEach((role, i) => {
    if (role === "grass") faces["band " + (i + 1)] = GRASS;
    else if (role === "kerb") faces["band " + (i + 1)] = KERB;
  });
  faces["start"] = faces["end"] = GRASS;
  const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval, faces };
  // The ramp mouth: the middle of the full-width lane where the ramp road meets it.
  const mouthAt = (kind === "off-ramp") === (travel > 0) ? to : from;
  const sgn = mirror ? -1 : 1;
  // On a crowned (natural) main road the lane is lower out at its edge by the crossfall, and near a junction it leans
  // with the road: the ramp meets it there.
  const middle = e + width / 2, at0 = easeAt(main.mouths, path.at(mouthAt));
  const mouth = path.offset(mouthAt, sgn * middle, at0.lean * sgn * middle - (nat ? middle * crossfallAt(mp.natural, at0.level) : 0));
  const r3d = (v) => Math.round(v * 1000) / 1000;
  // Where the main road cuts the ground, so does the taper, widening with it.
  const cutting = !!(object.refs && object.refs.terrain);
  const cutKids = [];
  if (cutting) {
    // The cut runs on MOUTH_CUT metres past the mouth at full width, back along the main road. Ending square at
    // the mouth, as the ramp's own cut does, it left a sliver of ground standing between the two (the main road
    // and the ramp meet at a slight angle), and the ramp's melt pulled its deck up over it: a tarmac hump and a
    // hooked edge line just before the mouth on Home Farm's On-ramp.
    // Only with a ramp road: without one, nothing meets the mouth and the cut would notch the ground past it.
    const mouthStart = (kind === "off-ramp") !== (travel > 0);   // the mouth is the taper's start
    const over = ramp && ramp.components.curve ? MOUTH_CUT : 0;
    const c0 = mouthStart ? Math.max(0, from - over) : from, c1 = mouthStart ? to : Math.min(m.total, to + over);
    const { points: cutPts, along } = alongRoad(main, c0, c1, reach && tp.bed ? interval : 6), wide = along.map(wAt);
    const secs = reach && tp.bed ? laneClears(reach, cutPts, tp, wide.map(() => e), wide, mirror, main.mouths)
      : pointFrames(cutPts).map((f, i) => leaning(taperCut(tp, e, wide[i], mirror, nat), easeAt(main.mouths, f).lean, false));
    cutPts.forEach((q, i) => { q.section = secs[i]; });
    cutKids.push({
      name: "clear",
      components: {
        world_shape: { shape: "Sweep", operation: "Subtract", outline: secs[0], follow: "Upright", rings: "Square", interval: 1 },
        curve: { closed: false, points: cutPts },
      },
    });
  }
  // The ramp road, measured once for the tilt and the gore both.
  const R = rampOf(object, kind, reach, slip.terrain);
  if (R) rampMeets(R, mouth, ramp.name);
  const tilt = rampTilt(R, main, road, mp, Math.max(0, from - 200), Math.min(m.total, to + 50));
  // The paved gore between the ramp and the main road, where they close to a point at the mouth.
  const shapeOf = (outline, goreFaces) => ({ shape: "Sweep", outline, follow: "Upright", rings: "Square", interval, faces: goreFaces });
  const gore = buildGore(R, main, road, mp, mouthAt, e, sgn, cutting, shapeOf);
  return cutKids.concat(gore, tilt ? [tilt] : [], [
    {
      name: "taper",
      components: {
        world_shape: shape, curve: { closed: false, points }, material: { asset: mp.material },
        // Its edge line (materials/road_deck.material.wgsl, role 3), in
        // the main road's u (from this taper's start) and across.
        material_values: {
          role: 3, taper_e: [e, mirror ? -1 : 1, 0, 0],
          taper_w1: [0, stations[0][1], stations[1][0] - from, stations[1][1]].map((x) => Math.round(x * 1000) / 1000),
          taper_w2: [stations[1][0] - from, stations[1][1], stations[2][0] - from, stations[2][1]].map((x) => Math.round(x * 1000) / 1000),
        },
      },
    },
    {
      name: "ramp mouth",
      position: mouth.map(r3d),
      components: {
        road_link: {
          main: road.name, ramp: ramp ? ramp.name : "", kind, side,
          main_from: r3d(from), main_to: r3d(to), mouth: r3d(mouthAt),
        },
      },
    },
  ]);
}
