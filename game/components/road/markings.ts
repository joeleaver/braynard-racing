// What a road's and a junction's paint needs to know: lines, arrows, stops and who gives way.
// A helper, not a component file.
import { add, within } from "../../systems/curves";
import { MARKS, mouthOf, pick } from "./profiles";

// How far before a junction's line the centre line turns to long warning dashes.
const WARN = 30;
// How far a splitter island's hatching runs on from its point.
const NOSE = 10;
export const RULE_CODES = { "give way": 1, stop: 2, lights: 3 };

// A road's rule where it meets a junction, as the junction's rulesOf gives it, worked out from the
// junction alone: its control, and whether this road is one of its priority roads (the build's own
// object.id, Playweft 4be3a3c0 on). Without an id (an older engine) a road at a junction that names a
// priority road can't tell whether it is that road, and draws no line ("priority").
export function ruleFor(j, roadId) {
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
export function linesOn(mouths, d0, d1) {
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
export function sideMarksOf(object, path, total) {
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
      // As turn_lanes.ts puts the turn lane's arrows: 12 and 24 m back from its line.
      const dir = dirIn ? 1 : -1, line = dirIn ? g[0] - STOP_OUT : g[1] + STOP_OUT;
      aheads.push([line - dir * 12, line - dir * 24, dir]);
    }
  }
  return { gaps, aheads };
}

// A span's material values with the side marks that fall on it, in its own u.
export function marksOn(v, marks, d0, d1) {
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

// A pad's material values (materials/road_deck.material.wgsl, role 1 or 2): its mouths in its own space,
// and the priority road's way through, or a roundabout's ring.
export function padMarks(arms, rules, pad, round, junction) {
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

// The stop line stands this far out along each arm from its mouth, on the road's own deck.
export const STOP_OUT = 1.0;

export const TURNS = ["none", "left", "right", "both"];
// Each arm's rule and signal group, from the junction's control and its priority roads.
const CONTROLS = ["priority", "stop", "all-way stop", "lights", "roundabout"];
export const controlOf = (junction) => (typeof junction.control === "number" ? CONTROLS[junction.control] : junction.control) || "priority";
export const SLIP_KINDS = ["off-ramp", "on-ramp"];
export const SIDES = ["right", "left"];
