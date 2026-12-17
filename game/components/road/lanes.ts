// What the lanes beside a road share, a slip's taper (slip.ts) and a turn lane (turn_lanes.ts): their cross-sections,
// their clears and the stretch of road they are laid along.
// A helper, not a component file.
import { alongOf, finer, piece, scaled } from "./curves";
import { clearances, fitBanks, pointFrames, skirtBottom } from "./ground_fit";
import { DECK_Y, EASE, VERGE_STEP, crossfallAt } from "./profiles";
import { CUT_BELOW, CUT_H, CUT_SLOPE, bedOut, shoulderOut } from "./sections";

// A widening lane's clearance (a slip's taper, a turn lane) against a road with a bed: under the lane's top from just
// inside the road's deck out to the lane's own rim. On the left (`mirror`) it is the same shape turned over.
export function laneClears(ground, points, p, edges, widths, mirror, mouths) {
  const cf = p.natural.crossfall, yAt = (x) => DECK_Y - x * cf;
  // For a lane on the left the frames look across the other way, so its offsets are the right's.
  const frames = pointFrames(points).map((f) => (mirror ? Object.assign({}, f, { right: scaled(f.right, -1) }) : f));
  const out = clearances(ground, frames, (i) => {
    const inner = edges[i] - 0.3, outer = edges[i] + widths[i];
    return [[inner, yAt(inner)], [outer, yAt(outer)]].concat(bedOut(p.natural, p.bed, outer, yAt(outer), cf, false).map(([a, b]) => [a, b]));
  }, false, mouths);
  return mirror ? out.map((sec) => sec.map(([a, b]) => [-a, b]).reverse()) : out;
}

// How wide a taper's thin end is beyond the main road's edge (it starts inside the main road's deck). Small, so
// its shoulder and bank start on the main road's and grow out of them: 0.6 left a square step there.
export const THIN = 0.05;
// While a lane widens over a Height Map it has a section at every ring of its Sweep (its interval): a Sweep eases from
// each section to the next, so ones further apart turned its straight edge into a row of soft steps, off the edge line
// painted along it. A turn lane's Sweeps have this interval; a slip's taper has its main road's.
export const LANE_INTERVAL = 1;
// A road's own curve from `d0` to `d1` metres along (`road`, as it is built), for something laid along it: points at most
// `every` metres apart (0: only the curve's own), and LANE_INTERVAL where the road eases across onto a junction. Answers
// the points and how far along the road each is.
export function alongRoad(road, d0, d1, every) {
  const cuts = [d0, d1];
  for (const [a, b] of road.gaps) for (const d of [a - EASE, a, b, b + EASE]) if (d > d0 + 0.05 && d < d1 - 0.05) cuts.push(d);
  cuts.sort((a, b) => a - b);
  const points = [], along = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [a, b] = [cuts[k], cuts[k + 1]], mid = (a + b) / 2;
    const near = road.gaps.some((g) => mid > g[0] - EASE && mid < g[1] + EASE), step = near ? LANE_INTERVAL : every;
    const own = piece(road.m, a, b), pts = step > 0 ? finer(own, step) : own;
    along.push(...alongOf(pts, a, b).slice(along.length ? 1 : 0));
    joinOn(points, pts);
  }
  return { points, along };
}
// Run `more` on from the end of `points`, where its first point stands.
export function joinOn(points, more) {
  if (points.length) points[points.length - 1].handle_out = more[0].handle_out;
  points.push(...(points.length ? more.slice(1) : more));
}
// The taper's cross-section on the right of the path, `w` metres wide beyond the main road's edge `e`:
// a deck strip from just inside the main road's deck out to e + w, then a verge a step lower and a bank
// down into the ground, as a road's own section. The bank runs `deep` metres down (at least the profile's
// depth) and the bottom lies no higher than `bottom`, when given. Answers the outline and each band's role.
export function taperSection(p, e, w, mirror, natural, deep, bottom, level) {
  if (natural) return taperNatural(p, e, w, mirror, deep, bottom, level);
  const y = DECK_Y, vy = y - VERGE_STEP, depth = deep > p.depth ? deep : p.depth;
  const floor = Math.min(bottom === undefined ? Infinity : bottom, -depth);
  const inner = e - 0.3, out = e + w, vout = out + p.verge, foot = vout + depth * p.slope;
  let outline = [[inner, floor], [foot, floor], [vout, vy], [out, vy], [out, y], [inner, y]];
  let roles = ["grass", "grass", "grass", "kerb", "deck", "grass"];
  if (mirror) {
    // The same shape on the left, still going round the same way.
    outline = outline.map(([a, b]) => [-a, b]).reverse();
    roles = roles.slice(0, -1).reverse().concat(roles.slice(-1));
  }
  return { outline: outline.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]), roles };
}

// The taper's section for a natural main road: its deck carries on the main road's crossfall out to
// e + w, then the same edge strip, rolled shoulder and bank as the road's own. `level`: with no crossfall, as
// the road's own section is at a junction's mouth.
function taperNatural(p, e, w, mirror, deep, bottom, level) {
  const n = p.natural, cf = crossfallAt(n, level), depth = deep > n.depth ? deep : n.depth;
  const floor = Math.min(bottom === undefined ? Infinity : bottom, -depth);
  const yAt = (x) => DECK_Y - x * cf;
  const inner = e - 0.3, out = e + w;
  // Against a road with a bed the lane's side is a bed's, with a skirt straight down.
  const side = p.bed && bedOut(n, p.bed, out, yAt(out), cf, level);
  const sh = side ? side.concat([[side[2][0], floor, "grass"]]) : shoulderOut(n, out, yAt(out), cf, depth);
  let outline = [[inner, floor], [sh[sh.length - 1][0], floor]];
  let roles = ["grass"];
  for (let i = sh.length - 2; i >= 0; i--) { outline.push([sh[i][0], sh[i][1]]); roles.push(sh[i + 1][2]); }
  outline.push([out, yAt(out)]); roles.push(sh[0][2]);
  outline.push([inner, yAt(inner)]); roles.push("deck");
  roles.push("grass");
  if (mirror) {
    outline = outline.map(([a, b]) => [-a, b]).reverse();
    roles = roles.slice(0, -1).reverse().concat(roles.slice(-1));
  }
  return { outline: outline.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]), roles };
}

// How far across a taper's bank toe stands at depth `t` (unmirrored: on the right).
function taperToe(p, e, w, natural, t, level) {
  if (!natural) return e + w + p.verge + Math.max(t, p.depth) * p.slope;
  const n = p.natural, out = e + w, cf = crossfallAt(n, level);
  const sh = shoulderOut(n, out, DECK_Y - out * cf, cf, Math.max(t, n.depth));
  return sh[sh.length - 1][0];
}

// A widening lane's sections (a slip's taper, a turn lane) at its `points`, each `widths[i]` wide, the bank
// reaching the ground (or, against a road with a bed, its skirt): the points' sections are replaced. One bottom for them all, the lowest. `edges`: how
// far across the lane starts at each point, the road's own edge there. `levels`: which
// points are level, at a junction's mouth (none, if it isn't given).
export function reachTaper(ground, points, p, edges, widths, mirror, natural, levels = []) {
  const sign = mirror ? -1 : 1;
  if (p.bed) {
    const rim = (i) => edges[i] + widths[i] + bedOut(p.natural, p.bed, 0, 0, 0, true)[2][0];
    const low = skirtBottom(ground, points, (i) => [edges[i], (edges[i] + rim(i)) / 2, rim(i)].map((x) => sign * x), p.bed);
    points.forEach((q, i) => { q.section = taperSection(p, edges[i], widths[i], mirror, natural, undefined, low, levels[i]).outline; });
    return;
  }
  const frames = pointFrames(points);
  const { deep, low } = fitBanks(ground, frames, [(i, t) => sign * taperToe(p, edges[i], widths[i], natural, t, levels[i])], natural ? p.natural.depth : p.depth, false);
  points.forEach((q, i) => { q.section = taperSection(p, edges[i], widths[i], mirror, natural, deep[i][0], low, levels[i]).outline; });
}

// A taper's cutting: under the taper's top surface by CUT_BELOW from inside the main road's deck out to
// the end of its shoulder, then up the cutting side to CUT_H. Same number of points at every width, so
// it lofts with the taper.
export function taperCut(p, e, w, mirror, natural) {
  const cf = natural ? p.natural.crossfall : 0;
  const yAt = (x) => DECK_Y - x * cf;
  const inner = e - 0.3, out = e + w;
  let chain;
  if (natural) chain = [[inner, yAt(inner)], [out, yAt(out)]].concat(shoulderOut(p.natural, out, yAt(out), cf, p.natural.depth).slice(0, 5).map(([a, b]) => [a, b]));
  else {
    const vy = DECK_Y - VERGE_STEP;
    chain = [[inner, DECK_Y], [out, DECK_Y], [out + 0.01, vy], [out + p.verge, vy], [out + p.verge + 0.01, vy], [out + p.verge + 0.02, vy], [out + p.verge + 0.03, vy]];
  }
  chain = chain.map(([a, b]) => [a, b - CUT_BELOW]);
  const [xe, ye] = chain[chain.length - 1];
  let outline = chain.concat([[xe + (CUT_H - ye) * CUT_SLOPE, CUT_H], [inner, CUT_H]]);
  // Round the outline the other way for a Sweep: the chain runs along the bottom, left to right.
  if (mirror) outline = outline.map(([a, b]) => [-a, b]).reverse();
  return outline.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
}
