// Working with a curve's own Bezier spans: measuring them, cutting them exactly, and finding where a curve crosses a
// junction's circle. Shared by the road builders (components/road.ts), the junction table (components/road/junction_table.ts)
// and the signs (components/road_sign.ts). It stands here, registering nothing, so tests can import it: they can't import
// anything in components/.

// The step nearest `step` that goes a whole number of times into a closed line `total` metres long, so whatever is laid
// out by it (a road's dashes) carries on over the place where the line meets itself. An open line keeps `step`.
export const roundStep = (total, step, closed) => (closed ? total / Math.max(1, Math.round(total / step)) : step);

// Whether piece `b` of a line carries on from piece `a` ({d0, d1}, metres along it): it starts where `a` ends, or, round
// a closed line `total` metres long, `a` ends and `b` starts at the place where the line meets itself.
export const carriesOn = (a, b, total, closed) => Math.abs(b.d0 - a.d1) < 0.01 || (closed && b.d0 < 0.01 && a.d1 > total - 0.01);

// The unbroken stretches among a line's pieces, those `takes` turns down breaking it as a gap does: for each, its pieces'
// numbers in order (`of`), and whether it is the whole of a closed line (`ring`: its last piece carries on into its
// first). A stretch through the place where a closed line meets itself is one stretch: the last pieces, then the first.
export function stretchesOf(pieces, total, closed, takes = () => true) {
  const out = [];
  pieces.forEach((q, k) => {
    if (!takes(q)) return;
    const run = out[out.length - 1], before = run && run.of[run.of.length - 1];
    if (run && before === k - 1 && Math.abs(q.d0 - pieces[before].d1) < 0.01) run.of.push(k);
    else out.push({ of: [k], ring: false });
  });
  if (!closed || !out.length) return out;
  const first = out[0], last = out[out.length - 1];
  if (!carriesOn(pieces[last.of[last.of.length - 1]], pieces[first.of[0]], total, true)) return out;
  if (first === last) { first.ring = true; return out; }
  return [...out.slice(1, -1), { of: [...last.of, ...first.of], ring: false }];
}

// ---- The curve, measured as the engine measures it (32 straight steps per Bezier span) ----------
export const STEPS = 32;
// A cut this close to one of the author's curve points is made at the point (`piece`): a millimetre, the
// precision a curve is written to anyway, so a cut leaves no sliver shorter than that beside a point.
const SNAP = 0.001;
// How gently rounding may bend a short part of a span (`piece`): its curve, written out, bends no tighter
// than this radius (m) where rounding alone made it bend. Far wider than any outline reaches, so a Sweep
// never folds on a bend that rounding made.
const BEND_KEEP = 1000;
// The shortest part (m) `piece` starts or ends with. One of the author's points nearer a cut than this gives way
// (`joined`), so no Sweep starts or ends on two points nearly at one place.
export const SHORTEST = 0.25;
// How far (m) past such a point the road is drawn afresh; beyond that it is the author's own curve. Over so short a
// way it keeps to the author's line within about a millimetre, where a straight runs into a 20 m bend and into far
// tighter ones.
const REDRAWN = 0.3;
// How far a curve may turn at a point (as a sine) for `joined` to run through it: more is a corner the author made.
// Drawn afresh over REDRAWN, a turn bends the tighter the bigger it is and the nearer the cut is to the point: at this
// limit, cut a centimetre from it, to a radius of about 8 m. A road's own points turn far less than this.
const CORNER = 0.01;
// Two spans of road only meet at a point the curve runs straight on through, to this much of a turn (radians): each
// lays its end square to its own heading, so a turn of CORNER would open 15 cm between them at a freeway's edge.
const STRAIGHT_ON = 0.0005;
// Decimals the ends of a piece are written to: a tenth of a millimetre, so a cut worked out again a hair off (the
// road's length summed afresh after a point was moved far back along it) is still the same number. Beside a point of
// the curve it takes more (`endPlaces`).
const END_PLACES = 4;
// Decimals for the ends of pieces joined into a curve that is cut again (`easedCurve`, junction_table.ts): those may be
// a few centimetres long, so nothing is rounded away there, and the pieces of the road itself are cut from it afterwards.
export const EXACT = 9;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scaled = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const r3 = (a) => [Math.round(a[0] * 1000) / 1000, Math.round(a[1] * 1000) / 1000, Math.round(a[2] * 1000) / 1000];
// A point rounded to `places` decimals.
export const rd = (a, places) => { const k = 10 ** places; return [Math.round(a[0] * k) / k, Math.round(a[1] * k) / k, Math.round(a[2] * k) / k]; };
// A curve handle rounded so its heading is kept: to the millimetre, but under a metre long to the micrometre,
// and never coarser than `places` decimals (a short part's own, `fine`).
const rh = (a, places = 3) => rd(a, Math.max(places, Math.hypot(a[0], a[1], a[2]) >= 1 ? 3 : 6));

// How many decimals a part of a span with chord `c` metres needs (a millimetre's three at least). Moving
// an end or a handle of a Bezier by `e` bends it by about 6e/c² (its second derivative over its chord
// squared), and rounding to a step moves each by up to half of it on every axis, so the step is kept
// under c²/(6 BEND_KEEP). A cut a few centimetres from one of the author's points leaves such a short
// part: rounded to the millimetre it bent at a metre's radius and its Sweep folded (Home Farm's Lane,
// 2026-12-12); kept to its own precision it is exactly the author's curve there.
export function fine(c) {
  let places = 3;
  while (places < 12 && 10 ** -places > c * c / (6 * BEND_KEEP)) places++;
  return places;
}

export function bezier(c, u) {
  const v = 1 - u;
  return add(add(scaled(c[0], v * v * v), scaled(c[1], 3 * v * v * u)), add(scaled(c[2], 3 * v * u * u), scaled(c[3], u * u * u)));
}

// Which way a span heads at `u`, as long as it is fast there.
const slope = (c, u) => {
  const v = 1 - u;
  return add(add(scaled(sub(c[1], c[0]), 3 * v * v), scaled(sub(c[2], c[1]), 6 * v * u)), scaled(sub(c[3], c[2]), 3 * u * u));
};

// The four weights `bezier` gives a span's points at each of those steps, the same for every span.
const WEIGHTS = Array.from({ length: STEPS }, (_, i) => {
  const u = (i + 1) / STEPS, v = 1 - u;
  return [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
});

// Written out, with no call per step but the root: a build may only do so much work (2,000,000 steps, every call
// counted), and a long road has thousands of these.
export function measure(curve) {
  const pts = curve.points;
  const n = pts.length;
  const joins = n < 2 ? 0 : curve.closed ? n : n - 1;
  const spans = [], lengths = [];
  let total = 0;
  for (let i = 0; i < joins; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const c = [a.position, add(a.position, a.handle_out || [0, 0, 0]), add(b.position, b.handle_in || [0, 0, 0]), b.position];
    spans.push(c);
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz], [dx, dy, dz]] = c;
    let x = ax, y = ay, z = az;
    for (let s = 0; s < STEPS; s++) {
      const w = WEIGHTS[s], w0 = w[0], w1 = w[1], w2 = w[2], w3 = w[3];
      const tx = ax * w0 + bx * w1 + (cx * w2 + dx * w3), ty = ay * w0 + by * w1 + (cy * w2 + dy * w3), tz = az * w0 + bz * w1 + (cz * w2 + dz * w3);
      const ex = tx - x, ey = ty - y, ez = tz - z;
      total += Math.sqrt(ex * ex + ey * ey + ez * ez);
      lengths[lengths.length] = total;
      x = tx; y = ty; z = tz;
    }
  }
  return { spans, lengths, total, closed: !!curve.closed };
}

// Which Bezier span `d` metres along lands in, and how far along it (0 to 1).
function locate(m, d) {
  const n = m.lengths.length;
  if (d <= 0) return [0, 0];
  if (d >= m.total) return [m.spans.length - 1, 1];
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (m.lengths[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  const step = Math.min(lo, n - 1);
  const start = step === 0 ? 0 : m.lengths[step - 1];
  const long = m.lengths[step] - start;
  const within = long > 0 ? (d - start) / long : 0;
  return [Math.floor(step / STEPS), (step % STEPS) / STEPS + within / STEPS];
}

// Up across a path heading `along` (a unit vector), as Playweft's frames take it (pw_components
// `upright`): +Y laid square to it, or +X where it runs straight up.
export function uprightOf(along) {
  const unit = (v) => { const l = Math.hypot(...v); return l > 0 ? v.map((x) => x / l) : null; };
  return unit([-along[0] * along[1], 1 - along[1] * along[1], -along[2] * along[1]])
    || unit([1 - along[0] * along[0], -along[1] * along[0], -along[2] * along[0]]) || [0, 1, 0];
}

// A measured curve as `pw.curve.path` answers one: its `length`, `at(d)` (the place `d` metres along, the way it heads,
// its right and its up, as near the world's as that allows) and `offset(d, right, up)`. Where the curve is measured
// already this costs nothing more, and measuring a long road a second time is a tenth of all the work its build may do.
// (No tilt: a road is built without any.)
export function pathOf(m) {
  const at = (d) => {
    const way = m.closed && m.total > 0 ? d - Math.floor(d / m.total) * m.total : d;
    let [i, u] = locate(m, way);
    const c = m.spans[i];
    if (way > 0 && way < m.total) {
      // The step's own length is a straight; the curve in it is met a hair further on.
      const step = Math.min(STEPS - 1, Math.floor(u * STEPS)), k = i * STEPS + step, start = k ? m.lengths[k - 1] : 0;
      const speed = len(slope(c, u)), off = way - start - len(sub(bezier(c, u), bezier(c, step / STEPS)));
      if (speed > 1e-9) u = Math.max(0, Math.min(1, u + off / speed));
    }
    let h = slope(c, u);
    if (!(len(h) > 1e-9)) h = sub(bezier(c, Math.min(1, u + 1 / STEPS)), bezier(c, Math.max(0, u - 1 / STEPS)));
    const long = len(h), along = long > 0 ? scaled(h, 1 / long) : [0, 0, 0], up = uprightOf(along);
    return { position: bezier(c, u), along, right: cross(along, up), up };
  };
  return {
    length: m.total, closed: m.closed, at,
    offset: (d, a, b) => { const f = at(d); return add(f.position, add(scaled(f.right, a), scaled(f.up, b))); },
  };
}

// A Bezier span cut at `u`: the part before and the part after (de Casteljau, so the joint keeps one
// tangent on both sides).
export function split(c, u) {
  const a = lerp(c[0], c[1], u), b = lerp(c[1], c[2], u), e = lerp(c[2], c[3], u);
  const ab = lerp(a, b, u), be = lerp(b, e, u);
  const p = lerp(ab, be, u);
  return [[c[0], a, ab, p], [p, be, e, c[3]]];
}

// The same curve with its Bezier spans cut (de Casteljau, so its shape is unchanged) until none is
// longer than about `every` metres: points for a loft's sections to stand on.
export function finer(points, every) {
  const out = [{ ...points[0] }];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1], b = points[k];
    let c = [a.position, add(a.position, a.handle_out), add(b.position, b.handle_in), b.position];
    const long = Math.hypot(...sub(c[1], c[0])) + Math.hypot(...sub(c[2], c[1])) + Math.hypot(...sub(c[3], c[2]));
    const n = Math.max(1, Math.ceil(long / every));
    for (let i = 0; i < n - 1; i++) {
      const [before, after] = split(c, 1 / (n - i));
      out[out.length - 1].handle_out = rh(sub(before[1], before[0]));
      out.push({ position: r3(before[3]), handle_in: rh(sub(before[2], before[3])), handle_out: [0, 0, 0] });
      c = after;
    }
    // A short part (`piece`) keeps the decimals it was written with.
    const places = fine(len(sub(c[3], c[0])));
    out[out.length - 1].handle_out = rh(sub(c[1], c[0]), places);
    out.push({ ...b, handle_in: rh(sub(c[2], c[3]), places) });
  }
  return out;
}

// Which way a span heads as it leaves its start: along its handle, or where that has no length, to the next of its
// points that stands apart (the way it really heads there). Null for a span with no length.
function heading(c) {
  for (let i = 1; i < 4; i++) {
    const v = sub(c[i], c[0]), l = len(v);
    if (l > 1e-9) return scaled(v, 1 / l);
  }
  return null;
}
const turned = (c) => [c[3], c[2], c[1], c[0]];

// The short span `c` at a piece's start and the span after it, `next`, without the author's point between them: one new
// span from the cut to REDRAWN past that point (half way, on a short `next`), then the rest of `next` as it was. It
// heads as the author's curve does at both its ends, so the piece meets its neighbour square and nothing further along
// moves. A `next` too short to share is taken in whole. Null where the author turned a corner: that point has to stay.
function joined(c, next) {
  const arrives = heading(turned(c)), leaves = heading(next), first = heading(c);
  if (!arrives || !leaves || len(add(arrives, leaves)) > CORNER) return null;
  const long = len(sub(next[3], next[0]));
  let taken = next, rest = null;
  if (long >= 2 * SHORTEST) {
    const want = Math.min(REDRAWN, long / 2);
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) {
      const u = (lo + hi) / 2;
      if (len(sub(bezier(next, u), next[0])) < want) lo = u; else hi = u;
    }
    [taken, rest] = split(next, hi);
  }
  // Handles a third of the way long, as an even curve's are.
  const third = (len(sub(c[3], c[0])) + len(sub(taken[3], taken[0]))) / 3;
  const one = [c[0], add(c[0], scaled(first, third)), add(taken[3], scaled(heading(turned(taken)), third)), taken[3]];
  return rest ? [one, rest] : [one];
}

// How many decimals a cut `u` along span `i` is written to: as many as the way from it to the nearest of the curve's
// points needs (`fine`), so a part that ends at that point isn't bent. It goes by the place alone, not by the piece, so
// the two pieces that meet there write one number.
function endPlaces(m, i, u) {
  const n = m.spans.length, at = bezier(m.spans[i], u), near = [];
  for (const k of [i - 1, i, i + 1]) {
    const c = m.spans[k] || (m.closed ? m.spans[(k + n) % n] : null);
    if (c) for (const end of [c[0], c[3]]) { const l = len(sub(end, at)); if (l > SNAP) near.push(l); }
  }
  return near.length ? Math.min(EXACT, fine(Math.min(...near))) : 0;
}

// The curve from `d0` to `d1` metres along, as a curve's points: the author's own Bezier spans, cut
// exactly (de Casteljau), so every part bends as the author's curve does there. A cut within SNAP of one
// of the author's points is made at the point; a point of the author's within SHORTEST of an end gives way
// (`joined`), unless it is a corner, so the piece neither starts nor ends on a sliver, wherever it is cut. Handles, and points
// inside the piece, keep the decimals a short part needs (`fine`), so rounding cannot bend it, and the ends
// are written alike by both pieces that meet there: to `least` decimals, or more beside a point (`endPlaces`).
export function piece(m, d0, d1, least = END_PLACES) {
  // Where `d` falls, as [span, along it], moved onto the author's point when it is within SNAP of one
  // (measured straight: beside a short handle the curve creeps, and a cut a few millimetres along it
  // can stand micrometres from the point).
  const snapped = (d) => {
    const [i, u] = locate(m, d), c = m.spans[i], at = bezier(c, u);
    return len(sub(at, c[0])) < SNAP ? [i, 0] : len(sub(c[3], at)) < SNAP ? [i, 1] : [i, u];
  };
  let [i0, u0] = snapped(d0);
  let [i1, u1] = snapped(d1);
  // A piece that lies within SNAP of one point would snap to nothing there: it is cut where asked.
  if (i1 + u1 <= i0 + u0) { [i0, u0] = locate(m, d0); [i1, u1] = locate(m, d1); }
  if (u0 >= 1 && i0 < i1) { i0++; u0 = 0; }
  if (u1 <= 0 && i1 > i0) { i1--; u1 = 1; }
  // A piece shorter than SHORTEST has no neighbour to agree with (`piecesOf` makes none), only its own length to keep.
  const whole = i0 === i1 ? len(sub(bezier(m.spans[i1], u1), bezier(m.spans[i0], u0))) : Infinity, own = whole < SHORTEST ? fine(whole) : 0;
  const ends = [Math.max(least, own, endPlaces(m, i0, u0)), Math.max(least, own, endPlaces(m, i1, u1))];
  let parts = [];
  if (i0 === i1) {
    const after = split(m.spans[i0], u0)[1];
    parts.push(split(after, u0 < 1 ? (u1 - u0) / (1 - u0) : 1)[0]);
  } else {
    parts.push(split(m.spans[i0], u0)[1]);
    for (let i = i0 + 1; i < i1; i++) parts.push(m.spans[i]);
    parts.push(split(m.spans[i1], u1)[0]);
  }
  // The start, then the end, which is the start of the piece turned round.
  for (let end = 0; end < 2; end++) {
    while (parts.length > 1 && len(sub(parts[0][3], parts[0][0])) < SHORTEST) {
      const made = joined(parts[0], parts[1]);
      if (!made) break;
      parts.splice(0, 2, ...made);
      if (made.length > 1) break;
    }
    parts = parts.map(turned).reverse();
  }
  const places = parts.map((c) => fine(len(sub(c[3], c[0]))));
  const points = [];
  for (let k = 0; k <= parts.length; k++) {
    const before = parts[k - 1], next = parts[k];
    const at = next ? next[0] : before[3];
    const hin = before ? sub(before[2], before[3]) : scaled(sub(next[1], next[0]), -1);
    const hout = next ? sub(next[1], next[0]) : scaled(hin, -1);
    const p = Math.max(before ? places[k - 1] : 3, next ? places[k] : 3);
    points.push({ position: rd(at, before && next ? p : ends[before ? 1 : 0]), handle_in: rh(hin, p), handle_out: rh(hout, p) });
  }
  return points;
}

// The curve from `d0` to `d1` metres along with a point at least every `step` metres of it, for something whose section
// changes along the road. The last step takes in a rest shorter than SHORTEST.
export function stepped(m, d0, d1, step) {
  const points = [];
  for (let a = d0; a < d1 - 0.01;) {
    const b = d1 - (a + step) < SHORTEST ? d1 : a + step;
    joinOn(points, piece(m, a, b));
    a = b;
  }
  return points;
}
// The curve's own point nearest `d` metres along, in metres along, if there is one within `reach` that the curve
// runs straight on through; else `d`. A road cut at its own points is cut at the same places whatever is moved further back along it, where a cut so
// many metres from its start would slide with every change of its length.
function atPoint(m, d, reach) {
  const [i] = locate(m, d);
  let best = d, off = reach;
  for (const k of [i, i + 1]) {
    if (k < 1 || k >= m.spans.length) continue;
    const at = m.lengths[k * STEPS - 1], arrives = heading(turned(m.spans[k - 1])), leaves = heading(m.spans[k]);
    if (Math.abs(at - d) < off && arrives && leaves && len(add(arrives, leaves)) <= STRAIGHT_ON) { best = at; off = Math.abs(at - d); }
  }
  return best;
}

// Where a road is cut between `a` and `b` metres along, both of those included: about `step` apart, each at the curve's own
// point nearest that (`atPoint`), or `step` on from the last where none is near; the last piece is up to half as long again.
export function spanCuts(m, a, b, step) {
  const cuts = [a];
  for (let d = a; b - d > step * 1.5;) { d = atPoint(m, d + step, step / 4); cuts.push(d); }
  return [...cuts, b];
}

// How deep something laid along a line goes at each of its points, from how deep each needs (`lows`, heights): the
// lowest of its own and its neighbours', so it is deep enough all the way between two points too, and what one point
// needs reaches no further than the next. Round a `ring` the first point and the last are one place.
export function lowsAlong(lows, ring = false) {
  const n = lows.length;
  const at = (i) => (i >= 0 && i < n ? lows[i] : ring && n > 1 ? lows[i < 0 ? n - 2 : 1] : Infinity);
  const out = lows.map((low, i) => Math.min(at(i - 1), low, at(i + 1)));
  if (ring && n) out[0] = out[n - 1] = Math.min(out[0], out[n - 1]);
  return out;
}

// Where to cut the stretch from `d0` to `d1` so it is cut at each of `wanted`: its two ends, and every one of those
// that leaves SHORTEST or more on both sides of it. One nearer another cut is left out, so no piece is a sliver.
export function cutsOf(d0, d1, wanted) {
  const cuts = [d0];
  for (const d of [...wanted].sort((a, b) => a - b)) if (d - cuts[cuts.length - 1] >= SHORTEST && d1 - d >= SHORTEST) cuts.push(d);
  cuts.push(d1);
  return cuts;
}

// A widening lane's three stations ([metres along, how wide]), the middle one moved so neither stretch is shorter than
// SHORTEST. The ends stay, so the lane still reaches whatever it meets. A stretch of no length goes, the lane having the
// middle one's width there; a lane too short for two stretches is one.
export function apart([a, mid, b]) {
  if (mid[0] - a[0] < 0.01) return [[a[0], mid[1]], b];
  if (b[0] - mid[0] < 0.01) return [a, [b[0], mid[1]]];
  if (b[0] - a[0] < 2 * SHORTEST) return [a, b];
  return [a, [Math.max(a[0] + SHORTEST, Math.min(b[0] - SHORTEST, mid[0])), mid[1]], b];
}

// A lane's stations as its edge line's paint reads them (materials/road_deck.material.wgsl, `taper_w1` and `taper_w2`):
// its two stretches, each [from, how wide there, to, how wide there] in metres from `start`. A lane of one stretch has
// a second of no length, at its end.
export function taperPaint(stations, start) {
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const [a, b, c = b] = stations.map(([d, w]) => [r3(d - start), r3(w)]);
  return { taper_w1: [...a, ...b], taper_w2: [...b, ...c] };
}

// Where a widening lane is still thin and where it is first full, along the road: `stations` (`apart`) from 0 wide to 1,
// or from 1 to 0. A lane with no room to widen is full all along, so it opened before it starts (two places apart, as the
// paint divides by the way between them).
export function opening(stations) {
  if (stations.every((s) => s[1] === 1)) return [stations[0][0] - 2, stations[0][0] - 1];
  const way = stations[0][1] < 1 ? stations : [...stations].reverse();
  return [way[0][0], way.find((s) => s[1] === 1)[0]];
}

// Run `more` on from the end of `points`, where its first point stands.
export function joinOn(points, more) {
  if (points.length) points[points.length - 1].handle_out = more[0].handle_out;
  points.push(...(points.length ? more.slice(1) : more));
}

// Where a road passes within `mouth` metres (flat) of `centre`: the stretches, in metres along, as
// [enter, leave]. A road that starts or ends inside gives a stretch from 0 or to its length.
export function within(path, centre, mouth) {
  const off = (d) => { const q = path.at(d).position; return Math.hypot(q[0] - centre[0], q[2] - centre[2]) - mouth; };
  // Where the road crosses the circle between `a` and `b`, off(a) and off(b) differing in sign: found to a ten-millionth of
  // a millimetre (by false position, halving the end that stays, so in a few steps), so that it is the same place
  // however the walk below came to it.
  const edge = (a, fa, b, fb) => {
    for (let i = 0, kept = 0; i < 60 && b - a > 1e-10; i++) {
      const guess = (a * fb - b * fa) / (fb - fa), m = guess > a && guess < b ? guess : (a + b) / 2, fm = off(m);
      if (Math.abs(fm) < 1e-10) return m;
      if ((fm < 0) === (fa < 0)) { a = m; fa = fm; if (kept < 0) fb /= 2; kept = -1; } else { b = m; fb = fm; if (kept > 0) fa /= 2; kept = 1; }
    }
    return (a + b) / 2;
  };
  // Walk the curve; far from the circle, jump ahead by most of the distance still to go (the curve can't
  // come closer faster than it runs), so a long road costs a few dozen samples, not one a metre. A
  // builder has a fixed budget of work, and a metre at a time along a 2 km road with two junctions
  // ran it out.
  const out = [];
  let o = off(0);
  let start = o < 0 ? 0 : null;
  let prevD = 0, prevIn = o < 0;
  for (;;) {
    const dd = Math.min(prevD + Math.max(1, Math.abs(o) * 0.8), path.length);
    const before = o;
    o = off(dd);
    const isIn = o < 0;
    if (isIn !== prevIn) {
      const e = edge(prevD, before, dd, o);
      if (isIn) start = e; else { out.push([start, e]); start = null; }
    }
    prevD = dd; prevIn = isIn;
    if (dd >= path.length) break;
  }
  if (start !== null) out.push([start, path.length]);
  return out;
}

// How far along their road the points of one piece of it stand, from d0 to d1: by the chords between them, scaled to
// the piece. Looking each up on the road's curve costs a builder's time budget once there are this many.
export function alongOf(points, d0, d1) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + len(sub(points[i].position, points[i - 1].position)));
  const total = at[at.length - 1] || 1;
  return at.map((a) => d0 + (d1 - d0) * a / total);
}

// A curve's points carried through a matrix (twelve numbers, as object.refs gives), into the builder's space.
export function throughMatrix(curve, m) {
  const at = (p) => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]];
  const dir = (v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
  return {
    closed: curve.closed,
    points: curve.points.map((q) => ({ position: at(q.position), handle_in: dir(q.handle_in || [0, 0, 0]), handle_out: dir(q.handle_out || [0, 0, 0]) })),
  };
}

// How far along a measured curve the point nearest `q` is, between d0 and d1.
export function nearestAlong(m, q, d0, d1) {
  const path = { at: (d) => { const [i, u] = locate(m, d); return bezier(m.spans[i], u); } };
  let best = d0, bestD = Infinity;
  for (let d = d0; d <= d1; d += 0.5) {
    const p = path.at(d), e = Math.hypot(p[0] - q[0], p[2] - q[2]);
    if (e < bestD) { bestD = e; best = d; }
  }
  return best;
}
