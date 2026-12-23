// Turn lanes: what an `approach` asks of a road where it reaches a junction (components/road.ts).
// A helper, not a component file.
import { REACH_EVERY, clearances, fitBanks, groundOf, pointFrames, skirtBottom } from "./ground_fit";
import { easeAt, leaning } from "./junction_table";
import { SHORTEST, apart, joinOn, opening } from "../../systems/curves";
import { LANE_INTERVAL, THIN, alongRoad, laneClears, reachTaper, taperSection } from "./lanes";
import { RULE_CODES, STOP_OUT, TURNS, ruleFor } from "./markings";
import { EASE, EASE_LOFT, GRASS, KERB, MARKS, isNatural, laidProfile, pick, profileName } from "./profiles";
import { bedReach, bedSection, bedTop, bothSides, naturalSection, roadSection, roadToe, section } from "./sections";

// How far a junction's corner fillets reach into the decks they sit between.
const OVERLAP = 0.5;
// Every turn lane on a road, laid by the road's own builder: it alone sees all of the road's junctions without anyone
// naming them, so the lanes lie on the road however close those are. `object` is the road's, `road` its card, and
// `built` the road as it is built. Each `approach` naming the road says what it wants (components/road.ts).
export function turnLanes(object, road, built) {
  const lanes = [];
  for (const b of object.backRefs || []) {
    const a = b.component === "approach" && b.field === "road" && b.components.approach;
    if (!a || pick(a.turn, TURNS) === "none") continue;
    const j = Object.values(object.refs).find((q) => q && q.id === a.junction && q.components.junction);
    const i = j ? built.gaps.findIndex((g) => g[3] === j.id) : -1, dir = pick(a.dir, ["in", "out"]);
    if (i < 0) continue;
    // The mouth this arm reaches: the gap's start for an incoming arm, its end for an outgoing one. The lane has the road
    // from there to the next junction, or to the road's end. A mouth inside another junction has no road to lay it on.
    const inn = dir === "in", dm = built.gaps[i][inn ? 0 : 1], others = built.gaps.filter((g, k) => k !== i);
    if (others.some((g) => (inn ? g[0] < dm - 0.01 && g[1] > dm - 0.01 : g[0] < dm + 0.01 && g[1] > dm + 0.01))) continue;
    const far = inn ? Math.max(0, ...others.map((g) => g[1]).filter((d) => d <= dm)) : Math.min(built.m.total, ...others.map((g) => g[0]).filter((d) => d >= dm));
    if (Math.abs(far - dm) >= SHORTEST) lanes.push({ approach: a, junction: j, dir, dm, far });
  }
  // Two lanes that share one stretch, one from each end, have half of it each.
  for (const l of lanes) l.room = Math.abs(l.far - l.dm) / (lanes.some((q) => q !== l && q.dir !== l.dir && Math.abs(q.dm - l.far) < 0.01) ? 2 : 1);
  const names = {};
  return lanes.flatMap((l) => layLanes(object, road, built, l)).map((c) => {
    names[c.name] = (names[c.name] || 0) + 1;
    return names[c.name] > 1 ? Object.assign(c, { name: c.name + " (" + names[c.name] + ")" }) : c;
  });
}

// One approach's turn lanes.
function layLanes(object, road, built, { approach, junction: j, dir, dm, room }) {
  const turn = pick(approach.turn, TURNS);
  // Over a Height Map the lanes' banks (or beds) reach the ground, with a section at least every REACH_EVERY metres.
  const reach = groundOf(object), p = laidProfile(road, reach), nat = isNatural(road);
  const { m, mouths } = built;
  // Where there isn't room for the whole of it, the lane and its taper both shorten to what there is.
  const fit = Math.min(1, room / (Math.max(EASE, approach.length) + approach.taper));
  const e = p.deck + p.kerb, w = p.deck, len = Math.max(Math.min(EASE, room), Math.max(EASE, approach.length) * fit), tap = Math.min(approach.taper * fit, room - len);
  // Where along the road it is thin and where it is full, from far to the mouth (and 0.5 m on into the pad), in the
  // road's own order.
  const hold = (d) => Math.max(0, Math.min(m.total, d));
  const stations = (thin, full) => (dir === "in" ? [[dm - len - tap, thin], [dm - len, full], [dm + OVERLAP, full]] : [[dm - OVERLAP, full], [dm + len, full], [dm + len + tap, thin]])
    .map(([d, x]) => [hold(d), x]);
  const start = stations(0, 0)[0][0];
  // Incoming traffic drives forward along the road on an "in" arm, backward on an "out" arm; its left
  // is the road's left (−across) on "in", the road's right on "out".
  // Braynard drives on the right (Joe, 2026-11-22). A right-turn lane is built on the traffic's right edge,
  // outside the road; a left-turn lane opens in the road's middle (the pocket, below).
  const sides = [];
  const pocket = turn === "left" || turn === "both";
  if (turn === "right" || turn === "both") sides.push(dir === "in" ? "right" : "left");
  // The road's curve along the lane, how far each point has opened between the stations' two values, and how the road
  // stands across there (easeAt): level and leaning near a junction, its own or the next one, as the road is.
  const layOut = (thin, full) => {
    const points = [], open = [], st = apart(stations(thin, full));
    for (let k = 0; k + 1 < st.length; k++) {
      const [d0, x0] = st[k], [d1, x1] = st[k + 1];
      const run = alongRoad(built, d0, d1, !reach ? 0 : x0 !== x1 ? LANE_INTERVAL : REACH_EVERY);
      joinOn(points, run.points);
      open.push(...run.along.slice(open.length ? 1 : 0).map((d) => x0 + (x1 - x0) * (d - d0) / (d1 - d0)));
    }
    const eased = pointFrames(points).map((f) => easeAt(mouths, f));
    return { points, open, eased, levels: eased.map((q) => (nat && EASE_LOFT ? q.level : 0)) };
  };
  // The line across the turn lane and its arrows (materials/road_deck.material.wgsl, role 4), in the
  // road's u from the lane's start: traffic drives along +u on an "in" arm, -u on an "out" arm.
  const dirSign = dir === "in" ? 1 : -1;
  const uLine = dir === "in" ? dm - STOP_OUT - start : dm + STOP_OUT - start;
  const code = RULE_CODES[ruleFor(j, object.id)] || 0;
  const marks0 = (MARKS[profileName(road.profile)] || MARKS["two-lane"])[0];
  const barFrom = Math.min(marks0[0] + marks0[2], e);
  // With a pocket the road is half a lane wider each side, so a right-turn lane starts that much further out.
  const shift = pocket ? w / 2 : 0;
  const out = [];
  // Where the road lays a bed its lanes do too, each with its own clearance out of the ground: the road's is only
  // as wide as the road.
  const clearOf = (name, points, secs) => ({
    name,
    components: {
      world_shape: { shape: "Sweep", operation: "Subtract", outline: secs[0], follow: "Upright", rings: "Square", interval: LANE_INTERVAL },
      curve: { closed: false, points: points.map((q, i) => ({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out, section: secs[i] })) },
    },
  });
  for (const side of sides) {
    const mirror = side === "left";
    // The way it turns, to the traffic: on an "in" arm the road's left is the traffic's left.
    const turnsLeft = dir === "in" ? mirror : !mirror;
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const marks = {
      role: 4,
      lane: [r3((mirror ? -1 : 1) * (e + shift + w / 2)), r3(w / 2), dirSign, turnsLeft ? 2 : 3],
      arrows: [r3(uLine - dirSign * 12), r3(uLine - dirSign * 24), 0, 0],
      // The bar across it carries on from the deck's (which ends at the edge line's outer edge) to the
      // lane's far edge, so it spans every approach lane with no gap.
      lane_line: [r3(uLine), code, r3(barFrom + shift), r3(e + shift + w - 0.2)],
    };
    const { points, open: widths, eased, levels } = layOut(THIN, w);
    // It starts at the road's own edge and moves out with it as the pocket opens, over the same taper.
    const edges = widths.map((x) => e + shift * Math.max(0, Math.min(1, (x - THIN) / (w - THIN))));
    if (reach) reachTaper(reach, points, p, edges, widths, mirror, nat, levels);
    else points.forEach((q, i) => { q.section = taperSection(p, edges[i], widths[i], mirror, nat, undefined, undefined, levels[i]).outline; });
    points.forEach((q, i) => { q.section = leaning(q.section, eased[i].lean); });
    if (p.bed) out.push(clearOf("turn lane " + side + " clear", points, laneClears(reach, points, p, edges, widths, mirror, mouths)));
    const { outline, roles } = taperSection(p, e + shift, w, mirror, nat);
    const faces = {};
    roles.forEach((role, i) => {
      if (role === "grass") faces["band " + (i + 1)] = GRASS;
      else if (role === "kerb") faces["band " + (i + 1)] = KERB;
    });
    faces["start"] = faces["end"] = GRASS;
    // The end at the mouth is inside the pad: tarmac, so no grass shows where the melt rounds the joint.
    delete faces[dir === "in" ? "end" : "start"];
    const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval: LANE_INTERVAL, faces };
    out.push({ name: "turn lane " + side, components: { world_shape: shape, curve: { closed: false, points }, material: { asset: p.material }, material_values: marks } });
  }
  if (pocket) {
    // The left-turn pocket: the whole road laid again over the approach, a centimetre up, widening by half
    // a lane each side over the taper and full to the mouth, with its own markings (role 5): the double
    // yellow moves left round the turn lane, a white line opens on its right, arrows, and the stop bar
    // across every approach lane. Level over the last EASE metres, as the road is.
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const half = w / 2;
    // The road `wide` (the profile widened), a centimetre up; with `fit` (over a Height Map) its banks fitted.
    const wideOf = (ex) => Object.assign({}, p, { deck: p.deck + ex });
    const secOf = (wide, level, fit) => {
      const sec = p.bed ? bedSection(wide, p.bed, level, fit.bottom) : fit ? roadSection(wide, nat, level, fit) : nat ? naturalSection(wide, level) : section(wide, false);
      return { outline: sec.outline.map(([a, b]) => [a, Math.round((b + 0.01) * 1000) / 1000]), faces: sec.faces };
    };
    const { points, open, eased, levels: lvls } = layOut(0, half);
    // One widened profile per point, so roadToe's kept shoulder ends serve every question about it.
    const wides = open.map(wideOf);
    // Over a Height Map its banks reach the ground as the road's do, at every point, and its shared outline
    // and faces are of the fitted shape, as its points' sections are.
    const shared = reach ? { left: 0, right: 0, bottom: Infinity } : undefined;
    if (p.bed) {
      const bottom = skirtBottom(reach, points, (i) => { const X = bedReach(wides[i], p.bed); return [-X, -X / 2, 0, X / 2, X]; }, p.bed);
      points.forEach((q, i) => { q.section = secOf(wides[i], lvls[i], { bottom }).outline; });
    } else if (reach) {
      const toe = (i, t) => roadToe(wides[i], nat, lvls[i], t);
      const { deep, low } = fitBanks(reach, pointFrames(points), [(i, t) => -toe(i, t), toe], nat ? p.natural.depth : p.depth, false);
      points.forEach((q, i) => { q.section = secOf(wides[i], lvls[i], { left: deep[i][0], right: deep[i][1], bottom: low }).outline; });
    } else points.forEach((q, i) => { q.section = secOf(wides[i], lvls[i]).outline; });
    points.forEach((q, i) => { q.section = leaning(q.section, eased[i].lean); });
    if (points.length >= 2) {
      if (p.bed) out.push(clearOf("turn pocket clear", points, clearances(reach, pointFrames(points), (i) => bothSides(bedTop(wides[i], p.bed, false)), true, mouths)));
      const { outline: own, faces } = secOf(wideOf(half), false, shared);
      // With a fit, its shared outline is its first point's (every point carries one of the fitted shape).
      const outline = reach ? points[0].section : own;
      delete faces.start; delete faces.end;           // its ends sit on the road and in the pad: tarmac
      const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval: LANE_INTERVAL, faces };
      const laneW = marks0[0];
      out.push({
        name: "turn pocket",
        components: {
          world_shape: shape, curve: { closed: false, points }, material: { asset: p.material },
          material_values: {
            role: 5,
            // [u where it is thin, u where it is full, half a lane, 0]: half a lane wider each side from full on.
            pocket: [...opening(apart(stations(0, 1))).map((d) => r3(d - start)), r3(half), 0],
            lane: [0, r3(laneW), dirSign, 2],
            arrows: [r3(uLine - dirSign * 12), r3(uLine - dirSign * 24), 0, 0],
            lane_line: [r3(uLine), code, 0, 0],
          },
        },
      });
    }
  }
  return out;
}
