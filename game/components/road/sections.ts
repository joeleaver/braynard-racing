// The outlines swept along a road: decks, beds, banks and the clears that cut the ground above them.
// A helper, not a component file.
import { BRIDGE, DECK_Y, GRASS, KERB, LIP, PARAPET, VERGE_STEP, crossfallAt } from "./profiles";

// Cuttings: where the ground stands above a road, the road clears it. Each span carries a Subtract,
// which the place's Roads layer applies to the layers below before the roads melt in; it removes
// everything above the road's top surface (CUT_BELOW under it, which the road fills again) out to its
// shoulders, then rises in cutting sides CUT_SLOPE across per metre up, to CUT_H above the road.
export const CUT_H = 6;
export const CUT_SLOPE = 1.5;
export const CUT_BELOW = 0.08;
// The cross-section, round the outline as a Sweep takes it, and the material on each band. `fit`, given
// only where the banks were fitted to a Height Map (fitBanks), is { left, right, bottom }: each bank runs
// that many metres down (at least the profile's depth) to its own toe, a wall drops from each toe and the
// bottom lies flat half a metre below both toes (and below `bottom`), so a bank may reach the ground on its
// own side however deep the other is. Without it the section is the profile's own: banks p.depth deep
// and the bottom from toe to toe.
export function section(p, bridge, fit) {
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
export function shoulderOut(n, x0, y0, cf, depth) {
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

// How far out a road's bank toe stands at depth `t` (natural or stepped, `level` without its crossfall).
// The fit asks this thousands of times per road, so it is worked out from where the shoulder ends
// (kept per profile and level) as shoulderOut's last point would be, not by building the shoulder. The ends
// are kept per profile object (weakly, so a widened copy's go with it): ask with one object per shape.
const SHOULDER_ENDS = new WeakMap();
export function roadToe(p, natural, level, t) {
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

// A road's own section fitted to the ground (`fit`, as section's).
export function roadSection(p, natural, level, fit) {
  return natural ? naturalSection(p, level, undefined, fit) : section(p, false, fit);
}

// A road's two banks for fitBanks, `levels[i]` saying which frames are level (natural only).
export const roadBanks = (p, natural, levels) => [(i, t) => -roadToe(p, natural, levels[i], t), (i, t) => roadToe(p, natural, levels[i], t)];

// The whole natural cross-section: a crowned deck, edge strips, rolled shoulders and banks. `level`
// takes the crossfall away (where the road meets a junction). Same number of points either way. Its banks
// run `deep` metres down (at least the profile's depth), or, with `fit` (as section's: only where the banks
// were fitted to a Height Map), `fit.left` and `fit.right` to toes with walls under them and a flat bottom
// half a metre below both toes and below `fit.bottom`.
export function naturalSection(p, level, deep, fit) {
  const n = p.natural, cf = crossfallAt(n, level), y = DECK_Y;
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

// The road's top surface on the right, from its middle out to the end of its shoulder or verge; `level` takes the
// crossfall away, as a section's does.
export function topChain(p, natural, level) {
  if (p.bed) return bedTop(p, p.bed, level).map(([a, b]) => [a, b]);
  if (natural) {
    const n = p.natural, half = p.deck + p.kerb, cf = crossfallAt(n, level), yh = DECK_Y - half * cf;
    return [[0, DECK_Y], [half, yh]].concat(shoulderOut(n, half, yh, cf, n.depth).slice(0, 5).map(([a, b]) => [a, b]));
  }
  const edge = p.deck + p.kerb, vy = DECK_Y - VERGE_STEP;
  return [[0, DECK_Y], [edge, DECK_Y], [edge, vy], [edge + p.verge, vy]];
}

// The cutting's outline: under the road's top surface by CUT_BELOW from one shoulder to the other, then
// up the cutting sides to CUT_H.
export function cutSection(p, natural) {
  const right = topChain(p, natural);
  const left = right.slice(1).map(([a, b]) => [-a, b]).reverse();
  const chain = left.concat(right).map(([a, b]) => [a, b - CUT_BELOW]);
  const [xe, ye] = chain[chain.length - 1];
  const out = xe + (CUT_H - ye) * CUT_SLOPE;
  const outline = chain.concat([[out, CUT_H], [-out, CUT_H]]);
  return outline.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
}

// A bed's side, outward from its deck's edge at (x0, y0): the tarmac's edge strip, the lip and the dirt shoulder's
// rim. As shoulderOut: each point with the role of the segment leading to it.
export function bedOut(n, f, x0, y0, cf, level) {
  const x = x0 + n.edge, y = y0 - n.edge * cf, yl = y - LIP[1];
  return [[x, y, "edge"], [x + LIP[0], yl, "kerb"], [x + LIP[0] + f.shoulder, yl - f.shoulder * f.fall * (1 - Number(level || 0)), "kerb"]];
}
const FORM_FACES = { lip: KERB, shoulder: KERB, grass: GRASS };
// The bed's top on the right, crown outward: [x, y, the role of the part from this point to the next].
// `level`: the section a bed ends with at a junction's mouth (or a bridge's end), with no crossfall and no fall
// on its shoulder, so the bed meets the junction's flat formation flush from edge to rim. The loft eases both
// out over the bed's last EASE metres.
export function bedTop(p, f, level) {
  const cf = crossfallAt(p.natural, level), half = p.deck + p.kerb;
  const [edge, lip, rim] = bedOut(p.natural, f, half, DECK_Y - half * cf, cf, level);
  return [[0, DECK_Y, "deck"], [half, DECK_Y - half * cf, "edge"], [edge[0], edge[1], "lip"], [lip[0], lip[1], "shoulder"], [rim[0], rim[1], "grass"]];
}
// How far the bed's top reaches past its curve, to the rim.
export const bedReach = (p, f) => bedTop(p, f, false).pop()[0];
// The bed's whole outline, `bottom` metres below the curve: the bottom, up the right skirt, over the top, down the left.
export function bedSection(p, f, level, bottom) {
  const r = bedTop(p, f, level);
  const X = r[r.length - 1][0];
  const pts = [[-X, bottom, "grass"], [X, bottom, "grass"]];
  for (let i = r.length - 1; i >= 0; i--) pts.push([r[i][0], r[i][1], i > 0 ? r[i - 1][2] : "deck"]);
  for (let i = 1; i < r.length; i++) pts.push([-r[i][0], r[i][1], i < r.length - 1 ? r[i][2] : "grass"]);
  const faces = { start: GRASS, end: GRASS };
  pts.forEach((q, i) => { if (FORM_FACES[q[2]]) faces["band " + (i + 1)] = FORM_FACES[q[2]]; });
  return { outline: pts.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]), faces };
}
// A road's top from its left rim to its right, from its right half.
export const bothSides = (r) => r.slice(1).map(([a, b]) => [-a, b]).reverse().concat(r.map(([a, b]) => [a, b]));
