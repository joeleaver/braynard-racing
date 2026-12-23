// Fitting a road's bed, banks and clears to the ground under it, read from its Height Map.
// A helper, not a component file.
import { STEPS, add, bezier, fine, len, scaled, sub } from "../../systems/curves";
import { easeAt, leaning } from "./junction_table";
import { lean } from "./layers";
import { CUT_BELOW, CUT_SLOPE, bedReach, bedTop, bothSides } from "./sections";

// Up across a path heading `along` (a unit vector), as Playweft's frames take it (pw_components
// `upright`): +Y laid square to it, or +X where it runs straight up.
function uprightOf(along) {
  const unit = (v) => { const l = Math.hypot(...v); return l > 0 ? v.map((x) => x / l) : null; };
  return unit([-along[0] * along[1], 1 - along[1] * along[1], -along[2] * along[1]])
    || unit([1 - along[0] * along[0], -along[1] * along[0], -along[2] * along[0]]) || [0, 1, 0];
}

// The frame an Upright Sweep stands its section in at each of a curve's `points` (no tilt): along the
// curve's heading there, up as near the world's up as that allows, right across. The heading is the point's
// handle out, else its handle in; where both are left at the point (a corner), the chord across the nearest
// step of the span beside it, as Playweft's curve takes a vanished heading (CurvePath::direction).
export function pointFrames(points) {
  const spanAfter = (i) => [points[i].position, add(points[i].position, points[i].handle_out), add(points[i + 1].position, points[i + 1].handle_in), points[i + 1].position];
  return points.map((q, i) => {
    const ways = [() => q.handle_out, () => scaled(q.handle_in, -1)];
    if (i + 1 < points.length) ways.push(() => { const c = spanAfter(i); return sub(bezier(c, 1 / STEPS), c[0]); });
    if (i > 0) ways.push(() => { const c = spanAfter(i - 1); return sub(c[3], bezier(c, 1 - 1 / STEPS)); });
    let h = null;
    for (const way of ways) { const v = way(); if (len(v) > 1e-9) { h = v; break; } }
    // Past those (a span of no length), the way to the nearest point standing elsewhere; a curve all at one
    // point has no way and draws nothing, so any frame does there.
    for (let k = 1; !h && k < points.length; k++) {
      if (i + k < points.length && len(sub(points[i + k].position, q.position)) > 1e-9) h = sub(points[i + k].position, q.position);
      else if (i - k >= 0 && len(sub(q.position, points[i - k].position)) > 1e-9) h = sub(q.position, points[i - k].position);
    }
    if (!h) h = [1, 0, 0];
    const along = scaled(h, 1 / len(h));
    const up = uprightOf(along);
    const right = [along[1] * up[2] - along[2] * up[1], along[2] * up[0] - along[0] * up[2], along[0] * up[1] - along[1] * up[0]];
    return { position: q.position, along, up, right };
  });
}

// A point `a` metres right and `b` up of the curve at frame `f` (`path.at`): `path.offset` from a
// frame taken once, since finding the place on the curve is most of what an offset costs.
export const across = (f, a, b) => {
  const o = f.position, r = f.right, u = f.up;
  return [o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b];
};

// The least depth at which each of `rows` has its toes `bury` below the ground, from `from[i]` (row i's
// least) to `most`, `toes(row, t)` giving the row's toes at depth `t` as a list of [x, y, z] (one section's
// toe, or the same toe placed in several frames that must all take one depth). Tried every `coarse` metres
// first, then by `step` inside the bracket that holds the first buried one. Every row's least depth is asked
// alone first, since most toes are buried there (a road near the level of its ground), and only the rows
// that are not climb the rest of their ladder: three questions to the ground, however many rows, and a
// fraction of the toes. A row is buried at a depth when every toe of it with ground under it is; a toe with
// none (off the map) holds nothing up. A deeper toe found past a bump is still buried, only deeper than it
// need be. A row never buried answers Infinity where there is ground under its deepest toes (a hillside
// falling away more steeply than the bank: the bank never reaches it), and null where there is none.
function shallowest(ground, rows, toes, from, most, step, coarse, bury) {
  const ladders = rows.map((_, i) => {
    const ladder = [];
    for (let t = from[i]; t < most - 1e-9; t += coarse) ladder.push(t);
    ladder.push(Math.max(most, from[i]));
    return ladder;
  });
  const ask = (pairs) => {
    const sets = pairs.map(([row, t]) => toes(row, t));
    const heard = ground.at(sets.flat().map((p) => [p[0], p[2]]));
    let h = 0;
    return sets.map((set) => {
      let any = false, all = true;
      for (const p of set) {
        const g = heard[h++];
        if (!g) continue;
        any = true;
        if (p[1] > g.height - bury) all = false;
      }
      return any ? all : null;
    });
  };
  const first = ask(rows.map((row, i) => [row, ladders[i][0]]));
  const climb = [];
  rows.forEach((row, i) => { if (first[i] !== true) for (let k = 1; k < ladders[i].length; k++) climb.push([row, ladders[i][k]]); });
  const rest = climb.length ? ask(climb) : [];
  const out = [], fine = [], of = [];
  let at = 0;
  rows.forEach((row, i) => {
    const ladder = ladders[i];
    let tried = [first[i]];
    if (first[i] !== true) {
      tried = tried.concat(rest.slice(at, at + ladder.length - 1));
      at += ladder.length - 1;
    }
    const c = tried.indexOf(true);
    if (c < 0) return out.push(tried[tried.length - 1] === null ? null : Infinity);
    out.push(ladder[c]);
    for (let t = c > 0 ? ladder[c - 1] + step : ladder[c]; t < ladder[c] - 1e-9; t += step) {
      fine.push([row, t]);
      of.push(i);
    }
  });
  if (fine.length) ask(fine).forEach((buried, j) => { if (buried && fine[j][1] < out[of[j]]) out[of[j]] = fine[j][1]; });
  return out;
}

// Banks that reach the ground (Playweft's pw.ground). Every bank built over a Height Map goes through
// fitBanks: a road's spans and abutment tails, a slip's taper, a turn lane and pocket, and a junction's
// corner shoulders. A bank's toe stands REACH_BURY below the ground; its depth is found in REACH_STEP
// steps up to REACH_MAX; every point of a bank's curve carries a section of its own (a point with none would
// take the Sweep's shared outline, not ease between its neighbours), the points standing at most REACH_EVERY
// metres apart, and the ground under a section is read every REACH_ACROSS metres across. A bank that never
// reaches the ground within REACH_MAX (a hillside falling away more steeply than the bank) stops REACH_MAX
// deep, its toe above the ground: a fill can't meet such a slope, which wants a retaining wall instead.
export const REACH_BURY = 0.5, REACH_STEP = 0.5, REACH_COARSE = 4, REACH_MAX = 40, REACH_ACROSS = 2, REACH_EVERY = 12;

// For each of `frames` (a section's place: pointFrames or path.at) and each of `banks`, the least depth from
// `least` at which that bank's toe is buried. A bank is a function (i, t) → its toe's distance across
// (right +) in frame i's section at depth t; the toe stands t below the section's origin. `options`:
// `atLeast(i, b)`, a bank's least depth at a frame (or undefined), `offMap(i, b)`, the depth it takes
// where there is no ground under its toe (else `least`), and `with(i)`, more frames (or none) that carry
// frame i's section too (an abutment tail running on from a road's end): its toes there are fitted with
// its own, at one depth, and the ground under them counts towards its low.
// Each frame then takes, bank by bank, the deepest of its own and its neighbours' (of every frame,
// `together`), so the toes stay buried where a Sweep eases from one section to the next; where its own toe
// would then stand clear of the ground (the ground falls away past it), it goes on down to the next depth
// at which the toe is buried, or keeps its own if there is none.
// Answers `deep` (per frame, per bank), `lows` and `low`: the lowest ground under each section (from the
// furthest toe on one side to the furthest on the other, and the origin), less REACH_BURY, as a height in
// that section's own space, or Infinity where no ground was found; `low` is the lowest of them. A section
// whose bottom is no higher than its low has ground over all of it.
export function fitBanks(ground, frames, banks, least, together, options) {
  const opt = options || {};
  const rows = frames.flatMap((_, i) => banks.map((_, b) => [i, b]));
  const placed = frames.map((f, i) => [f].concat((opt.with && opt.with(i)) || []));
  const toe = ([i, b], t) => { const x = banks[b](i, t); return placed[i].map((f) => across(f, x, -t)); };
  const found = shallowest(ground, rows, toe, rows.map(() => least), REACH_MAX, REACH_STEP, REACH_COARSE, REACH_BURY);
  const own = rows.map(([i, b], k) => {
    const f = found[k] === null ? (opt.offMap ? opt.offMap(i, b) : least) : Math.min(found[k], REACH_MAX);
    const min = opt.atLeast ? opt.atLeast(i, b) : undefined;
    return min !== undefined && min > f ? min : f;
  });
  const need = rows.map(([i, b]) => {
    const near = together ? frames.map((_, j) => j) : [i - 1, i, i + 1].filter((j) => j >= 0 && j < frames.length);
    return Math.max(...near.map((j) => own[j * banks.length + b]));
  });
  const deeper = rows.map((_, k) => k).filter((k) => need[k] > own[k] && found[k] !== null);
  const settled = own.slice();
  for (const k of deeper) settled[k] = need[k];
  if (deeper.length) {
    const again = shallowest(ground, deeper.map((k) => rows[k]), toe, deeper.map((k) => need[k]), REACH_MAX, REACH_STEP, REACH_COARSE, REACH_BURY);
    deeper.forEach((k, j) => { if (again[j] === Infinity) settled[k] = own[k]; else if (again[j] !== null) settled[k] = again[j]; });
  }
  const deep = frames.map((_, i) => banks.map((_, b) => settled[i * banks.length + b]));
  // The ground under each section, as a height in the section's own space. On a grade the section's up
  // leans forward: a section-space height h stands h·up_y above its origin's line and h·up's run (up_x, up_z)
  // along the road from it, where the ground stands g + h·(up's run · the ground's gradient), the gradient
  // read off the ground's normal. So h = (g − REACH_BURY − y) / (up_y − up's run · gradient): one reading.
  const under = [], at = [];
  deep.forEach((ds, i) => {
    const xs = ds.map((t, b) => banks[b](i, t));
    const from = Math.min(0, ...xs), to = Math.max(0, ...xs);
    const cnt = Math.max(1, Math.ceil((to - from) / REACH_ACROSS));
    for (const f of placed[i]) {
      for (let j = 0; j <= cnt; j++) {
        under.push(i);
        at.push({ f, q: across(f, from + ((to - from) * j) / cnt, 0) });
      }
    }
  });
  const lows = frames.map(() => Infinity);
  ground.at(at.map(({ q }) => [q[0], q[2]])).forEach((g, j) => {
    if (!g) return;
    const up = at[j].f.up, n = g.normal;
    // Where the ground leans more than half way to the road's up along it, its gradient says little
    // about the ground a section's height away: read it as level there.
    const lean = n[1] > 0 ? (up[0] * -n[0] + up[2] * -n[2]) / n[1] : 0;
    const h = (g.height - REACH_BURY - at[j].q[1]) / (lean < up[1] / 2 ? up[1] - lean : up[1]);
    lows[under[j]] = Math.min(lows[under[j]], h);
  });
  return { deep, lows, low: Math.min(...lows) };
}

// The drawn ground (Playweft's pw.ground) of the Height Map an object's `terrain` names, for fitting banks
// to: null with no terrain set, where the ground can't be read there, or on an editor whose builders
// can't read the ground at all (before Playweft #780). Without it everything builds as with no terrain.
export const groundOf = (object) => (object.refs && object.refs.terrain && typeof pw.ground === "function" ? pw.ground(object.refs.terrain) : null);

// The ground across each frame, as heights above the curve there: at `offsetsAt(i)` metres right (negative: left),
// as many at every frame.
function groundAcross(ground, frames, offsetsAt) {
  const at = ground.at(frames.flatMap((fr, i) => offsetsAt(i).map((o) => { const q = across(fr, o, 0); return [q[0], q[2]]; })));
  const n = at.length / frames.length;
  return frames.map((fr, i) => at.slice(i * n, (i + 1) * n).map((g) => (g ? g.height - fr.position[1] : null)));
}
// How deep a span's bed goes: its skirt below the lowest ground under its edges, in half metres.
export function bedBottom(ground, points, p, f) {
  const X = bedReach(p, f);
  return skirtBottom(ground, points, () => [-X, -X / 2, 0, X / 2, X], f);
}
// The same under any run of points, the ground looked at `offsetsAt(i)` metres across each.
export function skirtBottom(ground, points, offsetsAt, f) {
  const rows = groundAcross(ground, pointFrames(points), offsetsAt);
  const low = Math.min(-0.3, ...rows.flat().filter((h) => h !== null));
  return Math.floor((low - f.skirt) * 2) / 2;
}
// The clearance over a stretch: each point's own section, under the bed's top by CUT_BELOW, then one side from the
// bed's rim up to half a metre over the ground there, reaching out 1:CUT_SLOPE of the height
// past CLEAR_UP. A shallow one so stays no wider than the bed's rim. A road's bends must be wider than the bed's
// reach (5.12 m for a two-lane): Studio refuses a sweep that folds, and names the bend.
const CLEAR_UP = 1;
// How far inside the bed's (or slab's) sides a clearance's sides stand. Where the two trace the curve a hair
// apart, the crack between the ground's wall and the bed's capped the melt's reach along the whole rim
// (Playweft #851 closes exact contact); a centimetre in, the ground meets the bed's side and rounds out.
export const CLEAR_INSET = 0.01;
export function clearSections(ground, points, p, f, mouths) {
  return clearances(ground, pointFrames(points), () => bothSides(bedTop(p, f, false)), true, mouths);
}
// The clearance under any top: `topAt(i)` is the top's [x, y] at each point, left to right, as many at every one.
// Its right side opens out over CLEAR_UP; its left does too with `both`, else it stands straight up (a lane's
// inner side, inside its road's own clearance).
export function clearances(ground, frames, topAt, both, mouths = []) {
  const eased = frames.map((fr) => easeAt(mouths, fr));
  const tops = frames.map((_, i) => {
    const top = leaning(topAt(i), eased[i].lean, false), l = top[0][0] + (both ? CLEAR_INSET : 0), x = top[top.length - 1][0] - CLEAR_INSET;
    return top.map(([a, b]) => [Math.max(l, Math.min(x, a)), b - CUT_BELOW]);
  });
  const ends = (i) => [tops[i][0][0], tops[i][tops[i].length - 1][0]];
  const rows = groundAcross(ground, frames, (i) => {
    const [l, x] = ends(i);
    // Across the top as well as at its rims: a freeway's are 36 m apart, and a knoll between them stands higher.
    return (both ? [l - 4, l - 1] : []).concat([0, 1, 2, 3, 4, 5, 6].map((k) => l + ((x - l) * k) / 6), [x + 1, x + 4]);
  });
  return rows.map((row, i) => {
    const [l, x] = ends(i);
    const h = Math.max(0, ...row.filter((v) => v !== null)) + 0.5;
    // A junction's own cut has upright sides: the road's come upright as they reach it, so the two meet with no jag.
    const open = Math.max(0, h - CLEAR_UP) * CUT_SLOPE * (1 - eased[i].level);
    return tops[i].concat([[x + open, h], [both ? l - open : l, h]]).map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  });
}
