// Roads (Design, "Roads: how Braynard builds them on Playweft"). A road is one object: a Curve along
// its middle at the deck's own heights, and a `road` card naming its profile. Its builder cuts the
// curve into spans of about `span` metres that share their end points and tangents, each a whole
// number of the profile's dash period long, so the markings run on unbroken across every joint. Each
// span is one Sweep whose outline is the whole cross-section (deck, kerbs, verges and the slopes down
// to the ground) as bands, each band's material set through `faces`, so grip follows the surface.
// The deck's markings are drawn by its material (materials/road_deck.material.wgsl), not placed.
//
// Every span also carries a `road_segment` card: which road it belongs to, where along it it starts,
// how long it is and its neighbours. Its own Curve is the span's geometry. Built children ship in
// Play, so game code finds the road graph by looking for `road_segment` and `road_node` cards.
//
// Junctions (Design, "Junctions, ramps and roundabouts"): a road stops at a junction's mouth, and the
// junction builds everything inside. A road names its junctions (junction_1…) and leaves a gap where
// it passes within the junction's `mouth` of its centre. The junction names its roads (arm_1…), finds
// every place one crosses the mouth circle (an arm), sorts the arms round its centre, and builds one
// tarmac pad out to every mouth with a rounded corner between each two neighbours, a verge ring a
// step lower round it, and a `road_node` for the road graph. Any number of arms at any angles.

// ---- Profiles, as data -------------------------------------------------------------------------
// deck: half its width; kerb: a flush strip beyond the deck, 0 for none; verge: flat grass beyond
// that; depth and slope: the bank from the verge down into the ground (metres down, and across per
// metre down). repeat: the deck material's dash period (metres): spans are cut at whole numbers of
// them where they can be, and each deck span tells its material where it starts along the road. span: how long a span is aimed at. material: the deck's material.
const GRASS = "01M7401DG253AMVJXK6H82N33K";
const KERB = "01M7TXFYTVTZPQ53CG8VXAMNFN";
const PARAPET = "01M7TXFYWMQTG4T8QK8K89JRY2";
const PLAIN = "01M7TXHM4N940498SBC5G8HKVR";
// Signal heads, grey-box: the poles and heads wear the parapet's grey; each lamp wears its colour's
// "Signal lamp" material (materials/signal_lamp.material.wgsl), whose `on` game code sets per lamp.
const SIGNAL_GREY = "01M7TXFYWMQTG4T8QK8K89JRY2";
const SIGNAL_LAMP = { red: "01M82DQB7H9V8EKH8RG6N0S2QW", amber: "01M82DQCSRSATFASKQZGCKGGNF", green: "01M82DQE41AMV0SNFC17TY9Z82" };

// Natural shoulders (Joe, 2026-11-22: "use the profile to good effect to give it natural shoulders"):
// crossfall: the deck falls this much per metre from its crown to each edge; edge: a strip beyond the
// deck in the kerb material (gravel, or the freeway's hard strip); shoulder: grass that rolls over
// from the edge, dropping `drop` metres across its width; bank: metres across per metre down, then a
// rounded toe; depth: how far the bank goes into the ground.
const PROFILES = {
  "two-lane": { deck: 4.0, kerb: 0, verge: 1.0, depth: 3, slope: 1.0, repeat: 12, span: 240, material: "01M7TXFYJPTJAS48M04QG70FKG",
    natural: { crossfall: 0.015, edge: 0.3, shoulder: 1.5, drop: 0.15, bank: 3, depth: 2 } },
  "back lane": { deck: 3.5, kerb: 0, verge: 1.0, depth: 3, slope: 1.0, repeat: 12, span: 240, material: "01M7TXFYMXDGKDQYM3SWJXG6WZ",
    natural: { crossfall: 0.015, edge: 0.2, shoulder: 1.2, drop: 0.12, bank: 3, depth: 1.5 } },
  "slip road": { deck: 3.0, kerb: 0, verge: 1.0, depth: 3, slope: 1.0, repeat: 12, span: 240, material: "01M7TXFYQ0S2THNY9H6XM2ECWK",
    natural: { crossfall: 0.02, edge: 0.3, shoulder: 1.2, drop: 0.12, bank: 2.5, depth: 2 } },
  "freeway": { deck: 15.0, kerb: 0.5, verge: 1.5, depth: 3, slope: 1.0, repeat: 9, span: 252, material: "01M7TXFYRYTSYEGTM31KAXFADF",
    natural: { crossfall: 0.02, edge: 1.0, shoulder: 2.0, drop: 0.2, bank: 2, depth: 3 } },
};
// Over this many metres before a junction's mouth a natural road's crossfall eases to level, so it
// meets the junction's pad with no kink.
const EASE = 10;
// How far a natural road's embankment runs on in under a bridge at each end, sinking by its depth + 2 m
// (1 in 2), so the bank slopes away into the ground with no square end face.
const ABUTMENT = 8;
// The tail's own blend. At the road's (1.25 on the Lane) it rounded into the bridge's concrete side walls
// beside it, and the rounding took the concrete's colour in triangles: tan streaks along the abutment.
const TAIL_BLEND = 0;
// How far below the deck the tail's top starts under the bridge.
const ABUT_BELOW = 0.15;
// How deep a natural road's banks run near a bridge. The profiles' own depth (2 m) left the bank's toe
// standing in the air where a road rides up onto a bridge (the Lane's approach stands 6 m up), its square
// ends a sawtooth every interval. Builders can't read the ground yet (asked of Playweft), so the bank
// deepens where fills are: FILL_DEPTH at a bridge's end, easing back to the profile's depth over FILL_RUN
// metres. Where the ground is higher the extra bank is hidden in it.
const FILL_DEPTH = 6;
const FILL_RUN = 80;
// Whether those easing spans carry per-point sections (lofted). Off: they keep the crowned section, and
// the mouth meets the pad with the crown's small kink. A switch for testing the Rounded-build stall.
const EASE_LOFT = true;
// The lip from a natural road's tarmac edge down onto its grass shoulder: across, down (metres). It
// must be steep: a gentle crease is rounded away by the blend and the tarmac-to-grass line comes out
// ragged at the mesh's resolution; a 6 cm drop over 2 cm keeps it crisp.
const LIP = [0.02, 0.06];
// Cuttings: where the ground stands above a road, the road clears it. Each span carries a Subtract
// that names the ground's shape in `cuts`, so it acts on the ground just after it is laid and before
// the roads join; it removes everything above the road's top surface (CUT_BELOW under it, which the
// road fills again) out to its shoulders, then rises in cutting sides CUT_SLOPE across per metre up,
// to CUT_H above the road.
const CUT_H = 6;
const CUT_SLOPE = 1.5;
const CUT_BELOW = 0.08;
// How far a cutting's rim is rounded. 0 for now: on Playweft 2026.11.22-f5f67017 a rounded cut (0.4) stalls
// the build and Studio's memory climbs (seen on Home Farm and on the scratch 6-way). Try again for the
// sawtooth at a cut's rim once Playweft's memory fix and #666 are in.
const CUT_BLEND = 0;
// How far a junction's cutting reaches along each arm, past the mouth.
const CUT_REACH = 3;
// A roundabout's islands stand this far above the deck, kerbed, and go this deep.
const ISLAND_UP = 0.15;
const ISLAND_DEPTH = 0.6;
const PROFILE_NAMES = ["two-lane", "back lane", "slip road", "freeway"];
// A bridge's deck carries the same markings between parapets this wide and high, over a slab this deep.
const BRIDGE = { parapet: 0.5, height: 1.0, under: 1.4 };
// The deck stands this far above its curve.
const DECK_Y = 0.06;
// And the verges this far below the deck.
const VERGE_STEP = 0.06;
// How far a junction's corner fillets reach into the decks they sit between.
const OVERLAP = 0.5;
// How far a junction's shoulder dirt stands proud of its formation's grass, so it is the surface where it lies.
const DIRT_LIFT = 0.005;
// The engine's world shape field that puts a shape among another object's shapes (Playweft PR).
const JOINS = "joins";

function profileName(value) {
  const name = typeof value === "number" ? PROFILE_NAMES[value] : value;
  return PROFILES[name] ? name : "two-lane";
}
const profileOf = (value) => PROFILES[profileName(value)];
const SHOULDERS = ["natural", "stepped"];
const isNatural = (road) => !!road && (typeof road.shoulders === "number" ? SHOULDERS[road.shoulders] : road.shoulders || "natural") === "natural";
const JUNCTION_FIELDS = ["junction_1", "junction_2", "junction_3", "junction_4"];
// How far from a junction's centre the roads stop.
const mouthOf = (junction) => (junction && junction.mouth > 0 ? junction.mouth : 12);

// ---- The curve, measured as the engine measures it (32 straight steps per Bezier span) ----------
const STEPS = 32;
// A cut this close to one of the author's curve points is made at the point (`piece`): a millimetre, the
// precision a curve is written to anyway, so a cut leaves no sliver shorter than that beside a point.
const SNAP = 0.001;
// How gently rounding may bend a short part of a span (`piece`): its curve, written out, bends no tighter
// than this radius (m) where rounding alone made it bend. Far wider than any outline reaches, so a Sweep
// never folds on a bend that rounding made.
const BEND_KEEP = 1000;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const r3 = (a) => [Math.round(a[0] * 1000) / 1000, Math.round(a[1] * 1000) / 1000, Math.round(a[2] * 1000) / 1000];
// A point rounded to `places` decimals.
const rd = (a, places) => { const k = 10 ** places; return [Math.round(a[0] * k) / k, Math.round(a[1] * k) / k, Math.round(a[2] * k) / k]; };
// A curve handle rounded so its heading is kept: to the millimetre, but under a metre long to the micrometre,
// and never coarser than `places` decimals (a short part's own, `fine`).
const rh = (a, places = 3) => rd(a, Math.max(places, Math.hypot(a[0], a[1], a[2]) >= 1 ? 3 : 6));
// How many decimals a part of a span with chord `c` metres needs (a millimetre's three at least). Moving
// an end or a handle of a Bezier by `e` bends it by about 6e/c² (its second derivative over its chord
// squared), and rounding to a step moves each by up to half of it on every axis, so the step is kept
// under c²/(6 BEND_KEEP). A cut a few centimetres from one of the author's points leaves such a short
// part: rounded to the millimetre it bent at a metre's radius and its Sweep folded (Home Farm's Lane,
// 2026-12-12); kept to its own precision it is exactly the author's curve there.
function fine(c) {
  let places = 3;
  while (places < 12 && 10 ** -places > c * c / (6 * BEND_KEEP)) places++;
  return places;
}

// Every builder's children leave through `lean`. Playweft's build call writes what a builder returns out
// value by value inside the file's step budget: on the Lane (2026-12-12) writing its children cost twice
// what building them did, most of it curve points' sections repeating the same cross-section. A Sweep's
// point with no section takes the shape's shared outline, so each Sweep's outline becomes the section
// most of its points have (its own when that ties), and only the points that differ keep one. The shape
// is the same, and a road's fitted span writes one section instead of thirty.
function lean(children) {
  for (const c of children) {
    const ws = c.components && c.components.world_shape, cv = c.components && c.components.curve;
    if (!ws || ws.shape !== "Sweep" || !ws.outline || !cv || !cv.points) continue;
    const own = JSON.stringify(ws.outline);
    const keys = cv.points.map((q) => (q.section ? JSON.stringify(q.section) : own));
    const count = new Map();
    let best = own, most = 0;
    for (const k of keys) { const n = (count.get(k) || 0) + 1; count.set(k, n); if (n > most) { most = n; best = k; } }
    if (count.get(own) === most) best = own;
    const outline = best === own ? ws.outline : JSON.parse(best);
    const points = cv.points.map((q, i) => {
      const { section, ...rest } = q;
      return keys[i] === best ? rest : Object.assign(rest, { section: section || ws.outline });
    });
    c.components = Object.assign({}, c.components, { world_shape: Object.assign({}, ws, { outline }), curve: Object.assign({}, cv, { points }) });
  }
  return children;
}

function bezier(c, u) {
  const v = 1 - u;
  return add(add(scaled(c[0], v * v * v), scaled(c[1], 3 * v * v * u)), add(scaled(c[2], 3 * v * u * u), scaled(c[3], u * u * u)));
}

function measure(curve) {
  const pts = curve.points;
  const n = pts.length;
  const joins = n < 2 ? 0 : curve.closed ? n : n - 1;
  const spans = [], lengths = [];
  let total = 0;
  for (let i = 0; i < joins; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const c = [a.position, add(a.position, a.handle_out || [0, 0, 0]), add(b.position, b.handle_in || [0, 0, 0]), b.position];
    spans.push(c);
    let from = c[0];
    for (let s = 1; s <= STEPS; s++) {
      const to = bezier(c, s / STEPS);
      total += len(sub(to, from));
      lengths.push(total);
      from = to;
    }
  }
  return { spans, lengths, total };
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

// A Bezier span cut at `u`: the part before and the part after (de Casteljau, so the joint keeps one
// tangent on both sides).
function split(c, u) {
  const a = lerp(c[0], c[1], u), b = lerp(c[1], c[2], u), e = lerp(c[2], c[3], u);
  const ab = lerp(a, b, u), be = lerp(b, e, u);
  const p = lerp(ab, be, u);
  return [[c[0], a, ab, p], [p, be, e, c[3]]];
}

// The same curve with its Bezier spans cut (de Casteljau, so its shape is unchanged) until none is
// longer than about `every` metres: points for a loft's sections to stand on.
function finer(points, every) {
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

// The curve from `d0` to `d1` metres along, as a curve's points: the author's own Bezier spans, cut
// exactly (de Casteljau), so every part bends as the author's curve does there. A cut within SNAP of one
// of the author's points is made at the point, and the ends and handles of a short part keep the
// decimals it needs (`fine`), so rounding cannot bend it.
function piece(m, d0, d1) {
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
  const parts = [];
  if (i0 === i1) {
    const after = split(m.spans[i0], u0)[1];
    parts.push(split(after, u0 < 1 ? (u1 - u0) / (1 - u0) : 1)[0]);
  } else {
    parts.push(split(m.spans[i0], u0)[1]);
    for (let i = i0 + 1; i < i1; i++) parts.push(m.spans[i]);
    parts.push(split(m.spans[i1], u1)[0]);
  }
  const places = parts.map((c) => fine(len(sub(c[3], c[0]))));
  const points = [];
  for (let k = 0; k <= parts.length; k++) {
    const before = parts[k - 1], next = parts[k];
    const at = next ? next[0] : before[3];
    const hin = before ? sub(before[2], before[3]) : scaled(sub(next[1], next[0]), -1);
    const hout = next ? sub(next[1], next[0]) : scaled(hin, -1);
    const p = Math.max(before ? places[k - 1] : 3, next ? places[k] : 3);
    points.push({ position: rd(at, p), handle_in: rh(hin, p), handle_out: rh(hout, p) });
  }
  return points;
}

// Where the spans start and end, in metres along: about `aim` apart, every one a whole number of
// `repeat` from the start of its stretch. The bridge (rounded out to the repeat) is one span, and the
// gaps where the road passes through a junction are left empty, so a joint never lands in a junction.
// Answers the stretches as { d0, d1, kind }, kind "road", "bridge" or "gap".
function piecesOf(total, aim, repeat, bridge, gaps) {
  const step = Math.max(repeat, Math.round(aim / repeat) * repeat);
  const special = [];
  for (const g of gaps) special.push({ d0: Math.max(0, g[0]), d1: Math.min(total, g[1]), kind: "gap" });
  if (bridge) special.push({ d0: bridge[0], d1: bridge[1], kind: "bridge" });
  special.sort((a, b) => a.d0 - b.d0);
  // Gaps that touch or overlap become one; a bridge that meets a gap gives way to it.
  const merged = [];
  for (const s of special) {
    const prev = merged[merged.length - 1];
    if (prev && s.d0 <= prev.d1 + 0.01) {
      if (s.kind === "gap" || prev.kind === "gap") prev.kind = "gap";
      prev.d1 = Math.max(prev.d1, s.d1);
    } else merged.push({ d0: s.d0, d1: s.d1, kind: s.kind });
  }
  const pieces = [];
  const road = (a, b) => {
    if (b - a < 0.05) return;
    let d = a;
    while (b - d > step * 1.5) { pieces.push({ d0: d, d1: d + step, kind: "road" }); d += step; }
    pieces.push({ d0: d, d1: b, kind: "road" });
  };
  let at = 0;
  for (const s of merged) {
    road(at, s.d0);
    if (s.d1 - s.d0 >= 0.05) pieces.push(s);
    at = s.d1;
  }
  road(at, total);
  return pieces;
}

// Where a road passes within `mouth` metres (flat) of `centre`: the stretches, in metres along, as
// [enter, leave]. A road that starts or ends inside gives a stretch from 0 or to its length.
function within(path, centre, mouth) {
  const off = (d) => { const q = path.at(d).position; return Math.hypot(q[0] - centre[0], q[2] - centre[2]) - mouth; };
  const edge = (a, b) => {                       // off(a) and off(b) differ in sign
    let fa = off(a);
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2, fm = off(m);
      if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else b = m;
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
    o = off(dd);
    const isIn = o < 0;
    if (isIn !== prevIn) {
      const e = edge(prevD, dd);
      if (isIn) start = e; else { out.push([start, e]); start = null; }
    }
    prevD = dd; prevIn = isIn;
    if (dd >= path.length) break;
  }
  if (start !== null) out.push([start, path.length]);
  return out;
}

// The cross-section, round the outline as a Sweep takes it, and the material on each band. `fit`, given
// only where the banks were fitted to a Height Map (fitBanks), is { left, right, bottom }: each bank runs
// that many metres down (at least the profile's depth) to its own toe, a wall drops from each toe and the
// bottom lies flat half a metre below both toes (and below `bottom`), so a bank may reach the ground on its
// own side however deep the other is. Without it the section is the profile's own: banks p.depth deep
// and the bottom from toe to toe.
function section(p, bridge, fit) {
  const y = DECK_Y;
  if (bridge) {
    const w = p.deck + BRIDGE.parapet, h = BRIDGE.height, under = -BRIDGE.under;
    const outline = [[-w, under], [w, under], [w, h], [p.deck, h], [p.deck, y], [-p.deck, y], [-p.deck, h], [-w, h]];
    const faces = {};
    for (let k = 1; k <= outline.length; k++) if (k !== 5) faces["band " + k] = PARAPET;
    // A span's end faces have their own slots; left alone they take the deck's tarmac.
    faces["start"] = faces["end"] = PARAPET;
    return { outline, faces };
  }
  // The verge sits a step below the deck, so where another road crosses, its deck stays on top.
  const dl = fit && fit.left > p.depth ? fit.left : p.depth;
  const dr = fit && fit.right > p.depth ? fit.right : p.depth;
  const edge = p.deck + p.kerb, out = edge + p.verge, vy = y - VERGE_STEP;
  const footL = out + dl * p.slope, footR = out + dr * p.slope;
  let outline, roles;
  if (fit) {
    const floor = Math.min(fit.bottom, -dl, -dr) - 0.5;
    outline = [[-footL, floor], [footR, floor], [footR, -dr], [out, vy]];
    roles = ["grass", "grass", "grass"];                  // the bottom, the right toe's wall, the right bank
  } else {
    outline = [[-footL, -dl], [footR, -dr], [out, vy]];
    roles = ["grass", "grass"];                           // the bottom, the right bank
  }
  if (p.verge > 0) { outline.push([edge, vy]); roles.push("grass"); }
  outline.push([edge, y]); roles.push("kerb");            // the step up to the deck
  if (p.kerb > 0) { outline.push([p.deck, y]); roles.push("kerb"); }
  outline.push([-p.deck, y]); roles.push("deck");
  if (p.kerb > 0) { outline.push([-edge, y]); roles.push("kerb"); }
  outline.push([-edge, vy]); roles.push("kerb");
  if (p.verge > 0) { outline.push([-out, vy]); roles.push("grass"); }
  if (fit) {
    outline.push([-footL, -dl]); roles.push("grass");     // the left bank
    roles.push("grass");                                  // the left toe's wall, back to the start
  } else roles.push("grass");                             // the left bank, back to the start
  const faces = {};
  roles.forEach((role, i) => {
    if (role === "grass") faces["band " + (i + 1)] = GRASS;
    else if (role === "kerb") faces["band " + (i + 1)] = KERB;
  });
  // The end faces, where a span stops against a bridge or the ground, are grass, not the deck's tarmac.
  faces["start"] = faces["end"] = GRASS;
  return { outline, faces };
}

// A natural shoulder on the right, outward from (x0, y0): the edge strip, the rolled grass, the bank
// and its rounded toe. Answers points with the role of the segment leading to each.
function shoulderOut(n, x0, y0, cf, depth) {
  const pts = [];
  let x = x0 + n.edge, y = y0 - n.edge * cf;
  pts.push([x, y, "edge"]);
  // A small lip where the tarmac meets the grass: the verge sits just below the edge, and the crease
  // keeps the line between them crisp (a near-flat join is cut at the mesh's resolution, raggedly).
  x += LIP[0]; y -= LIP[1];
  pts.push([x, y, "grass"]);
  for (const t of [1 / 3, 2 / 3, 1]) pts.push([x + n.shoulder * t, y - n.drop * t * t, "grass"]);
  x += n.shoulder; y -= n.drop;
  const toe = Math.min(0.3, Math.max(0, (y + depth) / 2));
  const xb = x + (y - (-depth + toe)) * n.bank;
  pts.push([xb, -depth + toe, "grass"]);
  pts.push([xb + toe * n.bank * 2, -depth, "grass"]);
  return pts;
}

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
function pointFrames(points) {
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
const across = (f, a, b) => {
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
const REACH_BURY = 0.5, REACH_STEP = 0.5, REACH_COARSE = 4, REACH_MAX = 40, REACH_ACROSS = 2, REACH_EVERY = 12;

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
function fitBanks(ground, frames, banks, least, together, options) {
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

// How far out a road's bank toe stands at depth `t` (natural or stepped, `level` without its crossfall).
// The fit asks this thousands of times per road, so it is worked out from where the shoulder ends
// (kept per profile and level) as shoulderOut's last point would be, not by building the shoulder. The ends
// are kept per profile object (weakly, so a widened copy's go with it): ask with one object per shape.
const SHOULDER_ENDS = new WeakMap();
function roadToe(p, natural, level, t) {
  if (!natural) return p.deck + p.kerb + p.verge + Math.max(t, p.depth) * p.slope;
  const n = p.natural;
  let ends = SHOULDER_ENDS.get(p);
  if (!ends) {
    const half = p.deck + p.kerb;
    // The shoulder's end, before the bank: shoulderOut's third point from last.
    ends = [0, n.crossfall].map((cf) => { const sh = shoulderOut(n, half, DECK_Y - half * cf, cf, n.depth); return sh[sh.length - 3]; });
    SHOULDER_ENDS.set(p, ends);
  }
  const [x, y] = ends[level ? 0 : 1], depth = Math.max(t, n.depth);
  const toe = Math.min(0.3, Math.max(0, (y + depth) / 2));
  return x + (y + depth + toe) * n.bank;                              // shoulderOut's toe: xb + 2·toe·bank
}

// The drawn ground (Playweft's pw.ground) of the Height Map an object's `terrain` names, for fitting banks
// to: null with no terrain set, where the ground can't be read there, or on an editor whose builders
// can't read the ground at all (before Playweft #780). Without it everything builds as with no terrain.
const groundOf = (object) => (object.refs && object.refs.terrain && typeof pw.ground === "function" ? pw.ground(object.refs.terrain) : null);

// A road's own section fitted to the ground (`fit`, as section's).
function roadSection(p, natural, level, fit) {
  return natural ? naturalSection(p, level, undefined, fit) : section(p, false, fit);
}

// A road's two banks for fitBanks, `levels[i]` saying which frames are level (natural only).
const roadBanks = (p, natural, levels) => [(i, t) => -roadToe(p, natural, levels[i], t), (i, t) => roadToe(p, natural, levels[i], t)];

// How far before a junction's line the centre line turns to long warning dashes.
const WARN = 30;
// How far a splitter island's hatching runs on from its point.
const NOSE = 10;
const RULE_CODES = { "give way": 1, stop: 2, lights: 3 };

// A road's rule where it meets a junction, as the junction's rulesOf gives it, worked out from the
// junction alone: its control, and whether this road is one of its priority roads (the build's own
// object.id, Playweft 4be3a3c0 on). Without an id (an older engine) a road at a junction that names a
// priority road can't tell whether it is that road, and draws no line ("priority").
function ruleFor(j, roadId) {
  const jn = j.components.junction;
  const control = controlOf(jn);
  if (control === "lights") return "lights";
  if (control === "all-way stop") return "stop";
  // A roundabout's give-way line is drawn by its pad, round the ring; the road draws none.
  if (control === "roundabout") return "priority";
  const minor = control === "stop" ? "stop" : "give way";
  const pri = [jn.priority, jn.priority_2].filter(Boolean);
  if (!pri.length) return minor;
  if (roadId === undefined) return "priority";
  return pri.includes(roadId) ? "priority" : minor;
}

// The material values that draw the lines across the way in on a span from d0 to d1 (and the warning
// dashes before them), or null. In the span's own u (metres from d0). Traffic driving toward larger d meets
// its line at the span's end side (_b); toward smaller d, at its start side (_a).
function linesOn(mouths, d0, d1) {
  const v = {};
  const r3 = (x) => Math.round(x * 1000) / 1000;
  for (const mo of mouths) {
    // Hatching on from a roundabout splitter's point, away from the junction.
    if (mo.nose > 0 && mo.point > d0 - NOSE && mo.point < d1 + NOSE) {
      v[mo.toward > 0 ? "nose_b" : "nose_a"] = [r3(mo.point - d0), mo.toward > 0 ? -NOSE : NOSE, r3(mo.nose), 0];
    }
    const code = RULE_CODES[mo.rule] || 0;
    if (!code) continue;
    if (mo.toward > 0) {
      if (mo.at < d0 - 1 || mo.at - WARN > d1) continue;
      v.stop_b = Math.round((mo.at - d0) * 1000) / 1000;
      v.rule_b = code;
      v.warn_b = WARN;
    } else {
      if (mo.at > d1 + 1 || mo.at + WARN < d0) continue;
      if (mo.at >= d0) {
        v.stop_a = Math.round((mo.at - d0) * 1000) / 1000;
        v.rule_a = code;
        v.warn_a = WARN;
      } else {
        v.warn_a = Math.round((mo.at + WARN - d0) * 1000) / 1000;
      }
    }
  }
  return Object.keys(v).length ? v : null;
}

// What the objects naming this road ask of its deck's markings (Playweft #685, object.backRefs): a slip
// that leaves or joins it breaks its edge line into a wide dotted line along the slip, on the slip's side
// (US, MUTCD); a right-turn lane beside it puts ahead arrows in its through lane, level with the turn
// lane's own (a left-turn pocket draws its own). Answers { gaps: [[from, to, side]], aheads: [[u, u, dir]] }
// in metres along the road, side +1 its right (+across), dir +1 where traffic drives toward larger u.
function sideMarksOf(object, path, total) {
  const gaps = [], aheads = [];
  for (const b of object.backRefs || []) {
    const c = b.components || {};
    if (b.component === "slip" && b.field === "main" && c.slip) {
      const sl = c.slip;
      const t = Math.max(1, sl.taper != null ? sl.taper : 60), par = Math.max(0, sl.parallel != null ? sl.parallel : 40);
      const right = pick(sl.side != null ? sl.side : 0, SIDES) !== "left";
      const at = Math.max(0, Math.min(total, sl.at || 0));
      // As buildSlip lays it: on the right along the curve from `at`, on the left back from it.
      const from = right ? at : Math.max(0, at - t - par), to = right ? Math.min(total, at + t + par) : at;
      if (to - from >= 1) gaps.push([from, to, right ? 1 : -1]);
    }
    if (b.component === "approach" && b.field === "road" && c.approach) {
      const ap = c.approach;
      if (pick(ap.turn != null ? ap.turn : 0, TURNS) !== "right") continue;
      const j = Object.values(object.refs || {}).find((r) => r && r.id === ap.junction && r.components.junction);
      if (!j) continue;
      const g = within(path, [j.matrix[9], j.matrix[10], j.matrix[11]], mouthOf(j.components.junction))[0];
      if (!g) continue;
      const dirIn = pick(ap.dir != null ? ap.dir : 0, ["in", "out"]) === "in";
      // As buildApproach puts the turn lane's arrows: 12 and 24 m back from its line.
      const dir = dirIn ? 1 : -1, line = dirIn ? g[0] - STOP_OUT : g[1] + STOP_OUT;
      aheads.push([line - dir * 12, line - dir * 24, dir]);
    }
  }
  return { gaps, aheads };
}

// A span's material values with the side marks that fall on it, in its own u.
function marksOn(v, marks, d0, d1) {
  const out = v ? Object.assign({}, v) : {};
  const r3 = (x) => Math.round(x * 1000) / 1000;
  let n = 0;
  for (const [a, b, side] of marks.gaps) {
    if (b < d0 || a > d1 || n >= 2) continue;
    out[n++ ? "edge_gap_2" : "edge_gap"] = [r3(a - d0), r3(b - d0), side, 0];
  }
  n = 0;
  for (const [u1, u2, dir] of marks.aheads) {
    if (Math.max(u1, u2) + 7 < d0 || Math.min(u1, u2) - 7 > d1 || n >= 2) continue;
    out[n++ ? "ahead_2" : "ahead"] = [r3(u1 - d0), r3(u2 - d0), dir, 0];
  }
  return Object.keys(out).length ? out : null;
}

// How each profile's deck is marked, as its material says (assets "Road deck: …"), for carrying a
// priority road's lines across a pad: [lanes out, line width, edge width, centre (1 dashed, 2 solid)],
// [dash, period].
const MARKS = {
  "two-lane": [[3.5, 0.12, 0.15, 1], [4, 12]],
  "back lane": [[3, 0.1, 0.12, 1], [3, 12]],
  "slip road": [[2.5, 0.12, 0.15, 0], [4, 12]],
  "freeway": [[15, 0.15, 0.2, 0], [4, 9]],
};

// A pad's material values (materials/road_deck.material.wgsl, role 1 or 2): its mouths in its own space,
// and the priority road's way through, or a roundabout's ring.
function padMarks(arms, rules, pad, round, junction) {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const v = { role: round ? 2 : 1, arms: Math.min(6, arms.length) };
  arms.slice(0, 6).forEach((arm, i) => {
    const a = pad.local(arm.p), b = pad.local(add(arm.p, arm.u));
    v["mouth_" + (i + 1)] = [r3(a[0]), r3(a[2]), r3(Math.atan2(b[2] - a[2], b[0] - a[0])), r3(arm.half)];
  });
  if (round) {
    const island = junction.island > 0 ? junction.island : 8;
    v.ring = [island, island + (junction.ring > 0 ? junction.ring : 8), 0, 0];
    return v;
  }
  // The priority road runs through between its two arms (a road's two arms share its id).
  const byRoad = {};
  rules.forEach((r, i) => { if (r.rule === "priority" && i < 6) (byRoad[arms[i].id] = byRoad[arms[i].id] || []).push(i + 1); });
  let n = 0;
  for (const id of Object.keys(byRoad)) {
    const ends = byRoad[id];
    if (ends.length < 2 || n >= 2) continue;
    n++;
    v["through_" + n] = [ends[0], ends[1], 0, 0];
    const marks = MARKS[arms[ends[0] - 1].profile] || MARKS["two-lane"];
    if (n === 1) { v.through_w = marks[0]; v.through_d = marks[1]; }
  }
  return v;
}

// The whole natural cross-section: a crowned deck, edge strips, rolled shoulders and banks. `level`
// takes the crossfall away (where the road meets a junction). Same number of points either way. Its banks
// run `deep` metres down (at least the profile's depth), or, with `fit` (as section's: only where the banks
// were fitted to a Height Map), `fit.left` and `fit.right` to toes with walls under them and a flat bottom
// half a metre below both toes and below `fit.bottom`.
function naturalSection(p, level, deep, fit) {
  const n = p.natural, cf = level ? 0 : n.crossfall, y = DECK_Y;
  const half = p.deck + p.kerb;
  const shoulder = (d) => [[0, y, "deck"], [half, y - half * cf, "deck"]].concat(shoulderOut(n, half, y - half * cf, cf, d));
  let pts;
  if (fit) {
    const dl = fit.left > n.depth ? fit.left : n.depth, dr = fit.right > n.depth ? fit.right : n.depth;
    const right = shoulder(dr), left = shoulder(dl);
    const floor = Math.min(fit.bottom, -dl, -dr) - 0.5;
    // Round the outline as a Sweep takes it: the bottom, up the right toe's wall and side to the crown,
    // down the left side to its toe, and its wall back to the start.
    pts = [[-left[left.length - 1][0], floor, "grass"], [right[right.length - 1][0], floor, "grass"]];
    for (let i = right.length - 1; i >= 0; i--) pts.push([right[i][0], right[i][1], i > 0 ? right[i][2] : "deck"]);
    for (let i = 1; i < left.length; i++) pts.push([-left[i][0], left[i][1], i + 1 < left.length ? left[i + 1][2] : "grass"]);
  } else {
    const depth = deep > n.depth ? deep : n.depth;
    const right = shoulder(depth);
    // Round the outline as a Sweep takes it: the bottom, up the right side to the crown, down the left.
    pts = [[-right[right.length - 1][0], -depth, "grass"]];          // bottom-left; its segment is the bottom
    for (let i = right.length - 1; i >= 0; i--) {
      const [a, b] = right[i];
      // The segment from this point onward (towards the crown) has the role of the segment leading to it.
      pts.push([a, b, i > 0 ? right[i][2] : "deck"]);
    }
    for (let i = 1; i < right.length; i++) pts.push([-right[i][0], right[i][1], i + 1 < right.length ? right[i + 1][2] : "grass"]);
    pts.pop();                                                        // the last is the bottom-left again
  }
  // Each point's role names the segment from it to the next.
  const roles = pts.map((q, i) => {
    if (i === 0) return "grass";                                      // the bottom
    return q[2];
  });
  const outline = pts.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  const faces = {};
  // The edge strip is plain tarmac: the deck's material, beyond where its markings stop.
  roles.forEach((role, i) => {
    if (role === "grass") faces["band " + (i + 1)] = GRASS;
  });
  faces["start"] = faces["end"] = GRASS;
  return { outline, faces };
}

// The road's top surface on the right, from its middle out to the end of its shoulder or verge.
function topChain(p, natural) {
  if (natural) {
    const n = p.natural, half = p.deck + p.kerb, yh = DECK_Y - half * n.crossfall;
    return [[0, DECK_Y], [half, yh]].concat(shoulderOut(n, half, yh, n.crossfall, n.depth).slice(0, 5).map(([a, b]) => [a, b]));
  }
  const edge = p.deck + p.kerb, vy = DECK_Y - VERGE_STEP;
  return [[0, DECK_Y], [edge, DECK_Y], [edge, vy], [edge + p.verge, vy]];
}

// The cutting's outline: under the road's top surface by CUT_BELOW from one shoulder to the other, then
// up the cutting sides to CUT_H.
function cutSection(p, natural) {
  const right = topChain(p, natural);
  const left = right.slice(1).map(([a, b]) => [-a, b]).reverse();
  const chain = left.concat(right).map(([a, b]) => [a, b - CUT_BELOW]);
  const [xe, ye] = chain[chain.length - 1];
  const out = xe + (CUT_H - ye) * CUT_SLOPE;
  const outline = chain.concat([[out, CUT_H], [-out, CUT_H]]);
  return outline.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
}

// ---- Roads, take two: shape the ground, then lay the road (Pimble, approved 2026-12-12) -------------------
// A road kind listed here, natural and over a Height Map, builds no banks: each span is a narrow flat bed (a
// Sweep whose outline carries the crown, the tarmac's few-cm drop, the shoulder and a shallow ditch, with
// a skirt straight down into the ground) and each stretch has a clearance (a Subtract on the ground) just
// under the bed's top, as high as the ground stands over it. Both melt into the Height Map by their blend,
// and the blend makes the bank. shoulder: metres of dirt beyond the lip, falling `fall` per metre; ditch:
// its inner slope, flat bottom and outer slope (m across) and `ditchDepth` down; skirt: how far the bed's
// bottom goes below the lowest ground under it; blend / cutBlend: the fill's and the clearance's blends.
// Until a builder can lay a surface layer (Playweft card), the tarmac stays the deck material on the bed.
// ⚠️ road.ts is over the size limit: this section moves to its own module once component files can import
// (Playweft PR #824).
const FORMATION = {
  "two-lane": { shoulder: 0.8, fall: 0.04, ditch: [0.5, 0.2, 0.4], ditchDepth: 0.3, skirt: 1, blend: 6, cutBlend: 2 },
  // A back lane's ditch is smaller. Its shoulder falls as far as a two-lane's (0.8 × 0.04), so where the two
  // meet at a junction their level ends stand at the same rim height as the junction's one flat formation.
  "back lane": { shoulder: 0.8, fall: 0.04, ditch: [0.4, 0.2, 0.3], ditchDepth: 0.25, skirt: 1, blend: 6, cutBlend: 2 },
};
const formationOf = (road) => (isNatural(road) && FORMATION[profileName(road.profile)]) || null;
const FORM_FACES = { lip: KERB, shoulder: KERB, ditch: GRASS, grass: GRASS };
// The bed's top on the right, crown outward: [x, y, the role of the part from this point to the next].
// `level`: the section a bed ends with at a junction's mouth (or a bridge's end), no crossfall and the ditch filled
// to the rim (as a ditch goes into a pipe under the side road), so the bed meets the junction's flat formation
// flush instead of its ditch running into the formation's wall. The loft eases the ditch up over the bed's last
// EASE metres.
function bedTop(p, f, level) {
  const cf = level ? 0 : p.natural.crossfall, half = p.deck + p.kerb;
  let x = half + p.natural.edge, y = DECK_Y - x * cf;
  const pts = [[0, DECK_Y, "deck"], [half, DECK_Y - half * cf, "edge"], [x, y, "lip"]];
  x += LIP[0]; y -= LIP[1]; pts.push([x, y, "shoulder"]);
  x += f.shoulder; y -= f.shoulder * f.fall; pts.push([x, y, "ditch"]);
  const [a, b, c] = f.ditch, low = level ? y : y - f.ditchDepth;
  pts.push([x + a, low, "ditch"], [x + a + b, low, "ditch"], [x + a + b + c, y, "grass"]);
  return pts;
}
const bedReach = (p, f) => bedTop(p, f, false).pop()[0];
// The bed's whole outline, `bottom` metres below the curve: the bottom, up the right skirt, over the top, down the left.
function bedSection(p, f, level, bottom) {
  const r = bedTop(p, f, level), X = r[r.length - 1][0];
  const pts = [[-X, bottom, "grass"], [X, bottom, "grass"]];
  for (let i = r.length - 1; i >= 0; i--) pts.push([r[i][0], r[i][1], i > 0 ? r[i - 1][2] : "deck"]);
  for (let i = 1; i < r.length; i++) pts.push([-r[i][0], r[i][1], i < r.length - 1 ? r[i][2] : "grass"]);
  const faces = { start: GRASS, end: GRASS };
  pts.forEach((q, i) => { if (FORM_FACES[q[2]]) faces["band " + (i + 1)] = FORM_FACES[q[2]]; });
  return { outline: pts.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]), faces };
}
// The ground across each frame, as heights above the curve there: at `offsets` metres right (negative: left).
function groundAcross(ground, frames, offsets) {
  const at = ground.at(frames.flatMap((fr) => offsets.map((o) => { const q = across(fr, o, 0); return [q[0], q[2]]; })));
  return frames.map((fr, i) => offsets.map((o, k) => { const g = at[i * offsets.length + k]; return g ? g.height - fr.position[1] : null; }));
}
// How deep a span's bed goes: its skirt below the lowest ground under its edges, in half metres.
function bedBottom(ground, points, p, f) {
  const X = bedReach(p, f), rows = groundAcross(ground, pointFrames(points), [-X, -X / 2, 0, X / 2, X]);
  const low = Math.min(-f.ditchDepth - 0.3, ...rows.flat().filter((h) => h !== null));
  return Math.floor((low - f.skirt) * 2) / 2;
}
// The clearance over a stretch: each point's own section, under the bed's top by CUT_BELOW, then one side from the
// bed's rim up to just over the ground there (half metres; at least 0.5 m), reaching out 1:CUT_SLOPE of the height
// past CLEAR_UP. A shallow one so stays no wider than the bed and fits the Lane's 6.6 m bend (the bed reaches 6.2 m).
const CLEAR_UP = 1;
function clearSections(ground, points, p, f) {
  const r = bedTop(p, f, false), X = r[r.length - 1][0];
  const chain = r.slice(1).map(([a, b]) => [-a, b]).reverse().concat(r.map(([a, b]) => [a, b])).map(([a, b]) => [a, b - CUT_BELOW]);
  const rows = groundAcross(ground, pointFrames(points), [-X - 4, -X - 1, -X, X, X + 1, X + 4]);
  return rows.map((row) => {
    const h = Math.max(0.5, Math.ceil((Math.max(0, ...row.filter((v) => v !== null)) + 0.3) * 2) / 2);
    const out = X + Math.max(0, h - CLEAR_UP) * CUT_SLOPE;
    return chain.concat([[out, h], [-out, h]]).map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  });
}

pw.defineComponent("road", {
  profile: pw.oneOf("two-lane", "back lane", "slip road", "freeway", { doc: "The road's cross-section and markings." }),
  span: pw.float(0, { unit: "m", range: [0, 2000], doc: "How long each span is aimed at; 0 takes the profile's. A span is always a whole number of dash periods." }),
  blend: pw.float(1.5, { unit: "m", range: [0, 10], doc: "How far the road melts into the ground it joins. 1.5 rounds the verges into a soft bank; the joints between spans are clean since Playweft 42af726f. A road forking off another blends cleanly since Playweft 37df8065, and crossings blend cleanly with Rounded blends (Playweft d766ef66)." }),
  ground: pw.object({ doc: "The object whose world shapes the road is built among (the Height Map's group), so it blends into that ground." }),
  bridge_from: pw.float(0, { unit: "m", group: "Bridge", doc: "Where a bridge starts, in metres along the curve; 0 for no bridge." }),
  bridge_to: pw.float(0, { unit: "m", group: "Bridge", doc: "Where the bridge ends, in metres along the curve." }),
  interval: pw.float(2, { unit: "m", range: [0, 20], doc: "How far apart the Sweeps take their curve." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map). Where the ground stands above the road, the road clears it: a cutting with sides 1:1.5. None: no cutting." }),
  shoulders: pw.oneOf("natural", "stepped", { doc: "natural (Joe, 2026-11-22): a crowned deck, a tarmac edge strip, a small lip, a grass shoulder that rolls over and a gentle bank with a rounded toe, as the profile says. stepped: the first slice's 6 cm step down to a flat verge and a 1:1 bank." }),
  junction_1: pw.object({ group: "Junctions", doc: "A junction the road meets: it stops at the junction's mouth, and the junction builds the rest." }),
  junction_2: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
  junction_3: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
  junction_4: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
}, {
  build(road, object) {
    const curve = object.components.curve;
    if (!curve || !curve.points || curve.points.length < 2) return [];
    const p = profileOf(road.profile);
    const m = measure(curve);
    const rep = p.repeat;
    let bridge = null;
    if (road.bridge_to > road.bridge_from && road.bridge_to > 0) {
      bridge = [Math.max(0, Math.floor(road.bridge_from / rep) * rep), Math.min(m.total, Math.ceil(road.bridge_to / rep) * rep)];
    }
    // Where the road meets its junctions: it leaves a gap within each one's mouth.
    const path = pw.curve.path(curve);
    const gaps = [];
    // Each mouth where traffic comes in, for the lines across the way in: where along the road the line
    // is, which way the traffic drives there (+1 toward larger d), and the junction's rule for this road.
    const mouths = [];
    for (const field of JUNCTION_FIELDS) {
      const j = object.refs && object.refs[field];
      if (!j || !j.components.junction) continue;
      const centre = [j.matrix[9], j.matrix[10], j.matrix[11]];
      const rule = ruleFor(j, object.id);
      // A roundabout's splitter island reaches 4 m out onto the road, ending in a point (buildJunction).
      const round = pick(j.components.junction.kind, ["crossroads", "roundabout"]) === "roundabout";
      const nose = round ? Math.min(1.6, (p.deck + p.kerb) * 0.45) : 0;
      for (const g of within(path, centre, mouthOf(j.components.junction))) {
        gaps.push(g);
        if (g[0] > 0.01) mouths.push({ at: g[0] - STOP_OUT, toward: 1, rule, nose, point: g[0] - 4 });
        if (g[1] < m.total - 0.01) mouths.push({ at: g[1] + STOP_OUT, toward: -1, rule, nose, point: g[1] + 4 });
      }
    }
    const sideMarks = sideMarksOf(object, path, m.total);
    const terrain = object.refs && object.refs.terrain ? object.refs.terrain.id : null;
    const reach = groundOf(object);
    // Roads, take two: a formation kind over a Height Map builds a bed and a clearance instead of fitted banks.
    const form = reach ? formationOf(road) : null;
    let pieces = piecesOf(m.total, road.span > 0 ? road.span : p.span, rep, bridge, gaps).filter((q) => q.kind !== "gap");
    const natural = isNatural(road);
    // A natural road eases its crossfall to level over EASE metres before each junction mouth, so its
    // deck meets the junction's flat pad with no kink: those last metres are spans of their own whose
    // far end carries the level section.
    // A bridge's deck is level too, so a natural road eases to level where it meets one.
    const levelEnds = gaps.slice();
    if (bridge) levelEnds.push(bridge);
    if (natural && levelEnds.length) {
      const eased = [];
      for (const q of pieces) {
        if (q.kind !== "road") { eased.push(q); continue; }
        let { d0, d1 } = q;
        const atStart = levelEnds.some((g) => Math.abs(g[1] - d0) < 0.01 && g[1] < m.total - 0.01);
        const atEnd = levelEnds.some((g) => Math.abs(g[0] - d1) < 0.01 && g[0] > 0.01);
        let first = null, lastPiece = null;
        if (atStart && d1 - d0 > EASE + 2) { first = { d0, d1: d0 + EASE, kind: "road", levelStart: true }; d0 += EASE; }
        if (atEnd && d1 - d0 > EASE + 2) { lastPiece = { d0: d1 - EASE, d1, kind: "road", levelEnd: true }; d1 -= EASE; }
        const mid = { d0, d1, kind: "road" };
        if (atStart && !first) mid.levelStart = true;
        if (atEnd && !lastPiece) mid.levelEnd = true;
        if (first) eased.push(first);
        eased.push(mid);
        if (lastPiece) eased.push(lastPiece);
      }
      pieces = eased;
    }
    const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
    const bridgeEnds = [];
    for (const pc of pieces) if (pc.kind === "bridge") bridgeEnds.push(pc.d0, pc.d1);
    // How deep the bank runs at a distance along the road: deep at a bridge's ends, easing back.
    const deepAt = (d) => {
      let near = Infinity;
      for (const b of bridgeEnds) near = Math.min(near, Math.abs(d - b));
      return near >= FILL_RUN ? 0 : p.natural.depth + (FILL_DEPTH - p.natural.depth) * (1 - near / FILL_RUN);
    };
    // Over a Height Map, each end of a bridge has its abutment tail's banks fitted to the ground under the
    // tail (level, as the road is there; FILL_DEPTH deep off the map): one section, so one depth whose toes
    // are buried at the tail's start, middle and end alike. The span meeting it takes at least those depths
    // at the joint, its joint section fitted with the tail's middle and end (fitStretch); the tail then takes
    // the span's, so the two meet in one section whose toes are buried all along the tail.
    const tails = [];
    if (reach && natural && !form) {
      for (const pc of pieces) {
        if (pc.kind !== "bridge") continue;
        const run = Math.min(ABUTMENT, pc.d1 - pc.d0);
        for (const [at, dir] of [[pc.d0, 1], [pc.d1, -1]]) {
          const on = [0.5, 1].map((f) => path.at(at + dir * f * run));
          const { deep, low } = fitBanks(reach, [path.at(at)], roadBanks(p, true, [true]), p.natural.depth, false, { offMap: () => FILL_DEPTH, with: () => on });
          tails.push({ at, on, deep: deep[0], low, section: null });
        }
      }
    }
    const tailAt = (d) => tails.find((t) => Math.abs(t.at - d) < 0.01);
    const count = pieces.length;
    // Each span's curve points (over a Height Map, at most REACH_EVERY metres apart); the joint between two
    // spans is one point, exactly.
    const spanPoints = [];
    let last = null, lastEnd = -1;
    for (const { d0, d1, kind } of pieces) {
      const points = reach && kind !== "bridge" ? finer(piece(m, d0, d1), REACH_EVERY) : piece(m, d0, d1);
      if (last && Math.abs(d0 - lastEnd) < 0.01) points[0].position = last;
      last = points[points.length - 1].position;
      lastEnd = d1;
      spanPoints.push(points);
    }
    // Over a Height Map every point of an unbroken stretch of road (spans joined end to end, between
    // junctions and bridges) carries its own section, its banks reaching the ground: a point without one
    // would take the Sweep's shared outline (the first point's) rather than ease between its neighbours.
    // Each section is placed in its own point's frame, as the Sweep draws it there. The stretch is fitted
    // at once, so the two spans meeting at a joint carry the same banks there, over a bottom no higher than
    // either span's. Off the map a bank is as deep as it is with no Height Map (deepAt near a bridge).
    const fitStretch = (k0, k1) => {
      const all = [], levels = [], along = [], of = [];       // of[j][i]: the frame of span k0 + j's point i
      for (let k = k0; k <= k1; k++) {
        const pts = spanPoints[k], { d0, d1, levelStart, levelEnd } = pieces[k], idx = [];
        let d = d0;
        pts.forEach((q, i) => {
          if (i > 0) d += Math.hypot(q.position[0] - pts[i - 1].position[0], q.position[2] - pts[i - 1].position[2]);
          const lvl = natural && EASE_LOFT && ((i === 0 && levelStart) || (i === pts.length - 1 && levelEnd));
          if (i === 0 && k > k0) {
            // The joint: the span before's last point, heading on as this span's first does.
            const f = all.length - 1;
            all[f] = { position: all[f].position, handle_in: all[f].handle_in, handle_out: q.handle_out };
            levels[f] = levels[f] || lvl;
            idx.push(f);
            return;
          }
          idx.push(all.length);
          all.push(q);
          levels.push(lvl);
          along.push(Math.min(d, d1));
        });
        of.push(idx);
      }
      const t0 = tailAt(pieces[k0].d0), t1 = tailAt(pieces[k1].d1), end = all.length - 1;
      const { deep, lows } = fitBanks(reach, pointFrames(all), roadBanks(p, natural, levels), natural ? p.natural.depth : p.depth, false, {
        offMap: (i) => (natural ? Math.max(p.natural.depth, deepAt(along[i])) : p.depth),
        atLeast: (i, b) => (i === 0 && t0 ? t0.deep[b] : i === end && t1 ? t1.deep[b] : undefined),
        with: (i) => (i === 0 && t0 ? t0.on : i === end && t1 ? t1.on : null),
      });
      // One bottom per span, the lowest under any of its sections; at a joint, the lower of the two spans'.
      const spanLow = of.map((idx) => Math.min(...idx.map((f) => lows[f])));
      const bottomAt = (j, i) => Math.min(spanLow[j], i === 0 && j > 0 ? spanLow[j - 1] : Infinity, i === of[j].length - 1 && j + 1 < of.length ? spanLow[j + 1] : Infinity);
      of.forEach((idx, j) => {
        const pts = spanPoints[k0 + j], { levelStart, levelEnd } = pieces[k0 + j];
        idx.forEach((f, i) => {
          const lvl = natural && EASE_LOFT && ((i === 0 && levelStart) || (i === pts.length - 1 && levelEnd));
          pts[i].section = roadSection(p, natural, lvl, { left: deep[f][0], right: deep[f][1], bottom: bottomAt(j, i) }).outline;
        });
      });
      // An abutment tail at either end takes that end's banks: at least its own (atLeast), and fitted with its toes
      // further along the tail (with), so they are buried there too.
      if (t0) t0.section = naturalSection(p, true, undefined, { left: deep[0][0], right: deep[0][1], bottom: Math.min(t0.low, bottomAt(0, 0)) });
      if (t1) t1.section = naturalSection(p, true, undefined, { left: deep[end][0], right: deep[end][1], bottom: Math.min(t1.low, bottomAt(of.length - 1, of[of.length - 1].length - 1)) });
    };
    if (reach && !form) {
      for (let k = 0; k < count; ) {
        if (pieces[k].kind === "bridge") { k++; continue; }
        let e = k;
        while (e + 1 < count && pieces[e + 1].kind !== "bridge" && Math.abs(pieces[e + 1].d0 - pieces[e].d1) < 0.01) e++;
        fitStretch(k, e);
        k = e + 1;
      }
      // A tail with no road meeting it (a bridge at the curve's end) keeps its own fit.
      for (const t of tails) if (!t.section) t.section = naturalSection(p, true, undefined, { left: t.deep[0], right: t.deep[1], bottom: t.low });
    }
    const name = (k) => "span " + (k + 1);
    const out = [];
    let cutRun = [], cuts = 0;
    const flushCut = () => {
      if (cutRun.length >= 2) {
        cuts++;
        if (form) clearSections(reach, cutRun, p, form).forEach((sec, i) => { cutRun[i].section = sec; });
        out.push({
          name: "clear " + cuts,
          components: {
            world_shape: { shape: "Sweep", operation: "Subtract", outline: form ? cutRun[0].section : cutSection(p, natural), follow: "Upright", rings: "Square", interval: road.interval, cuts: terrain, blend: form ? form.cutBlend : CUT_BLEND },
            curve: { closed: false, points: cutRun },
          },
        });
      }
      cutRun = [];
    };
    for (let k = 0; k < count; k++) {
      const { d0, d1, kind, levelStart, levelEnd } = pieces[k];
      const isBridge = kind === "bridge";
      const points = spanPoints[k];
      const joinsBefore = k > 0 && Math.abs(pieces[k - 1].d1 - d0) < 0.01;
      const joinsAfter = k + 1 < count && Math.abs(pieces[k + 1].d0 - d1) < 0.01;
      // Over a Height Map every point of a road span carries its own section already (fitStretch), of the
      // fitted shape, whose bands (and so faces) are numbered as its own.
      const bed = form && !isBridge, fitted = reach && !isBridge && !bed;
      const bottom = bed ? bedBottom(reach, points, p, form) : 0;
      const { outline, faces } = bed ? bedSection(p, form, false, bottom) : fitted ? roadSection(p, natural, false, { left: 0, right: 0, bottom: Infinity })
        : natural && !isBridge ? naturalSection(p, false) : section(p, isBridge);
      const deepSpan = natural && !isBridge && bridgeEnds.some((b) => b > d0 - FILL_RUN && b < d1 + FILL_RUN);
      if (bed) {
        // The bed eases level before a junction or a bridge as the deck did: the end's own section.
        if (EASE_LOFT && levelStart) points[0].section = bedSection(p, form, true, bottom).outline;
        if (EASE_LOFT && levelEnd) points[points.length - 1].section = bedSection(p, form, true, bottom).outline;
      } else if (!fitted && deepSpan) {
        // Every point carries its own section (a loft), by its distance along: the chord length from d0.
        let along = d0;
        points.forEach((q, i) => {
          if (i > 0) along += Math.hypot(q.position[0] - points[i - 1].position[0], q.position[2] - points[i - 1].position[2]);
          const lvl = EASE_LOFT && ((i === 0 && levelStart) || (i === points.length - 1 && levelEnd));
          q.section = naturalSection(p, lvl, deepAt(Math.min(along, d1))).outline;
        });
      } else if (!fitted && EASE_LOFT && natural && !isBridge && (levelStart || levelEnd)) {
        const flatSec = naturalSection(p, true).outline;
        points[0].section = levelStart ? flatSec : outline;
        points[points.length - 1].section = levelEnd ? flatSec : outline;
      }
      // Where the span stops at a junction's mouth its end is inside the pad: tarmac, so where the
      // blend rounds the deck into the pad no grass shows across the road.
      const atMouth = (d) => gaps.some((g) => Math.abs(g[0] - d) < 0.01 || Math.abs(g[1] - d) < 0.01);
      if (!isBridge && atMouth(d0)) delete faces["start"];
      if (!isBridge && atMouth(d1)) delete faces["end"];
      // The shared outline is the profile's own, as with no Height Map; a fitted span's (whose every point
      // carries a section of the fitted shape) is its first point's.
      const shape = { shape: "Sweep", outline: fitted ? points[0].section : outline, follow: "Upright", rings: "Square", interval: road.interval, faces, blend: isBridge ? 0 : bed ? form.blend : road.blend };
      let lines = isBridge ? null : marksOn(linesOn(mouths, d0, d1), sideMarks, d0, d1);
      // The deck counts its dashes and hatching from the road's start (road_deck's `phase`), so they run on
      // unbroken across a span that isn't a whole number of periods (the EASE metres before a junction), past a
      // junction and over a bridge.
      if (d0 > 0.0005) lines = Object.assign(lines || {}, { phase: Math.round(d0 * 1000) / 1000 });
      // A bridge's span joins the ground's group too (hard, at blend 0): built in a group of its own its deck
      // met the blended road's at a sub-centimetre seam that read as a ragged crest at kart height (Playweft).
      if (ground) shape[JOINS] = ground;
      const a = points[0].position, b = points[points.length - 1].position;
      out.push({
        name: name(k),
        components: {
          world_shape: shape,
          curve: { closed: false, points },
          material: { asset: p.material },
          ...(lines ? { material_values: lines } : {}),
          road_segment: {
            road: object.name, index: k + 1, kind: isBridge ? "bridge" : "road", profile: profileName(road.profile),
            start: Math.round(d0 * 1000) / 1000, length: Math.round((d1 - d0) * 1000) / 1000,
            previous: joinsBefore ? name(k - 1) : "", next: joinsAfter ? name(k + 1) : "",
            start_x: a[0], start_y: a[1], start_z: a[2], end_x: b[0], end_y: b[1], end_z: b[2],
          },
        },
      });
      if (isBridge && natural && !form) {
        // The embankment's ends at a bridge: the road's own section carried ABUTMENT metres in under the
        // bridge, sinking as it goes, so the bank slopes away forwards with no square end face.
        // Under the bridge's own width the tail starts a little below the deck: a top level with it tied
        // with the deck for the surface and showed through as grass; much lower, and the road's rounded end
        // left a groove at the joint. Beyond the parapets it carries the shoulder on.
        // Over a Height Map each tail has its own section (above); otherwise both are FILL_DEPTH deep.
        const secOf = (end) => (reach ? tailAt(end === "start" ? d0 : d1).section : naturalSection(p, true, FILL_DEPTH));
        const sink = p.natural.depth + 2;
        const w = p.deck + BRIDGE.parapet, below = DECK_Y - ABUT_BELOW;
        for (const [end, from, to] of [["start", d0, Math.min(d1, d0 + ABUTMENT)], ["end", Math.max(d0, d1 - ABUTMENT), d1]]) {
          const sec = secOf(end);
          const top = sec.outline.map(([a, b]) => [a, Math.abs(a) <= w ? Math.min(b, below) : b]);
          const sunk = top.map(([a, b]) => [a, Math.round((b - sink) * 1000) / 1000]);
          const pts = piece(m, from, to);
          pts[0].section = end === "start" ? top : sunk;
          pts[pts.length - 1].section = end === "start" ? sunk : top;
          const faces = Object.assign({}, sec.faces);
          delete faces[end === "start" ? "start" : "end"];          // the face against the road is inside it
          const tail = { shape: "Sweep", outline: top, follow: "Upright", rings: "Square", interval: 1, faces, blend: TAIL_BLEND };
          if (ground) tail[JOINS] = ground;
          out.push({ name: "abutment " + end, components: { world_shape: tail, curve: { closed: false, points: pts }, material: { asset: GRASS } } });
        }
      }
      // The cutting runs as one Sweep along each unbroken stretch of road (no joints between cuts,
      // whose meeting end faces built badly), broken only at junction gaps and bridges.
      if (terrain) {
        const strip = (q) => ({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out });
        if (!isBridge) {
          if (!cutRun.length) cutRun.push(...points.map(strip));
          else { cutRun[cutRun.length - 1].handle_out = points[0].handle_out; cutRun.push(...points.slice(1).map(strip)); }
        }
        if (isBridge || !joinsAfter) flushCut();
      }
    }
    return lean(out);
  },
});

// ---- The ground between two close roads ------------------------------------------------------------
// Where two roads run side by side closer than their banks' width, the ground between them was left as it
// was: a ditch along one road's shoulder against a ridge of ground, or a V where two banks met (Home Farm's
// On-ramp beside the Ring). `road_fill` goes on the ground object the roads name as their `ground`, and
// reads every one of them from its back-references. Along each stretch where two roads are nearly parallel
// and the gap between their shoulders' outer edges is under `reach`, it lays the ground between level: a
// straight line from one shoulder's edge to the other's, cut down to where the ground stands above it and
// filled up to where it lies below. Roads further apart, roads that cross, bridges, and gaps steeper than
// `steep` across (one road well above the other) are left alone, so nothing is laid for them. The object
// must be unscaled (a group, or a Height Map at scale 1): on a scaled one it lays nothing.
const FILL_STEP = 4, FILL_PARALLEL = Math.cos(25 * Math.PI / 180), FILL_BRIDGE = 15;
pw.defineComponent("road_fill", {
  reach: pw.float(12, { unit: "m", range: [1, 60], doc: "The widest gap between two roads' shoulders that is laid level." }),
  steep: pw.float(0.5, { range: [0.05, 2], doc: "The steepest the level ground may be across the gap (rise over run). Steeper pairs, one road well above the other, are left alone." }),
  blend: pw.float(1.5, { unit: "m", range: [0, 10], doc: "How far the laid ground melts into the ground and the roads' banks." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map): the laid ground's bottom stays under it." }),
}, {
  build(fill, object) {
    return lean(buildFill(fill, object));
  },
});

function buildFill(fill, object) {
  const reach = fill.reach > 0 ? fill.reach : 12, steep = fill.steep > 0 ? fill.steep : 0.5;
  const blend = fill.blend >= 0 ? fill.blend : 1.5;
  // Every road naming this object as its ground, sampled every FILL_STEP metres.
  const roads = [];
  for (const b of object.backRefs || []) {
    if (b.component !== "road" || b.field !== "ground") continue;
    const c = b.components || {};
    if (!c.curve || !c.road || !c.curve.points || c.curve.points.length < 2) continue;
    // Roads come through in this object's space: on a scaled object (a stretched ground box) every distance
    // would be wrong, and what's laid would stretch with it. Lay nothing there.
    const M = b.matrix, col = (k) => Math.hypot(M[3 * k], M[3 * k + 1], M[3 * k + 2]);
    if ([0, 1, 2].some((k) => Math.abs(col(k) - 1) > 1e-3)) return [];
    const curve = throughMatrix(c.curve, b.matrix);
    const path = pw.curve.path(curve), m = measure(curve);
    const chain = topChain(profileOf(c.road.profile), isNatural(c.road));
    const [sx, sy] = chain[chain.length - 1];               // the shoulder's outer edge, from the middle
    const br = c.road.bridge_to > c.road.bridge_from && c.road.bridge_to > 0 ? [c.road.bridge_from - FILL_BRIDGE, c.road.bridge_to + FILL_BRIDGE] : null;
    const samples = [];
    for (let d = 0; d <= m.total; d += FILL_STEP) {
      const f = path.at(d);
      samples.push({ d, x: f.position[0], y: f.position[1], z: f.position[2], rx: f.right[0], rz: f.right[2], ax: f.along[0], az: f.along[2], off: !!(br && d > br[0] && d < br[1]) });
    }
    roads.push({ id: b.id, m, path, sx, sy, samples, terrain: typeof c.road.terrain === "string" ? c.road.terrain : null });
  }
  if (roads.length < 2) return [];
  const ground = groundOf(object);
  // A grid of every sample, so each finds its near neighbours on the other roads quickly.
  const CELL = 30, grid = new Map(), key = (x, z) => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
  roads.forEach((r, i) => r.samples.forEach((s, k) => {
    const g = key(s.x, s.z);
    if (!grid.has(g)) grid.set(g, []);
    grid.get(g).push([i, k]);
  }));
  // How the gap between road A at sample s and road B at sample t is: null when it isn't one to lay.
  const gapOf = (A, s, B, t) => {
    if (s.off || t.off) return null;
    if (Math.abs(s.ax * t.ax + s.az * t.az) < FILL_PARALLEL) return null;       // crossing, not side by side
    const dx = t.x - s.x, dz = t.z - s.z, D = Math.hypot(dx, dz);
    const l = dx * s.rx + dz * s.rz;
    if (Math.abs(l) < 0.9 * D) return null;                                     // ahead, not beside
    const gap = Math.abs(l) - A.sx - B.sx;
    if (gap < 0.3 || gap > reach) return null;
    const hA = s.y + A.sy, hB = t.y + B.sy;
    if (Math.abs(hA - hB) > steep * gap) return null;
    return { l, gap, hA, hB };
  };
  // For each sample of each road, the nearest sample on another road that makes a gap to lay. A pair is laid
  // along the road with the smaller id, so it's laid once.
  const out = [];
  let runs = 0;
  roads.forEach((A, i) => {
    let run = null;
    const flush = () => {
      if (run && run.k1 > run.k0) out.push(...layFill(A, roads[run.j], run, reach, steep, blend, gapOf, object, ++runs, ground));
      run = null;
    };
    A.samples.forEach((s, k) => {
      const gx = Math.floor(s.x / CELL), gz = Math.floor(s.z / CELL);
      let best = null;
      for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
        for (const [j, kk] of grid.get(ix + "," + iz) || []) {
          if (j === i) continue;
          const B = roads[j], t = B.samples[kk];
          const D = Math.hypot(t.x - s.x, t.z - s.z);
          if (D > A.sx + B.sx + reach + 1) continue;
          if (!best || D < best.D) best = { j, kk, D };
        }
      }
      const ok = best && A.id < roads[best.j].id && gapOf(A, s, roads[best.j], roads[best.j].samples[best.kk]);
      if (ok && run && run.j === best.j && run.k1 === k - 1) run.k1 = k;
      else { flush(); if (ok) run = { j: best.j, k0: k, k1: k }; }
    });
    flush();
  });
  return out;
}

// One stretch of level ground between road A and road B, from A's sample k0 to k1: a cut down to the line
// between the two shoulders' outer edges (where the ground stands above it), then a fill up to it. One sample
// on past each end its line sinks below both shoulders and the cut rises above them, so both ease out.
function layFill(A, B, run, reach, steep, blend, gapOf, object, n, ground) {
  const d0 = Math.max(0, A.samples[run.k0].d - FILL_STEP), d1 = Math.min(A.m.total, A.samples[run.k1].d + FILL_STEP);
  // B's nearest sample to a point, and the gap there.
  // B's point beside a point of A: where A's sideways line through it crosses B (B's samples joined
  // straight). Not B's nearest point: where B runs at an angle that lies metres ahead, and the gap measured to
  // it came out short. Answers B's point there and how far along A's right it is, or null.
  const crossB = (s) => {
    const S = B.samples;
    let best = null;
    for (let i = 0; i + 1 < S.length; i++) {
      const a = S[i], b = S[i + 1];
      // s + u·r = a + v·(b − a), in x and z.
      const ex = b.x - a.x, ez = b.z - a.z;
      const den = s.rx * ez - s.rz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const wx = a.x - s.x, wz = a.z - s.z;
      const u = (wx * ez - wz * ex) / den, v = (wx * s.rz - wz * s.rx) / den;
      if (v < 0 || v > 1 || Math.abs(u) > A.sx + B.sx + reach + 30) continue;
      if (best && Math.abs(u) >= Math.abs(best.l)) continue;
      const lerp = (p, q) => p + (q - p) * v;
      best = { l: u, t: { x: lerp(a.x, b.x), y: lerp(a.y, b.y), z: lerp(a.z, b.z), rx: lerp(a.rx, b.rx), rz: lerp(a.rz, b.rz), ax: lerp(a.ax, b.ax), az: lerp(a.az, b.az), off: a.off || b.off } };
    }
    return best;
  };
  const points = [];
  for (let a = d0; a < d1 - 0.01; a += FILL_STEP) {
    const pts = piece(A.m, a, Math.min(d1, a + FILL_STEP));
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    for (const q of pts) points.push(q);
  }
  if (points.length < 2) return [];
  const r = (v) => Math.round(v * 1000) / 1000;
  const cutPts = [];
  let side = 0;
  for (const q of points) {
    const along = nearestAlong(A.m, q.position, d0, d1);
    const f = A.path.at(along);
    const s = { x: f.position[0], y: f.position[1], z: f.position[2], rx: f.right[0], rz: f.right[2], ax: f.along[0], az: f.along[2], off: false };
    const c = crossB(s);
    // B's shoulder edge is B.sx from its middle square to B; along A's sideways line that's B.sx / cos.
    const cos = c ? Math.max(0.5, Math.abs(s.rx * c.t.rx + s.rz * c.t.rz)) : 1;
    let g = c && gapOf(A, s, B, c.t) ? { l: c.l, hA: s.y + A.sy, hB: c.t.y + B.sy } : null;
    if (g) side = Math.sign(g.l);
    if (!side) side = c ? Math.sign(c.l) || 1 : 1;
    if (!g) {
      // Past the stretch: carry the last side, sunk (the fill) and raised (the cut), so both ease out.
      const l = c ? Math.abs(c.l) : A.sx + B.sx / cos + 0.3;
      g = { l: side * Math.max(l, A.sx + B.sx / cos + 0.3), hA: s.y + A.sy, hB: (c ? c.t.y : s.y) + B.sy, end: true };
    }
    // Across A, from its shoulder's edge to B's: a little into each, so the laid ground meets them.
    const inner = side * (A.sx - 0.3), outer = side * (Math.abs(g.l) - B.sx / cos + 0.3);
    let hIn = g.hA - s.y, hOut = g.hB - s.y;
    const low = Math.min(hIn, hOut), high = Math.max(hIn, hOut);
    const xl = Math.min(inner, outer), xr = Math.max(inner, outer);
    const hl = xl === inner ? hIn : hOut, hr = xl === inner ? hOut : hIn;
    const sink = g.end ? 1.0 : 0, lift = g.end ? 0.8 : 0;
    q.section = [[r(xl), r(low - 3)], [r(xr), r(low - 3)], [r(xr), r(hr - sink)], [r(xl), r(hl - sink)]];
    q._f = f;
    cutPts.push({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out,
      section: [[r(xl), r(hl + lift)], [r(xr), r(hr + lift)], [r(xr), r(high + CUT_H)], [r(xl), r(high + CUT_H)]] });
  }
  // Over a Height Map (`ground`) the bottom also lies REACH_BURY under the lowest ground across the gap, so
  // where the ground falls away between the roads the ground meets the fill's sides, not its underside.
  if (ground) {
    const under = [], of = [];
    points.forEach((q, i) => {
      const [[xl], [xr]] = q.section;
      const cnt = Math.max(1, Math.ceil((xr - xl) / REACH_ACROSS));
      for (let j = 0; j <= cnt; j++) {
        const at = across(q._f, xl + ((xr - xl) * j) / cnt, 0);
        under.push([at[0], at[2]]);
        of.push([i, at[1]]);
      }
    });
    const lows = points.map(() => Infinity);
    ground.at(under).forEach((g, j) => { if (g) lows[of[j][0]] = Math.min(lows[of[j][0]], g.height - REACH_BURY - of[j][1]); });
    points.forEach((q, i) => {
      const b = r(Math.min(q.section[0][1], lows[i]));
      q.section[0][1] = b;
      q.section[1][1] = b;
    });
  }
  for (const q of points) delete q._f;
  const kids = [];
  const terrain = A.terrain || B.terrain;
  if (terrain) {
    kids.push({ name: "level cut " + n, components: {
      world_shape: { shape: "Sweep", operation: "Subtract", outline: cutPts[cutPts.length - 1].section, follow: "Upright", rings: "Square", interval: 1, cuts: terrain, blend: CUT_BLEND },
      curve: { closed: false, points: cutPts },
    } });
  }
  const shape = { shape: "Sweep", outline: points[points.length - 1].section, follow: "Upright", rings: "Square", interval: 1, faces: {}, blend };
  shape[JOINS] = object.id;
  kids.push({ name: "level fill " + n, components: { world_shape: shape, curve: { closed: false, points }, material: { asset: GRASS } } });
  return kids;
}

// One span of a road, as game code reads the road graph. Its object's Curve is the span itself.
pw.defineComponent("road_segment", {
  road: pw.text("", { doc: "The road object it belongs to." }),
  index: pw.int(1, { doc: "Which span it is, from the curve's start." }),
  kind: pw.oneOf("road", "bridge", { doc: "What it is." }),
  profile: pw.text("two-lane", { doc: "The road's profile." }),
  start: pw.float(0, { unit: "m", doc: "How far along the road it starts." }),
  length: pw.float(0, { unit: "m", doc: "How long it is along the road." }),
  previous: pw.text("", { group: "Neighbours", doc: "The span before it on its road; empty at the road's start." }),
  next: pw.text("", { group: "Neighbours", doc: "The span after it; empty at the road's end." }),
  start_x: pw.float(0, { group: "Ends" }), start_y: pw.float(0, { group: "Ends" }), start_z: pw.float(0, { group: "Ends" }),
  end_x: pw.float(0, { group: "Ends" }), end_y: pw.float(0, { group: "Ends" }), end_z: pw.float(0, { group: "Ends" }),
});

// Where two roads cross, as game code reads the road graph: left by a junction, standing at the
// crossing.
pw.defineComponent("road_crossing", {
  a: pw.text("", { doc: "The first road." }),
  b: pw.text("", { doc: "The second road." }),
  at_a: pw.float(0, { unit: "m", doc: "How far along the first road they cross." }),
  at_b: pw.float(0, { unit: "m", doc: "How far along the second road they cross." }),
});

// ---- Junctions ----------------------------------------------------------------------------------
const flat = (v) => { const l = Math.hypot(v[0], v[2]); return l > 0 ? [v[0] / l, 0, v[2] / l] : [1, 0, 0]; };
const dotXZ = (a, b) => a[0] * b[0] + a[2] * b[2];

pw.defineComponent("junction", {
  arm_1: pw.object({ group: "Arms", doc: "A road it joins. A road that runs through gives two arms; one that ends here gives one." }),
  arm_2: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_3: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_4: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_5: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_6: pw.object({ group: "Arms", doc: "Another road it joins." }),
  a: pw.object({ group: "Arms", doc: "An older name for an arm; works as one." }),
  b: pw.object({ group: "Arms", doc: "An older name for an arm; works as one." }),
  control: pw.oneOf("priority", "stop", "all-way stop", "lights", "roundabout", { group: "Control", doc: "Who goes. priority: the priority road's arms run through and the rest give way; stop: the same, but the rest stop; all-way stop; lights; roundabout: everyone gives way to the ring." }),
  green: pw.float(18, { unit: "s", range: [4, 120], group: "Control", doc: "With lights: how long each phase is green." }),
  priority: pw.object({ group: "Control", doc: "The road with priority through the junction (both its arms), for priority and stop control. None: every arm gives way." }),
  priority_2: pw.object({ group: "Control", doc: "When the priority route turns here: the second road on it. Its arm and the priority road's arm are the pair that run through." }),
  approach_1: pw.object({ group: "Approaches", doc: "An approach object that sets one arm apart: its turn lanes (and later its own rule and crossing)." }),
  approach_2: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_3: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_4: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_5: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_6: pw.object({ group: "Approaches", doc: "Another approach." }),
  kind: pw.oneOf("crossroads", "roundabout", { group: "Shape", doc: "crossroads: one pad with a rounded corner between each two arms. roundabout: a ring round a raised island, a flared entry from each arm and a splitter island in each mouth." }),
  island: pw.float(8, { unit: "m", range: [2, 60], group: "Shape", doc: "A roundabout's island radius." }),
  ring: pw.float(8, { unit: "m", range: [4, 20], group: "Shape", doc: "A roundabout's carriageway width round the island." }),
  flare: pw.float(10, { unit: "m", range: [2, 40], group: "Shape", doc: "A roundabout's entry and exit radius, between each arm's edge and the ring." }),
  mouth: pw.float(12, { unit: "m", range: [3, 80], doc: "How far from the junction's centre its roads stop. A road reads this too, so name the junction on the road (junction_1…) as well as here." }),
  radius: pw.float(8, { unit: "m", range: [0, 50], doc: "The corners' radius. A corner too tight for it between two arms shrinks to fit." }),
  depth: pw.float(0.6, { unit: "m", range: [0.05, 5], doc: "How deep the pad goes below the deck." }),
  blend: pw.float(0, { unit: "m", range: [0, 10], doc: "How far the pad and its verge melt into the ground they join. 0 keeps the pad's edge crisp against its verge, a 6 cm step as along the roads; 3 frays it into the grass." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map). The pad clears the ground above it, as the roads do." }),
  verge_blend: pw.float(1.5, { unit: "m", range: [0, 10], doc: "How far the verge ring melts into the ground below it, as the roads' banks do. (Natural roads have corner shoulders instead, which melt in as their roads do.)" }),
  ground: pw.object({ doc: "The object whose world shapes the pad is built among (the ground's group), as the roads' ground." }),
}, {
  build(junction, object) {
    return lean(buildJunction(junction, object));
  },
});

// A place a junction's roads reach, as game code reads the road graph: on the junction's "node" child,
// at its centre. Each arm is a child "arm N" carrying a road_arm, standing at the middle of its stop line.
pw.defineComponent("road_node", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Names this junction apart from others of the same name: its roads' ids, sorted. Its arms and lamps carry it too." }),
  control: pw.text("priority", { doc: "priority, stop, all-way stop, lights or roundabout." }),
  arms: pw.int(0, { doc: "How many arms." }),
  mouth: pw.float(12, { unit: "m", doc: "How far from the centre the roads stop." }),
  // The signal plan, with lights: phases in turn, each giving green to some signal groups for a time,
  // then amber, then all red. Game code runs it from the race clock, so every player sees the same.
  phases: pw.int(0, { group: "Signals", doc: "How many phases; 0 without lights." }),
  phase_1: pw.text("", { group: "Signals", doc: "The signal groups green in phase 1, as \"1,3\"." }),
  phase_2: pw.text("", { group: "Signals" }),
  phase_3: pw.text("", { group: "Signals" }),
  phase_4: pw.text("", { group: "Signals" }),
  green: pw.float(18, { unit: "s", group: "Signals", doc: "How long each phase is green." }),
  amber: pw.float(3, { unit: "s", group: "Signals", doc: "Amber after each green." }),
  all_red: pw.float(2, { unit: "s", group: "Signals", doc: "All red between phases." }),
  clock: pw.float(0, { unit: "s", group: "Signals", doc: "Seconds the lights have run (systems/signals.ts). Game state, so a rewind or a joining player has it." }),
});

// One lamp of a junction's signal head, as game code finds it: it sets the lamp's brightness (through
// its material's values) from the junction's signal plan and the clock.
pw.defineComponent("signal_lamp", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Its junction's road_node key." }),
  arm: pw.int(1, { doc: "Which arm's head." }),
  group: pw.int(1, { doc: "The signal group it shows." }),
  colour: pw.oneOf("red", "amber", "green", { doc: "Which lamp." }),
});

// One arm of a junction, in order round its centre (index from 1), as game code and the sign plan read
// it. A through road gives two arms: dir "out" where the road runs on out of the junction, "in" where
// it comes into it.
pw.defineComponent("road_arm", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Its junction's road_node key." }),
  index: pw.int(1, { doc: "Which arm, in order round the centre (counter-clockwise seen from above, from -x)." }),
  road: pw.text("", { doc: "The road object's name." }),
  dir: pw.oneOf("in", "out", { doc: "out: going forward along the road leaves the junction here; in: it comes in." }),
  at: pw.float(0, { unit: "m", doc: "How far along the road its mouth is." }),
  heading: pw.float(0, { unit: "°", doc: "Its heading out of the junction, in the junction's space: 0 along +x, 90 along +z." }),
  half_width: pw.float(0, { unit: "m", doc: "From the road's middle to its deck's edge." }),
  profile: pw.text("two-lane", { doc: "The road's profile." }),
  rule: pw.oneOf("priority", "give way", "stop", "lights", { doc: "What traffic coming in on this arm does." }),
  signal_group: pw.int(0, { doc: "With lights, the group whose phase it follows (arms facing each other share one); 0 without." }),
  stop_at: pw.float(0, { unit: "m", doc: "How far from the centre the stop line is, along the arm." }),
  stop_l_x: pw.float(0, { group: "Stop line" }), stop_l_y: pw.float(0, { group: "Stop line" }), stop_l_z: pw.float(0, { group: "Stop line" }),
  stop_r_x: pw.float(0, { group: "Stop line" }), stop_r_y: pw.float(0, { group: "Stop line" }), stop_r_z: pw.float(0, { group: "Stop line" }),
});

// The stop line stands this far out along each arm from its mouth, on the road's own deck.
const STOP_OUT = 1.0;

// A oneOf field's value, whether it comes as its name or its index.
function pick(v, list) { return (typeof v === "number" ? list[v] : v) || list[0]; }
const APPROACH_FIELDS = ["approach_1", "approach_2", "approach_3", "approach_4", "approach_5", "approach_6"];
const TURNS = ["none", "left", "right", "both"];
const ARM_FIELDS = ["arm_1", "arm_2", "arm_3", "arm_4", "arm_5", "arm_6", "a", "b"];
const r2 = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

// Where two lines cross, in x and z: p + u·t = q + w·s. Answers [t, s], or null when they run parallel.
function cross2(p, u, q, w) {
  const det = u[0] * -w[2] - u[2] * -w[0];
  if (Math.abs(det) < 1e-6) return null;
  const ox = q[0] - p[0], oz = q[2] - p[2];
  return [(ox * -w[2] - oz * -w[0]) / det, (u[0] * oz - u[2] * ox) / det];
}

// The arms: every place a named road crosses the mouth circle. Each has its mouth's middle, its heading
// out of the junction, its half-width to the deck's edge, its verge, its grade going out and its road's
// blend, all in the junction's space.
function armsOf(junction, object) {
  const mouth = mouthOf(junction);
  const arms = [];
  const seen = {};
  for (const field of ARM_FIELDS) {
    const ref = object.refs && object.refs[field];
    if (!ref || seen[ref.id] || !ref.components.curve) continue;
    seen[ref.id] = true;
    const prof = profileOf(ref.components.road ? ref.components.road.profile : "two-lane");
    const path = pw.curve.path(ref.components.curve, ref.matrix);
    for (const [enter, leave] of within(path, [0, 0, 0], mouth)) {
      // A stretch inside the circle has a mouth at each end that's not the road's own end.
      for (const [d, out] of [[enter, false], [leave, true]]) {
        if ((d <= 0.01 && !out) || (d >= path.length - 0.01 && out)) continue;
        const f = path.at(d);
        const way = out ? f.along : scaled(f.along, -1);
        const u = flat(way), run = Math.hypot(way[0], way[2]);
        arms.push({
          natural: isNatural(ref.components.road),
          road: ref.name, id: ref.id, profile: profileName(ref.components.road ? ref.components.road.profile : "two-lane"), at: d, dir: out ? "out" : "in", u,
          p: f.position, half: prof.deck + prof.kerb, verge: prof.verge,
          // How it rises going out (its grade), and how far it melts into the ground.
          grade: run > 1e-6 ? way[1] / run : 0,
          blend: ref.components.road && ref.components.road.blend != null ? ref.components.road.blend : 1.5,
          angle: Math.atan2(f.position[2], f.position[0]),
        });
      }
    }
  }
  arms.sort((x, y) => x.angle - y.angle);
  // Approaches with turn lanes widen their arm's mouth on the turning side. Traffic coming in drives
  // against the arm's heading, so its left is the arm's back edge and its right the front edge.
  for (const field of APPROACH_FIELDS) {
    const ref = object.refs && object.refs[field];
    const a = ref && ref.components.approach;
    if (!a) continue;
    const arm = arms.find((x) => x.id === a.road && x.dir === pick(a.dir, ["in", "out"]));
    if (!arm) continue;
    const turn = pick(a.turn, TURNS);
    const w = profileOf(arm.profile).deck;     // one lane, as wide as the profile's half-deck
    // A left-turn lane opens in the middle of the road (US style, Joe 2026-11-22): the road widens by half
    // a lane each side. A right-turn lane is added on the right edge.
    if (turn === "left" || turn === "both") { arm.wBack = (arm.wBack || 0) + w / 2; arm.wFront = (arm.wFront || 0) + w / 2; }
    if (turn === "right" || turn === "both") arm.wFront = (arm.wFront || 0) + w;
  }
  return arms;
}

// The outline round the arms, at `widen` metres beyond each deck's edge, with corners of `radius`
// (less `widen`, so the corners of a verge ring share their centres with the pad's). Each mouth is
// carried `reach` metres out along its arm, into the road, so the pad covers the road's end.
function outlineOf(arms, widen, radius, reach) {
  const ring = [];
  const n = arms.length;
  // Each arm's two edges, as seen going round: its "back" edge (towards the arm before) and its "front"
  // edge (towards the arm after), the front being to the left of its heading.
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

// The plane y = a + b·x + c·z that best fits the arms' mouths, both edges of each (least squares). With
// two arms or fewer it leans only along them.
function planeOf(arms) {
  const pts = [];
  for (const arm of arms) {
    const left = [-arm.u[2], 0, arm.u[0]];
    pts.push(add(arm.p, scaled(left, arm.half)), add(arm.p, scaled(left, -arm.half)));
  }
  // Normal equations, with a whisper of damping on the slopes so a straight pair still solves.
  let n = 0, sx = 0, sz = 0, sxx = 0, sxz = 0, szz = 0, sy = 0, sxy = 0, szy = 0;
  for (const q of pts) {
    n++; sx += q[0]; sz += q[2]; sxx += q[0] * q[0]; sxz += q[0] * q[2]; szz += q[2] * q[2];
    sy += q[1]; sxy += q[0] * q[1]; szy += q[2] * q[1];
  }
  const damp = 1e-3 * n;
  const M = [[n, sx, sz], [sx, sxx + damp, sxz], [sz, sxz, szz + damp]], v = [sy, sxy, szy];
  const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det3(M);
  if (Math.abs(D) < 1e-9) return { a: sy / n, b: 0, c: 0 };
  const col = (k) => M.map((row, i) => row.map((x, j) => (j === k ? v[i] : x)));
  return { a: det3(col(0)) / D, b: det3(col(1)) / D, c: det3(col(2)) / D };
}

// A flat Extrude laid on the plane y = top + b·x + c·z: where it stands, how it's turned (Euler
// degrees, Y then X then Z, as a built child takes them) and its outline in its own space.
function onPlane(ring, top, b, c, depth) {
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

// The junction's top: a fan of flat sectors round its middle, so it meets every arm's level end exactly
// (one plane through all the mouths can't: on a slope it stood centimetres proud of one road's end and
// sank under another's, a lip and a kink across the way in). Spokes run from the middle (on the plane that
// best fits the mouths) to each mouth's two deck edges, at that road's own deck height; a corner wider than
// a right angle gets spokes between, their heights off the fitted plane eased from one mouth's to the
// next's. Each sector between two spokes is flat. Past a mouth's line the top is the road's own: its deck
// height there, rising at its grade. Answers the height at a point of the junction's space (H) and the
// pieces a flat outline round the middle splits into, each on its own sector's plane (pieces), `drop`
// below the top.
const FAN_OVER = 0.03;          // how far each piece runs on into its neighbours, so they always meet
const FAN_DROOP = 0.04;         // how much steeper a pad's piece past a mouth falls away, under the road
function fanOf(arms, plane) {
  const y0 = plane.a + DECK_Y;
  const fit = (q) => y0 + plane.b * q[0] + plane.c * q[2];
  const angle = (q) => Math.atan2(q[2], q[0]);
  const turn = (a) => { while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; };
  // The mouths' spokes, going round (the arms come sorted by angle; a mouth's back edge comes before its
  // front, which is to the left of its heading).
  const mouths = arms.map((arm) => {
    const left = [-arm.u[2], 0, arm.u[0]];
    const h = arm.p[1] + DECK_Y;
    return [{ q: add(arm.p, scaled(left, -(arm.half + (arm.wBack || 0)))), h }, { q: add(arm.p, scaled(left, arm.half + (arm.wFront || 0))), h }];
  });
  // Two mouths that overlap going round share one spoke, halfway between.
  const n = arms.length;
  for (let i = 0; i < n; i++) {
    const f = mouths[i][1], b = mouths[(i + 1) % n][0];
    if (turn(angle(b.q) - angle(f.q)) < 0.01) {
      const mid = { q: scaled(add(f.q, b.q), 0.5), h: (f.h + b.h) / 2 };
      mouths[i][1] = mouths[(i + 1) % n][0] = mid;
    }
  }
  const spokes = [];
  for (let i = 0; i < n; i++) {
    const [b, f] = mouths[i], next = mouths[(i + 1) % n][0];
    spokes.push(Object.assign({ arm: i }, b), f);
    const gap = turn(angle(next.q) - angle(f.q)), span = gap > 0 ? gap : gap + 2 * Math.PI;
    const steps = Math.ceil(span / (Math.PI / 2) - 1e-6);
    if (steps < 2 || next === f) continue;
    const rf = Math.hypot(f.q[0], f.q[2]), rb = Math.hypot(next.q[0], next.q[2]);
    const df = f.h - fit(f.q), db = next.h - fit(next.q);
    for (let k = 1; k < steps; k++) {
      const t = k / steps, a = angle(f.q) + span * t, r = rf + (rb - rf) * t;
      const q = [Math.cos(a) * r, 0, Math.sin(a) * r];
      spokes.push({ q, h: fit(q) + df + (db - df) * t });
    }
  }
  // The sectors: each spoke and the next, the plane through them and the middle.
  const sectors = spokes.map((s, k) => {
    const e = spokes[(k + 1) % spokes.length];
    const det = s.q[0] * e.q[2] - e.q[0] * s.q[2];
    const ds = s.h - y0, de = e.h - y0;
    const b = Math.abs(det) > 1e-6 ? (ds * e.q[2] - de * s.q[2]) / det : plane.b;
    const c = Math.abs(det) > 1e-6 ? (s.q[0] * de - e.q[0] * ds) / det : plane.c;
    // A mouth's sector: the one from its back edge to its front.
    const arm = s.arm !== undefined && mouths[s.arm][1] === e ? arms[s.arm] : null;
    // Past its line a mouth's top is its own road's deck, even where its edge spoke is shared with an
    // overlapping neighbour's (at the two decks' mean).
    return { from: s.q, to: e.q, b, c, arm, h: arm ? arm.p[1] + DECK_Y : s.h };
  }).filter((sec) => Math.hypot(sec.to[0] - sec.from[0], sec.to[2] - sec.from[2]) > 1e-6);
  const unit = (q) => { const l = Math.hypot(q[0], q[2]) || 1; return [q[0] / l, 0, q[2] / l]; };
  // Half-planes, as [nx, nz, d]: a point q is in when nx·x + nz·z + d ≥ 0.
  const ccwOf = (d, over) => { const u = unit(d); return [-u[2], u[0], over]; };      // to the left of a spoke
  const cwOf = (d, over) => { const u = unit(d); return [u[2], -u[0], over]; };       // to its right
  const inside = (hp, q) => hp[0] * q[0] + hp[1] * q[2] + hp[2] >= 0;
  const within = (sec, q) => inside(ccwOf(sec.from, 0), q) && inside(cwOf(sec.to, 0), q);
  // Past a mouth's line: how far, along its arm.
  const past = (arm, q) => dotXZ(sub(q, arm.p), arm.u);
  const H = (q) => {
    if (Math.hypot(q[0], q[2]) < 1e-6) return y0;
    const sec = sectors.find((s) => within(s, q)) || sectors[0];
    if (sec.arm && past(sec.arm, q) > 0) return sec.h + sec.arm.grade * past(sec.arm, q);
    return y0 + sec.b * q[0] + sec.c * q[2];
  };
  // A polygon clipped to a half-plane (Sutherland-Hodgman; the outlines are star-shaped about the middle,
  // so a sector's share of one is one piece).
  const clip = (ring, hp) => {
    const out = [], f = (q) => hp[0] * q[0] + hp[1] * q[2] + hp[2];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], fp = f(p), fq = f(q);
      if (fp >= 0) out.push(p);
      if ((fp >= 0) !== (fq >= 0)) out.push(add(p, scaled(sub(q, p), fp / (fp - fq))));
    });
    return out;
  };
  const area = (ring) => {
    let a = 0;
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; a += p[0] * q[2] - q[0] * p[2]; });
    return Math.abs(a) / 2;
  };
  // The pieces of a flat outline round the middle: each sector's share, on its plane, `drop` below the top.
  // A mouth's share past its line (the pad's reach in under the road) lies on the road's grade, falling
  // FAN_DROOP more per metre so it stays under the road's own deck.
  const pieces = (ring, drop) => {
    const out = [];
    for (const sec of sectors) {
      const part = clip(clip(ring, ccwOf(sec.from, FAN_OVER)), cwOf(sec.to, FAN_OVER));
      if (!sec.arm) {
        // A corner's share stops at the mouth lines of the arms either side: past them, beside the road's
        // deck, the road's own bank and the corner's shoulder take over, and a sliver of flat top left
        // standing over the falling bank would be rounded into a mound by the ground's blend.
        let cut = part;
        mouths.forEach(([b, f], i) => {
          if (sec.from !== f.q && sec.to !== b.q) return;
          const u = arms[i].u;
          cut = clip(cut, [-u[0], -u[2], dotXZ(arms[i].p, u) + FAN_OVER]);
        });
        out.push({ ring: cut, top: y0 - drop, b: sec.b, c: sec.c });
        continue;
      }
      const u = sec.arm.u, p = sec.arm.p, s0 = dotXZ(p, u);
      out.push({ ring: clip(part, [-u[0], -u[2], s0 + FAN_OVER]), top: y0 - drop, b: sec.b, c: sec.c });
      const g = sec.arm.grade - FAN_DROOP;
      out.push({ ring: clip(part, [u[0], u[2], FAN_OVER - s0]), top: sec.h - drop - g * s0, b: g * u[0], c: g * u[2] });
    }
    return out.filter((pc) => pc.ring.length >= 3 && area(pc.ring) > 0.01);
  };
  return { y0, H, pieces };
}

// Each arm's rule and signal group, from the junction's control and its priority roads.
const CONTROLS = ["priority", "stop", "all-way stop", "lights", "roundabout"];
const controlOf = (junction) => (typeof junction.control === "number" ? CONTROLS[junction.control] : junction.control) || "priority";
function rulesOf(junction, object, arms) {
  const control = controlOf(junction);
  const pri = [object.refs && object.refs.priority, object.refs && object.refs.priority_2].filter(Boolean).map((r) => r.id);
  return arms.map((arm, i) => {
    if (control === "lights") {
      // Arms that face each other (headings within 30° of opposite) share a group.
      let group = i + 1;
      for (let k = 0; k < i; k++) {
        if (dotXZ(arms[k].u, arm.u) < -Math.cos(Math.PI / 6)) { group = k + 1; break; }
      }
      return { rule: "lights", group };
    }
    if (control === "all-way stop") return { rule: "stop", group: 0 };
    if (control === "roundabout") return { rule: "give way", group: 0 };
    const minor = control === "stop" ? "stop" : "give way";
    return { rule: pri.includes(arm.id) ? "priority" : minor, group: 0 };
  });
}

// A roundabout's outline: the ring's outer circle (radius `outer` + widen) joined to each arm's edges by
// an arc of `flare` (less widen) tangent to both the edge and the circle, the arms carried `reach`
// metres out past their mouths. Answers the ring of points (going round as outlineOf does) with
// `corners`: each run from one arm's front mouth end round the circle to the next arm's back mouth end.
function roundaboutOutline(arms, widen, outer, flare, reach) {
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

// A flat-topped raised island on the plane: an Extrude with kerb walls and a grass top.
function islandChild(name, outline2d, top, plane, ground) {
  const ring = outline2d.map(([x, z]) => [x, 0, z]);
  const isl = onPlane(ring, top, plane.b, plane.c, ISLAND_DEPTH);
  const faces = { top: GRASS, bottom: GRASS };
  for (let w = 1; w <= isl.outline.length; w++) faces["wall " + w] = KERB;
  const shape = { shape: "Extrude", outline: isl.outline, faces, blend: 0 };
  if (ground) shape[JOINS] = ground;
  return { name, position: isl.position, rotation: isl.rotation, scale: [1, ISLAND_DEPTH, 1], components: { world_shape: shape, material: { asset: GRASS } } };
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
function runOf(corner, na, nb) {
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
function shoulderSweep(run, heightAt, ground) {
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
    if (foot <= pt.room) return out;
    const keep = out[4][0];                                  // the end of the rolled shoulder
    const k = Math.max(0.05, (pt.room - keep) / Math.max(0.01, foot - keep));
    return out.map(([a, b, r], i) => [i > 4 ? keep + (a - keep) * k : Math.min(a, pt.room), b, r]);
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

// The junction's children: the pad (tarmac on top, grass walls) out to each arm's mouth with a rounded
// corner between every two neighbouring arms, a verge ring round it a step lower, and its road_node.
// The pad's top is a fan of flat sectors (fanOf) meeting every arm's own deck at its mouth, so a junction on
// a slope meets its arms with no lip.
function buildJunction(junction, object) {
  const arms = armsOf(junction, object);
  if (arms.length === 0) return [];
  // A road on a formation bed has its tarmac out over its edge (the bed's "edge" band, in the deck's
  // material) to the lip: the pad's mouth is that wide, so the road's tarmac doesn't stand out past the
  // pad's edge where they meet.
  // `lip` keeps that extra apart: stop lines, signals and the beds' widths still go from the deck's edge.
  if (groundOf(object)) for (const arm of arms) if (arm.natural && FORMATION[arm.profile]) {
    arm.lip = profileOf(arm.profile).natural.edge;
    arm.half += arm.lip;
  }
  const deckHalf = (arm) => arm.half - (arm.lip || 0);
  const plane = planeOf(arms);
  const y = plane.a + DECK_Y;
  // The top's height anywhere (fanOf): the sectors meeting every arm's own deck at its mouth. A dead end (one
  // arm) has no sectors to fan: its top is the plane through its mouth.
  const fan = arms.length >= 2 ? fanOf(arms, plane) : null;
  const H = fan ? fan.H : (q) => y + plane.b * q[0] + plane.c * q[2];
  const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
  const verge = arms.reduce((v, arm) => Math.max(v, arm.verge), 0);
  // Junction objects share names; their roads don't share ids.
  const key = [...new Set(arms.map((a) => a.id))].sort().join("+");
  const children = [{
    name: "node",
    position: [0, y, 0],
    components: { road_node: { junction: object.name, key, control: controlOf(junction), arms: arms.length, mouth: mouthOf(junction) } },
  }];
  const rules = rulesOf(junction, object, arms);
  // With lights: one phase per signal group, in order round the junction (at most four).
  if (controlOf(junction) === "lights") {
    const groups = [...new Set(rules.map((r) => r.group))].sort((a, b) => a - b).slice(0, 4);
    const node = children[0].components.road_node;
    node.phases = groups.length;
    groups.forEach((g, k) => { node["phase_" + (k + 1)] = String(g); });
    node.green = junction.green > 0 ? junction.green : 18;
    node.amber = 3;
    node.all_red = 2;
  }
  arms.forEach((arm, i) => {
    const left = [-arm.u[2], 0, arm.u[0]];
    const mid = add(arm.p, scaled(arm.u, STOP_OUT));
    const sy = H(mid);
    // Braynard drives on the right (Joe, 2026-11-22): traffic comes in against u, on its own right, which is
    // -left. `l` is the stop line's incoming edge, `r` its other end.
    const l = add(mid, scaled(left, -deckHalf(arm))), r = add(mid, scaled(left, deckHalf(arm)));
    const rd = (v) => Math.round(v * 1000) / 1000;
    children.push({
      name: "arm " + (i + 1),
      position: [rd(mid[0]), rd(sy), rd(mid[2])],
      components: {
        road_arm: {
          junction: object.name, key, index: i + 1, road: arm.road, dir: arm.dir, at: rd(arm.at),
          heading: Math.round(Math.atan2(arm.u[2], arm.u[0]) * 1800 / Math.PI) / 10,
          half_width: deckHalf(arm), profile: arm.profile, rule: rules[i].rule, signal_group: rules[i].group,
          stop_at: rd(mouthOf(junction) + STOP_OUT),
          stop_l_x: rd(l[0]), stop_l_y: rd(sy), stop_l_z: rd(l[2]), stop_r_x: rd(r[0]), stop_r_y: rd(sy), stop_r_z: rd(r[2]),
        },
        // The stop line across the way in, from the road's middle to its incoming edge (Braynard drives on
        // the right), as a curve: game code reads a curve in the world, so rivals find the line wherever the
        // junction stands.
        curve: { closed: false, points: [{ position: [0, 0, 0], handle_in: [0, 0, 0], handle_out: [0, 0, 0] }, { position: [rd(l[0] - mid[0]), 0, rd(l[2] - mid[2])], handle_in: [0, 0, 0], handle_out: [0, 0, 0] }] },
      },
    });
  });
  if (controlOf(junction) === "lights") {
    // A grey-box signal head for each arm on the far side of the junction, US style (Joe, 2026-11-22: drive
    // on the right): straight across from the arm's mouth, on its traffic's right (traffic comes in
    // against the arm's heading u; its right is -[-u.z, 0, u.x]), a pole, a head and three lamps facing
    // the traffic. The art comes later through hifipushie, by these names.
    arms.forEach((arm, i) => {
      const left = [-arm.u[2], 0, arm.u[0]];
      const across = Math.hypot(arm.p[0], arm.p[2]) + 2.0;
      const base = add(scaled(arm.u, -across), scaled(left, -(deckHalf(arm) + 1.5)));
      const by = H(base);
      const rd = (v) => Math.round(v * 1000) / 1000;
      const yaw = Math.round(-Math.atan2(arm.u[2], arm.u[0]) * 1800 / Math.PI) / 10;
      const g = rules[i].group, nm = "arm " + (i + 1) + " lights";
      children.push({
        name: nm + " pole", position: [rd(base[0]), rd(by + 1.6), rd(base[2])], scale: [0.16, 3.2, 0.16],
        components: { world_shape: { shape: "Cylinder" }, material: { asset: SIGNAL_GREY } },
      });
      children.push({
        name: nm + " head", position: [rd(base[0]), rd(by + 3.0), rd(base[2])], rotation: [0, yaw, 0], scale: [0.3, 1.0, 0.36],
        components: { world_shape: { shape: "Box" }, material: { asset: SIGNAL_GREY } },
      });
      ["red", "amber", "green"].forEach((colour, k) => {
        const at = add(base, scaled(arm.u, 0.24));
        children.push({
          name: nm + " " + colour, position: [rd(at[0]), rd(by + 3.3 - k * 0.3), rd(at[2])], scale: [0.2, 0.2, 0.2],
          components: { mesh: { shape: "Sphere", cast_shadows: false }, material: { asset: SIGNAL_LAMP[colour] }, signal_lamp: { junction: object.name, key, arm: i + 1, group: g, colour } },
        });
      });
    });
  }
  if (arms.length < 2) return children;
  // Over a Height Map the pad (and a verge ring) runs down until its bottom is REACH_BURY under the ground
  // all round its edge and at its middle, so the ground meets its walls, never its underside. Each piece is
  // laid on its own plane y = top + b·x + c·z (onPlane), `depth` thick square to it: under a point of its top
  // its bottom stands depth/L lower (L = |(b, 1, c)|) and depth·(b, c)/L across, so the ground is read there,
  // each round where the last round's depth puts it, until the depth settles (the change shrinks by the
  // plane's slope times the ground's each round).
  const reach = groundOf(object);
  const depthUnder = (ring, top, b, c) => {
    if (!reach) return junction.depth;
    const at = ring.concat([[0, 0, 0]]);
    const L = Math.hypot(b, 1, c);
    let depth = junction.depth;
    for (let round = 0; round < 4; round++) {
      const s = depth / L;
      let need = junction.depth;
      reach.at(at.map((q) => [q[0] + b * s, q[2] + c * s])).forEach((g, i) => {
        if (g) need = Math.max(need, L * (top + b * at[i][0] + c * at[i][2] - g.height + REACH_BURY));
      });
      need = Math.min(need, REACH_MAX);
      const moved = Math.abs(need - depth);
      depth = need;
      // On a level plane the bottom stands straight under the top whatever the depth: the next round would
      // read the same ground and answer the same.
      if (moved < 0.01 || (b === 0 && c === 0)) break;
    }
    return depth;
  };
  // A flat outline round the middle laid as the top's sectors (fan.pieces, or `sectors`), `drop` below it: one Extrude
  // each, named `name`, `name 2`, …, all grass but their tops, which take `top` (a material and its values
  // for the piece, from its onPlane; null leaves them grass all over).
  const laid = (ring, drop, name, blend, top, sectors = fan, walls = GRASS) => (sectors ? sectors.pieces(ring, drop) : [{ ring, top: y - drop, b: plane.b, c: plane.c }]).map((pc, k) => {
    const depth = depthUnder(pc.ring, pc.top, pc.b, pc.c);
    const on = onPlane(pc.ring, pc.top, pc.b, pc.c, depth);
    const faces = top ? { bottom: GRASS } : {};
    if (top) for (let w = 1; w <= on.outline.length; w++) faces["wall " + w] = walls;
    const shape = { shape: "Extrude", outline: on.outline, faces, blend };
    if (ground) shape[JOINS] = ground;
    const look = top ? top(on) : { material: { asset: GRASS } };
    return { name: k ? name + " " + (k + 1) : name, position: on.position, rotation: on.rotation, scale: [1, depth, 1], components: Object.assign({ world_shape: shape }, look) };
  });
  // The pad: tarmac on top; its bottom is grass. Its walls are grass too, so where a round passes over
  // its edge it reads as a kerbed apron into the verge, except on formation beds, where the pad's edge
  // stands on the slab as the roads' edges stand on their beds: there its walls are the roads' lip.
  const round = pick(junction.kind, ["crossroads", "roundabout"]) === "roundabout";
  const outer = (junction.island > 0 ? junction.island : 8) + (junction.ring > 0 ? junction.ring : 8);
  const flareR = junction.flare > 0 ? junction.flare : 10;
  const shapeOf = (widen, reach) => round ? roundaboutOutline(arms, widen, outer, flareR, reach) : outlineOf(arms, widen, junction.radius, reach);
  const padRing = shapeOf(0, OVERLAP);
  // Each piece draws the junction's markings in its own space (they meet to within a few millimetres).
  const onBeds = arms.some((arm) => arm.natural && FORMATION[arm.profile]) && !!groundOf(object);
  children.push(...laid(padRing, 0, "pad", junction.blend, (on) => ({ material: { asset: PLAIN }, material_values: padMarks(arms, rules, on, round, junction) }), fan, onBeds ? KERB : GRASS));
  // The verge ring: the same outline widened by the verge, a step below the deck, all grass. Inside the
  // pad the pad's deck stands above it; beyond, it meets each road's verge at the same height, and it
  // melts into the ground below by `verge_blend`, as a road's banks do.
  const terrainId = object.refs && object.refs.terrain ? object.refs.terrain.id : null;
  // Roads, take two: where an arm's road lays a formation bed, the junction's ground is one flat Extrude under
  // the pad, the arms' merged outline out to each bed's own rim, at the rim's height level across (as the
  // beds end, level, at their mouths), melting into the ground by the widest bed's blend. It stands in for the
  // corner shoulders and the verge ring. Its top is the shoulders' dirt (the pad covers the middle); walls grass.
  // Its sectors (`fan`) have their mouth spokes out at the rims, so each mouth's sector is level across the
  // whole bed's end: with the pad's spokes, at the deck's edges, the slab beyond them lay on a corner sector,
  // tilted across the mouth, and stood centimetres off the bed's level end at its corners (a crease).
  const beds = reach ? arms.map((arm) => {
    const f = arm.natural ? FORMATION[arm.profile] : null;
    if (!f) return null;
    const r = bedTop(profileOf(arm.profile), f, true), [x, top] = r[r.length - 1];
    // dirt: how far the shoulder's dirt reaches, to where the (filled) ditch's grass starts.
    return { f, widen: x - deckHalf(arm), dirt: r.find((q) => q[2] === "ditch")[0] - deckHalf(arm), drop: DECK_Y - top };
  }) : [];
  const formed = beds.filter(Boolean).sort((a, b) => b.widen - a.widen)[0] || null;
  if (formed) {
    // An arm with no bed (a road built the old way) takes the widest bed's widening, as it did before.
    formed.arms = arms.map((arm, i) => Object.assign({}, arm, { half: deckHalf(arm) + (beds[i] ? beds[i].widen : formed.widen) }));
    formed.fan = arms.length >= 2 ? fanOf(formed.arms, plane) : null;
    formed.dirt = Math.max(...beds.filter(Boolean).map((bed) => bed.dirt));
    formed.dirtArms = arms.map((arm, i) => Object.assign({}, arm, { half: deckHalf(arm) + (beds[i] ? beds[i].dirt : formed.dirt) }));
  }
  if (terrainId) {
    // The pad clears the ground above it out to the arms' shoulders, as the roads do.
    const reachOut = formed ? formed.widen : arms.reduce((v, arm) => {
      const pr = profileOf(arm.profile);
      return Math.max(v, arm.natural ? pr.natural.edge + LIP[0] + pr.natural.shoulder : pr.verge);
    }, 0);
    // It reaches CUT_REACH along each arm, well into the arm's own cutting, so no sliver of ground is
    // left standing between the two.
    // On the fitted plane, CUT_BELOW under the top, or further where a sector of the top sinks below it.
    const cutRing = shapeOf(reachOut, CUT_REACH);
    // Only the pad's own outline counts: further out along an arm the top is that road's, whose own cutting
    // takes over, and a steep arm read there would sink the whole cut and leave a pit by its corners.
    const sinks = Math.max(0, ...padRing.map((q) => y + plane.b * q[0] + plane.c * q[2] - H(q)));
    const cut = onPlane(cutRing, y - CUT_BELOW - sinks + CUT_H, plane.b, plane.c, CUT_H);
    // Before the pad: where the ground and its Height Map are one object, the cut and the pad come to one
    // place in that group and are built in the document's order (Playweft, "Cutting from outside the
    // group"), and a cut after the pad shaved its top 8 cm off (CUT_BELOW): a step at every roundabout
    // entry where the corner shoulders stand at deck height.
    children.splice(children.findIndex((c) => c.name === "pad"), 0, {
      name: "clear",
      position: cut.position, rotation: cut.rotation, scale: [1, CUT_H, 1],
      components: { world_shape: { shape: "Extrude", operation: "Subtract", outline: cut.outline, cuts: terrainId, blend: CUT_BLEND } },
    });
  }
  if (formed) {
    // Grass out to the rims, as the beds' filled ditches are at their ends, and the shoulders' dirt on it out to
    // where each bed's own dirt stops, DIRT_LIFT proud so it is the surface there: one slab all dirt read a
    // metre wider each side than the road coming into it.
    const ringOf = (wideArms, w) => round ? roundaboutOutline(wideArms, 0, outer + w, flareR - w, OVERLAP) : outlineOf(wideArms, 0, junction.radius - w, OVERLAP);
    children.push(...laid(ringOf(formed.arms, formed.widen), formed.drop, "formation", formed.f.blend, null, formed.fan));
    children.push(...laid(ringOf(formed.dirtArms, formed.dirt), formed.drop - DIRT_LIFT, "formation dirt", formed.f.blend, () => ({ material: { asset: KERB } }), formed.fan));
  } else if (arms.some((arm) => arm.natural)) {
    // Natural shoulders: along each corner, from one arm's mouth round to the next, a Sweep of the
    // same rolled shoulder the arms have, starting at the pad's edge, so pad and road edges are one. It
    // starts as the one arm's shoulder and ends as the next's, so it meets each road's own at its mouth
    // (a corner between a back lane and a two-lane road is narrower at one end than the other), and it
    // melts into the ground as those roads do: the smaller of their two blends.
    padRing.corners.forEach((corner, i) => {
      const a = arms[corner.from], b = arms[(corner.from + 1) % arms.length];
      const run = runOf(corner, profileOf(a.profile).natural, profileOf(b.profile).natural);
      // A corner that meets in a point (two flares crossing) gets a shoulder each side of the point.
      const parts = run.split ? [run.slice(0, run.split + 1), run.slice(run.split)] : [run];
      parts.forEach((part, k) => {
        const sh = shoulderSweep(part, H, reach);
        if (!sh) return;
        sh.shape.blend = Math.min(a.blend, b.blend);
        if (ground) sh.shape[JOINS] = ground;
        children.push({ name: "shoulder " + (i + 1) + (parts.length > 1 ? "abc"[k] : ""), components: { world_shape: sh.shape, curve: sh.curve, material: { asset: PLAIN } } });
      });
    });
  } else if (verge > 0) {
    children.push(...laid(shapeOf(verge, OVERLAP), VERGE_STEP, "verge", junction.verge_blend, null));
  }
  if (round) {
    // The island in the middle, and a splitter island in each arm's mouth along its centre line, from
    // just off the ring out onto the road: wide and round by the ring, narrowing to a point.
    const islandR = junction.island > 0 ? junction.island : 8;
    const disc = [];
    for (let k = 0; k < 32; k++) disc.push([Math.cos(k * Math.PI / 16) * islandR, Math.sin(k * Math.PI / 16) * islandR]);
    children.push(islandChild("island", disc, y + ISLAND_UP, plane, ground));
    arms.forEach((arm, i) => {
      const left = [-arm.u[2], 0, arm.u[0]];
      const at = (d, across) => add(add(arm.p, scaled(arm.u, d - mouthOf(junction))), scaled(left, across));
      const w0 = Math.min(1.6, arm.half * 0.45), d0 = outer + 1.5, d1 = mouthOf(junction) + 4;
      if (d1 - d0 < 2 * w0 + 2) return;
      const c0 = d0 + w0, pts = [];
      for (let k = 0; k <= 8; k++) {                  // the round end by the ring, from one side to the other
        const a = Math.PI / 2 + Math.PI * (k / 8);
        pts.push(at(c0 + Math.cos(a) * w0, Math.sin(a) * w0));
      }
      pts.push(at(d1, -0.3), at(d1 + 0.3, 0), at(d1, 0.3));
      children.push(islandChild("splitter " + (i + 1), pts.map((q) => [q[0], q[2]]), y + ISLAND_UP, plane, ground));
    });
  }
  return children;
}

// ---- Slip roads: on- and off-ramps -----------------------------------------------------------------
// A `slip` joins a ramp road to the side of a main road (Design, "Junctions, ramps and roundabouts":
// merges and diverges). It builds the taper: an extra lane that grows out of the main road's edge from
// nothing to the ramp's width over `taper` metres, runs on at full width for `parallel` metres, and
// meets the ramp there. It's one Sweep along the main road's own curve whose cross-section changes
// along it (each curve point carries its own section, Playweft #632), so it follows the main road's
// heights and bends. An off-ramp widens going forward along the main road; an on-ramp narrows. The
// ramp road's own curve starts (off) or ends (on) at the "ramp mouth" the slip leaves as a child, so
// it meets the full-width lane; the slip's road_link tells the road graph how they join.
pw.defineComponent("slip", {
  main: pw.object({ doc: "The road the slip joins." }),
  ramp: pw.object({ doc: "The ramp road. Its curve should start (off-ramp) or end (on-ramp) at the slip's ramp mouth." }),
  kind: pw.oneOf("off-ramp", "on-ramp", { doc: "off-ramp: the lane leaves the main road going forward along it; on-ramp: it joins it." }),
  side: pw.oneOf("right", "left", { doc: "Which side of the main road, facing along its curve." }),
  at: pw.float(0, { unit: "m", doc: "Where along the main road the slip starts: the taper's thin end for an off-ramp, the ramp mouth for an on-ramp." }),
  taper: pw.float(60, { unit: "m", range: [5, 300], doc: "How long the lane takes to grow from nothing to full width." }),
  parallel: pw.float(40, { unit: "m", range: [0, 300], doc: "How long it runs on at full width beside the main road." }),
  blend: pw.float(-1, { unit: "m", range: [-1, 10], doc: "How far the taper melts into the ground; -1 takes the main road's." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map): where the main road cuts the ground, the taper does too." }),
  ground: pw.object({ doc: "The object whose world shapes the slip is built among (the ground's group), as the roads' ground." }),
}, {
  build(slip, object) {
    return lean(buildSlip(slip, object));
  },
});

// Where a slip road joins a main road, as game code reads the road graph.
pw.defineComponent("road_link", {
  main: pw.text("", { doc: "The main road's name." }),
  ramp: pw.text("", { doc: "The ramp road's name." }),
  kind: pw.text("off-ramp", { doc: "off-ramp or on-ramp." }),
  side: pw.text("right", { doc: "Which side of the main road." }),
  main_from: pw.float(0, { unit: "m", doc: "Where along the main road the slip starts." }),
  main_to: pw.float(0, { unit: "m", doc: "Where along the main road it ends." }),
  mouth: pw.float(0, { unit: "m", doc: "Where along the main road the ramp meets the full-width lane." }),
});

const SLIP_KINDS = ["off-ramp", "on-ramp"];
// How wide a taper's thin end is beyond the main road's edge (it starts inside the main road's deck). Small, so
// its shoulder and bank start on the main road's and grow out of them: 0.6 left a square step there.
const THIN = 0.05;
// How far a slip's ground cut runs on past the ramp mouth, so it overlaps the ramp road's own cut.
const MOUTH_CUT = 6;
const SIDES = ["right", "left"];

// A curve's points carried through a matrix (twelve numbers, as object.refs gives), into the builder's space.
function throughMatrix(curve, m) {
  const at = (p) => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]];
  const dir = (v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
  return {
    closed: curve.closed,
    points: curve.points.map((q) => ({ position: at(q.position), handle_in: dir(q.handle_in || [0, 0, 0]), handle_out: dir(q.handle_out || [0, 0, 0]) })),
  };
}

// The taper's cross-section on the right of the path, `w` metres wide beyond the main road's edge `e`:
// a deck strip from just inside the main road's deck out to e + w, then a verge a step lower and a bank
// down into the ground, as a road's own section. The bank runs `deep` metres down (at least the profile's
// depth) and the bottom lies no higher than `bottom`, when given. Answers the outline and each band's role.
function taperSection(p, e, w, mirror, natural, deep, bottom) {
  if (natural) return taperNatural(p, e, w, mirror, deep, bottom);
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
// e + w, then the same edge strip, rolled shoulder and bank as the road's own.
function taperNatural(p, e, w, mirror, deep, bottom) {
  const n = p.natural, cf = n.crossfall, depth = deep > n.depth ? deep : n.depth;
  const floor = Math.min(bottom === undefined ? Infinity : bottom, -depth);
  const yAt = (x) => DECK_Y - x * cf;
  const inner = e - 0.3, out = e + w;
  const sh = shoulderOut(n, out, yAt(out), cf, depth);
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
function taperToe(p, e, w, natural, t) {
  if (!natural) return e + w + p.verge + Math.max(t, p.depth) * p.slope;
  const n = p.natural, out = e + w;
  const sh = shoulderOut(n, out, DECK_Y - out * n.crossfall, n.crossfall, Math.max(t, n.depth));
  return sh[sh.length - 1][0];
}

// A widening lane's sections (a slip's taper, a turn lane) at its `points`, each `widths[i]` wide, the bank
// reaching the ground: the points' sections are replaced. One bottom for them all, the lowest.
function reachTaper(ground, points, p, e, widths, mirror, natural) {
  const frames = pointFrames(points), sign = mirror ? -1 : 1;
  const { deep, low } = fitBanks(ground, frames, [(i, t) => sign * taperToe(p, e, widths[i], natural, t)], natural ? p.natural.depth : p.depth, false);
  points.forEach((q, i) => { q.section = taperSection(p, e, widths[i], mirror, natural, deep[i][0], low).outline; });
}

// A taper's cutting: under the taper's top surface by CUT_BELOW from inside the main road's deck out to
// the end of its shoulder, then up the cutting side to CUT_H. Same number of points at every width, so
// it lofts with the taper.
function taperCut(p, e, w, mirror, natural) {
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

function buildSlip(slip, object) {
  const main = object.refs && object.refs.main;
  if (!main || !main.components.curve || !main.components.road) return [];
  const kind = pick(slip.kind, SLIP_KINDS), side = pick(slip.side, SIDES);
  const mp = profileOf(main.components.road.profile);
  const nat = isNatural(main.components.road);
  const ramp = object.refs && object.refs.ramp;
  const rp = profileOf(ramp && ramp.components.road ? ramp.components.road.profile : "slip road");
  const curve = throughMatrix(main.components.curve, main.matrix);
  const m = measure(curve);
  const e = mp.deck + mp.kerb, width = 2 * rp.deck;
  // The taper's outer shoulder is the ramp's: the lane it adds is the ramp's lane, and the ramp ends against it
  // at the mouth. With the main road's own (a freeway's 1 m edge strip and 2 m roll against a slip road's 0.3 m
  // and 1.2 m) the taper's tarmac strip stood over the ramp's grass there, and the blend rounded it into a lump
  // under the edge line. The deck keeps the main road's cross-slope. Without a natural ramp road, the main road's.
  const tp = ramp && ramp.components.road && isNatural(ramp.components.road) && nat
    ? Object.assign({}, mp, { natural: Object.assign({}, rp.natural, { crossfall: mp.natural.crossfall }) })
    : mp;
  // Off-ramp: thin end at `at`, widening to full over the taper, then full to the mouth.
  // On-ramp: the mouth at `at`, full along the parallel, then narrowing to nothing.
  // Braynard drives on the right (Joe, 2026-11-22): on the main road's right its traffic runs along the
  // curve, on its left against it, so a slip on the left is laid back along the curve from `at`.
  const t = Math.max(1, slip.taper), par = Math.max(0, slip.parallel);
  const travel = pick(slip.side, SIDES) === "left" ? -1 : 1;
  const at = Math.max(0, Math.min(m.total, slip.at));
  const from = travel > 0 ? at : Math.max(0, at - t - par), to = travel > 0 ? Math.min(m.total, at + t + par) : at;
  if (to - from < 1) return [];
  const stations = travel > 0
    ? (kind === "off-ramp" ? [[from, THIN], [from + t, width], [to, width]] : [[from, width], [from + par, width], [to, THIN]])
    : (kind === "off-ramp" ? [[from, width], [to - t, width], [to, THIN]] : [[from, THIN], [to - par, width], [to, width]]);
  const mirror = side === "left";
  // Over a Height Map the taper's bank reaches the ground, with a section at least every REACH_EVERY metres.
  const reach = groundOf(object);
  // The taper's curve: the main road's curve cut at each station, so every station is a curve point
  // carrying its own section.
  const points = [];
  for (let k = 0; k + 1 < stations.length; k++) {
    const [d0, w0] = stations[k], [d1] = stations[k + 1];
    if (d1 - d0 < 0.01) continue;
    const pts = reach ? finer(piece(m, d0, d1), REACH_EVERY) : piece(m, d0, d1);
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    else { pts[0].section = taperSection(tp, e, w0, mirror, nat).outline; pts[0]._w = w0; }
    pts[pts.length - 1].section = taperSection(tp, e, stations[k + 1][1], mirror, nat).outline;
    pts[pts.length - 1]._w = stations[k + 1][1];
    // Points inside a stretch (where the main curve has a point of its own) take the width they fall at.
    for (let i = 0; i + 1 < pts.length; i++) {
      if (pts[i].section) continue;
      const along = nearestAlong(m, pts[i].position, d0, d1);
      const f = (along - d0) / (d1 - d0);
      pts[i]._w = w0 + (stations[k + 1][1] - w0) * f;
      pts[i].section = taperSection(tp, e, pts[i]._w, mirror, nat).outline;
    }
    for (const q of pts) points.push(q);
  }
  if (reach) reachTaper(reach, points, tp, e, points.map((q) => q._w), mirror, nat);
  const { outline, roles } = taperSection(tp, e, width, mirror, nat);
  const faces = {};
  roles.forEach((role, i) => {
    if (role === "grass") faces["band " + (i + 1)] = GRASS;
    else if (role === "kerb") faces["band " + (i + 1)] = KERB;
  });
  faces["start"] = faces["end"] = GRASS;
  const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
  const blend = slip.blend >= 0 ? slip.blend : main.components.road.blend != null ? main.components.road.blend : 1.5;
  const interval = main.components.road.interval > 0 ? main.components.road.interval : 2;
  const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval, faces, blend };
  if (ground) shape[JOINS] = ground;
  // The ramp mouth: the middle of the full-width lane where the ramp road meets it.
  const mouthAt = (kind === "off-ramp") === (travel > 0) ? to : from;
  const sgn = mirror ? -1 : 1;
  const path = pw.curve.path(curve);
  // On a crowned (natural) main road the lane is lower out at its edge by the crossfall: the ramp meets
  // it there.
  const fall = nat ? (e + width / 2) * mp.natural.crossfall : 0;
  const mouth = path.offset(mouthAt, sgn * (e + width / 2), -fall);
  const r3d = (v) => Math.round(v * 1000) / 1000;
  const widths = points.map((q) => q._w);
  for (const q of points) delete q._w;
  // Where the main road cuts the ground, so does the taper, widening with it.
  const terrain = object.refs && object.refs.terrain ? object.refs.terrain.id : null;
  const cutKids = [];
  if (terrain) {
    // The cut runs on MOUTH_CUT metres past the mouth at full width, back along the main road. Ending square at
    // the mouth, as the ramp's own cut does, it left a sliver of ground standing between the two (the main road
    // and the ramp meet at a slight angle), and the ramp's blend pulled its deck up over it: a tarmac hump and a
    // hooked edge line just before the mouth on Home Farm's On-ramp.
    // Only with a ramp road: without one, nothing meets the mouth and the cut would notch the ground past it.
    const mouthStart = (kind === "off-ramp") !== (travel > 0);   // the mouth is the taper's start
    const over = ramp && ramp.components.curve ? MOUTH_CUT : 0;
    const c0 = mouthStart ? Math.max(0, from - over) : from, c1 = mouthStart ? to : Math.min(m.total, to + over);
    const wAt = (d) => {
      if (d <= stations[0][0]) return stations[0][1];
      for (let k = 0; k + 1 < stations.length; k++) {
        const [a, wa] = stations[k], [b, wb] = stations[k + 1];
        if (d <= b) return b - a > 0.01 ? wa + (wb - wa) * (d - a) / (b - a) : wb;
      }
      return stations[stations.length - 1][1];
    };
    const cutPts = [];
    for (let a = c0; a < c1 - 0.01; a += 6) {
      const pts = piece(m, a, Math.min(c1, a + 6));
      if (cutPts.length) { cutPts[cutPts.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
      for (const q of pts) cutPts.push({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out, section: taperCut(tp, e, wAt(nearestAlong(m, q.position, c0, c1)), mirror, nat) });
    }
    cutKids.push({
      name: "clear",
      components: {
        world_shape: { shape: "Sweep", operation: "Subtract", outline: taperCut(tp, e, width, mirror, nat), follow: "Upright", rings: "Square", interval: 1, cuts: terrain, blend: CUT_BLEND },
        curve: { closed: false, points: cutPts },
      },
    });
  }
  const tilt = rampTilt(object, main, mp, kind, Math.max(0, from - 200), Math.min(m.total, to + 50));
  return cutKids.concat(tilt ? [tilt] : [], [
    {
      name: "taper",
      components: {
        world_shape: shape, curve: { closed: false, points }, material: { asset: mp.material },
        // Its edge line and the chevrons at its thin end (materials/road_deck.material.wgsl, role 3), in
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
          main: main.name, ramp: ramp ? ramp.name : "", kind, side,
          main_from: r3d(from), main_to: r3d(to), mouth: r3d(mouthAt),
        },
      },
    },
  ]);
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
function rampTilt(object, main, mp, kind, w0, w1) {
  const ramp = object.refs && object.refs.ramp;
  if (!ramp || !ramp.components.curve || !ramp.components.road) return null;
  const rp = profileOf(ramp.components.road.profile);
  const rnat = isNatural(ramp.components.road);
  const rc = throughMatrix(ramp.components.curve, ramp.matrix);
  const rm = measure(rc), rpath = pw.curve.path(rc);
  const run = Math.min(TILT_RUN, rm.total - 1);
  if (run < 5) return null;
  // An on-ramp's curve ends at the mouth; an off-ramp's starts there.
  const atEnd = kind === "on-ramp";
  const d0 = atEnd ? rm.total - run : 0, d1 = atEnd ? rm.total : run;
  const mpath = pw.curve.path(throughMatrix(main.components.curve, main.matrix));
  const chain = topChain(mp, isNatural(main.components.road));
  // The main road's top surface `x` metres from its middle, above its curve; null beyond its shoulder.
  const surf = (x) => {
    x = Math.abs(x);
    for (let i = 0; i + 1 < chain.length; i++) {
      const [a, ya] = chain[i], [b, yb] = chain[i + 1];
      if (x >= a && x <= b) return b - a > 1e-6 ? ya + (yb - ya) * (x - a) / (b - a) : Math.max(ya, yb);
    }
    return null;
  };
  // The main road's surface height under a point (world, in the slip's space), or null. The main road is
  // sampled once a metre over the window, and each point searches those samples (a builder has a time
  // budget, and walking the curve for every point ran out of it).
  const samples = [];
  for (let d = w0; d <= w1; d += 1) {
    const f = mpath.at(d);
    samples.push([f.position[0], f.position[1], f.position[2], f.right[0], f.right[2]]);
  }
  const mainAt = (q) => {
    let k = 0, bd = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const e = (samples[i][0] - q[0]) ** 2 + (samples[i][2] - q[2]) ** 2;
      if (e < bd) { bd = e; k = i; }
    }
    // Between the nearest sample and its better neighbour, where q's foot falls.
    const j = k + 1 < samples.length && (k === 0 || (samples[k + 1][0] - q[0]) ** 2 + (samples[k + 1][2] - q[2]) ** 2 < (samples[k - 1][0] - q[0]) ** 2 + (samples[k - 1][2] - q[2]) ** 2) ? k + 1 : k - 1;
    const a = samples[Math.min(k, j)], b = samples[Math.max(k, j)];
    const ux = b[0] - a[0], uz = b[2] - a[2], ll = ux * ux + uz * uz;
    const t = ll > 1e-9 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * ux + (q[2] - a[2]) * uz) / ll)) : 0;
    const P = [a[0] + ux * t, a[1] + (b[1] - a[1]) * t, a[2] + uz * t];
    const across = (q[0] - P[0]) * (a[3] + (b[3] - a[3]) * t) + (q[2] - P[2]) * (a[4] + (b[4] - a[4]) * t);
    const y = surf(across);
    return y === null ? null : P[1] + y;
  };
  const hw = rp.deck + rp.kerb, cf = rnat ? rp.natural.crossfall : 0;
  const edgeY = DECK_Y - hw * cf;
  // A section every TILT_STEP metres: the curve cut there, as the slip's taper is.
  const points = [];
  for (let a = d0; a < d1 - 0.01; a += TILT_STEP) {
    const pts = piece(rm, a, Math.min(d1, a + TILT_STEP));
    if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
    for (const q of pts) points.push(q);
  }
  let raised = 0;
  points.forEach((q) => {
    const along = nearestAlong(rm, q.position, d0, d1);
    const f = rpath.at(along);
    const lift = (side) => {
      const at = rpath.offset(along, side * hw, 0);
      const y = mainAt(at);
      return y === null ? null : y - f.position[1];
    };
    const left = lift(-1), right = lift(1);
    // The side the main road is on: the edge whose surface it reaches (the higher, if both).
    const near = left === null ? (right === null ? 0 : 1) : right === null ? -1 : (left >= right ? -1 : 1);
    const want = near < 0 ? left : near > 0 ? right : null;
    // No easing: where the main road's surface isn't under the edge, or is below it, the raise is nothing.
    const up = want === null ? 0 : Math.min(TILT_MAX, Math.max(0, want - edgeY));
    raised = Math.max(raised, up);
    const yl = edgeY + (near < 0 ? up : 0), yr = edgeY + (near > 0 ? up : 0);
    const mid = Math.max(DECK_Y, (yl + yr) / 2);
    const r = (v) => Math.round(v * 1000) / 1000;
    q.section = [[-hw, -0.3], [hw, -0.3], [hw, r(yr + TILT_UP)], [0, r(mid + TILT_UP)], [-hw, r(yl + TILT_UP)]];
  });
  if (raised < 0.005) return null;
  const faces = { "band 1": GRASS, "band 2": GRASS, "band 5": GRASS };
  const blend = ramp.components.road.blend != null ? ramp.components.road.blend : 1.5;
  const interval = ramp.components.road.interval > 0 ? ramp.components.road.interval : 2;
  const shape = { shape: "Sweep", outline: points[points.length - 1].section, follow: "Upright", rings: "Square", interval, faces, blend };
  const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
  if (ground) shape[JOINS] = ground;
  return { name: "ramp tilt", components: { world_shape: shape, curve: { closed: false, points }, material: { asset: rp.material } } };
}

// How far along a measured curve the point nearest `q` is, between d0 and d1.
function nearestAlong(m, q, d0, d1) {
  const path = { at: (d) => { const [i, u] = locate(m, d); return bezier(m.spans[i], u); } };
  let best = d0, bestD = Infinity;
  for (let d = d0; d <= d1; d += 0.5) {
    const p = path.at(d), e = Math.hypot(p[0] - q[0], p[2] - q[2]);
    if (e < bestD) { bestD = e; best = d; }
  }
  return best;
}

// ---- Approaches: turn lanes ----------------------------------------------------------------------
// An `approach` sets one arm of a junction apart (Design, "Junction control, turn lanes and crossings").
// For now it adds turn lanes: the arm widens on the turning side over `taper` metres, then runs a full
// lane wide for `length` metres up to the mouth. The approach builds that lane along the road's own
// curve (the slip's widening Sweep); the junction, naming the approach in approach_1…, widens its pad
// at that mouth so the lane runs on into it. Sides are as the traffic coming in sees them.
pw.defineComponent("approach", {
  junction: pw.object({ doc: "The junction this arm belongs to. Name this approach on the junction too (approach_1…)." }),
  road: pw.object({ doc: "The arm's road." }),
  dir: pw.oneOf("in", "out", { doc: "Which of the road's arms at the junction: in where going forward along the road enters it, out where it leaves." }),
  turn: pw.oneOf("none", "left", "right", "both", { doc: "Turn lanes: on the incoming traffic's left, right or both sides." }),
  length: pw.float(40, { unit: "m", range: [5, 200], doc: "How long the full-width turn lane runs before the mouth." }),
  taper: pw.float(20, { unit: "m", range: [5, 200], doc: "How long it takes to widen to full width." }),
  ground: pw.object({ doc: "The ground's group, as the roads' ground." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map), as the road's terrain: the turn lanes' banks reach it." }),
}, {
  build(approach, object) {
    return lean(buildApproach(approach, object));
  },
});

function buildApproach(approach, object) {
  const j = object.refs && object.refs.junction, road = object.refs && object.refs.road;
  if (!j || !j.components.junction || !road || !road.components.curve) return [];
  const turn = pick(approach.turn, TURNS);
  if (turn === "none") return [];
  const dir = pick(approach.dir, ["in", "out"]);
  const p = profileOf(road.components.road ? road.components.road.profile : "two-lane");
  const nat = isNatural(road.components.road);
  const curve = throughMatrix(road.components.curve, road.matrix);
  const m = measure(curve);
  const path = pw.curve.path(curve);
  const centre = [j.matrix[9], j.matrix[10], j.matrix[11]];
  const gaps = within(path, centre, mouthOf(j.components.junction));
  if (!gaps.length) return [];
  // The mouth this arm reaches: the gap's start for an incoming arm, its end for an outgoing one.
  const g = gaps[0];
  const dm = dir === "in" ? g[0] : g[1];
  if ((dir === "in" && dm <= 0.01) || (dir === "out" && dm >= m.total - 0.01)) return [];
  const e = p.deck + p.kerb, w = p.deck, len = approach.length, tap = approach.taper;
  // Stations along the road, from far to the mouth (and 0.5 m on into the pad).
  const stations = dir === "in"
    ? [[dm - len - tap, THIN], [dm - len, w], [dm + OVERLAP, w]]
    : [[dm - OVERLAP, w], [dm + len, w], [dm + len + tap, THIN]];
  for (const st of stations) st[0] = Math.max(0, Math.min(m.total, st[0]));
  // Incoming traffic drives forward along the road on an "in" arm, backward on an "out" arm; its left
  // is the road's left (−across) on "in", the road's right on "out".
  // Braynard drives on the right (Joe, 2026-11-22). A right-turn lane is built on the traffic's right edge,
  // outside the road; a left-turn lane opens in the road's middle (the pocket, below).
  const sides = [];
  const pocket = turn === "left" || turn === "both";
  if (turn === "right" || turn === "both") sides.push(dir === "in" ? "right" : "left");
  const ground = object.refs && object.refs.ground ? object.refs.ground.id : null;
  // Over a Height Map the lanes' banks reach the ground, with a section at least every REACH_EVERY metres.
  const reach = groundOf(object);
  const pieceOf = (d0, d1) => (reach ? finer(piece(m, d0, d1), REACH_EVERY) : piece(m, d0, d1));
  const blend = road.components.road && road.components.road.blend != null ? road.components.road.blend : 1.5;
  // The line across the turn lane and its arrows (materials/road_deck.material.wgsl, role 4), in the
  // road's u from the lane's start: traffic drives along +u on an "in" arm, -u on an "out" arm.
  const dirSign = dir === "in" ? 1 : -1;
  const uLine = dir === "in" ? dm - STOP_OUT - stations[0][0] : dm + STOP_OUT - stations[0][0];
  const code = RULE_CODES[ruleFor(j, road.id)] || 0;
  const marks0 = (MARKS[profileName(road.components.road ? road.components.road.profile : "two-lane")] || MARKS["two-lane"])[0];
  const barFrom = Math.min(marks0[0] + marks0[2], e);
  // With a pocket the road is half a lane wider each side, so a right-turn lane starts that much further out.
  const shift = pocket ? w / 2 : 0;
  const out = sides.map((side) => {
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
    const points = [];
    for (let k = 0; k + 1 < stations.length; k++) {
      const [d0, w0] = stations[k], [d1, w1] = stations[k + 1];
      if (d1 - d0 < 0.01) continue;
      const pts = pieceOf(d0, d1);
      if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
      else pts[0]._w = w0;
      pts[pts.length - 1]._w = w1;
      for (let i = 0; i + 1 < pts.length; i++) {
        if (pts[i]._w !== undefined) continue;
        const f = (nearestAlong(m, pts[i].position, d0, d1) - d0) / (d1 - d0);
        pts[i]._w = w0 + (w1 - w0) * f;
      }
      for (const q of pts) points.push(q);
    }
    const widths = points.map((q) => q._w);
    for (const q of points) delete q._w;
    if (reach) reachTaper(reach, points, p, e + shift, widths, mirror, nat);
    else points.forEach((q, i) => { q.section = taperSection(p, e + shift, widths[i], mirror, nat).outline; });
    const { outline, roles } = taperSection(p, e + shift, w, mirror, nat);
    const faces = {};
    roles.forEach((role, i) => {
      if (role === "grass") faces["band " + (i + 1)] = GRASS;
      else if (role === "kerb") faces["band " + (i + 1)] = KERB;
    });
    faces["start"] = faces["end"] = GRASS;
    // The end at the mouth is inside the pad: tarmac, so no grass shows where the blend rounds the joint.
    delete faces[dir === "in" ? "end" : "start"];
    const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval: 1, faces, blend };
    if (ground) shape[JOINS] = ground;
    return { name: "turn lane " + side, components: { world_shape: shape, curve: { closed: false, points }, material: { asset: p.material }, material_values: marks } };
  });
  if (pocket) {
    // The left-turn pocket: the whole road laid again over the approach, a centimetre up, widening by half
    // a lane each side over the taper and full to the mouth, with its own markings (role 5): the double
    // yellow moves left round the turn lane, a white line opens on its right, arrows, and the stop bar
    // across every approach lane. Level over the last EASE metres, as the road is.
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const half = w / 2;
    const st = dir === "in"
      ? [[dm - len - tap, 0, false], [dm - len, half, false], [dm - EASE, half, false], [dm + OVERLAP, half, true]]
      : [[dm - OVERLAP, half, true], [dm + EASE, half, false], [dm + len, half, false], [dm + len + tap, 0, false]];
    for (const q of st) q[0] = Math.max(0, Math.min(m.total, q[0]));
    // The road `wide` (the profile widened), a centimetre up; with `fit` (over a Height Map) its banks fitted.
    const wideOf = (ex) => Object.assign({}, p, { deck: p.deck + ex });
    const secOf = (wide, level, fit) => {
      const sec = fit ? roadSection(wide, nat, level, fit) : nat ? naturalSection(wide, level) : section(wide, false);
      return { outline: sec.outline.map(([a, b]) => [a, Math.round((b + 0.01) * 1000) / 1000]), faces: sec.faces };
    };
    const points = [];
    for (let k = 0; k + 1 < st.length; k++) {
      const [d0, x0, l0] = st[k], [d1, x1, l1] = st[k + 1];
      if (d1 - d0 < 0.01) continue;
      const pts = pieceOf(d0, d1);
      if (points.length) { points[points.length - 1].handle_out = pts[0].handle_out; pts.shift(); }
      else { pts[0]._ex = x0; pts[0]._lvl = l0 && EASE_LOFT; }
      pts[pts.length - 1]._ex = x1;
      pts[pts.length - 1]._lvl = l1 && EASE_LOFT;
      for (let i = 0; i + 1 < pts.length; i++) {
        if (pts[i]._ex !== undefined) continue;
        const f = (nearestAlong(m, pts[i].position, d0, d1) - d0) / (d1 - d0);
        pts[i]._ex = x0 + (x1 - x0) * f;
        pts[i]._lvl = false;
      }
      for (const q of pts) points.push(q);
    }
    // One widened profile per point, so roadToe's kept shoulder ends serve every question about it.
    const wides = points.map((q) => wideOf(q._ex)), lvls = points.map((q) => nat && q._lvl);
    for (const q of points) { delete q._ex; delete q._lvl; }
    // Over a Height Map its banks reach the ground as the road's do, at every point, and its shared outline
    // and faces are of the fitted shape, as its points' sections are.
    const shared = reach ? { left: 0, right: 0, bottom: Infinity } : undefined;
    if (reach) {
      const toe = (i, t) => roadToe(wides[i], nat, lvls[i], t);
      const { deep, low } = fitBanks(reach, pointFrames(points), [(i, t) => -toe(i, t), toe], nat ? p.natural.depth : p.depth, false);
      points.forEach((q, i) => { q.section = secOf(wides[i], lvls[i], { left: deep[i][0], right: deep[i][1], bottom: low }).outline; });
    } else points.forEach((q, i) => { q.section = secOf(wides[i], lvls[i]).outline; });
    if (points.length >= 2) {
      const { outline: own, faces } = secOf(wideOf(half), false, shared);
      // With a fit, its shared outline is its first point's (every point carries one of the fitted shape).
      const outline = reach ? points[0].section : own;
      delete faces.start; delete faces.end;           // its ends sit on the road and in the pad: tarmac
      const shape = { shape: "Sweep", outline, follow: "Upright", rings: "Square", interval: 1, faces, blend };
      if (ground) shape[JOINS] = ground;
      const u0 = st[0][0];
      const laneW = marks0[0];
      out.push({
        name: "turn pocket",
        components: {
          world_shape: shape, curve: { closed: false, points }, material: { asset: p.material },
          material_values: {
            role: 5,
            // [u where it is thin, u where it is full, half a lane, 0]: half a lane wider each side from full on.
            pocket: dir === "in" ? [0, r3(st[1][0] - u0), r3(half), 0] : [r3(st[3][0] - u0), r3(st[2][0] - u0), r3(half), 0],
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
