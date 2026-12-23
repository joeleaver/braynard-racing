// How a road is cut into spans between its bridges and junctions.
// A helper, not a component file.
import { SHORTEST, spanCuts } from "../../systems/curves";

export const EASE_INTERVAL = 1;
// How far a natural road's embankment runs on in under a bridge at each end, sinking by its depth + 2 m
// (1 in 2), so the bank slopes away into the ground with no square end face.
export const ABUTMENT = 8;
// How far below the deck the tail's top starts under the bridge.
export const ABUT_BELOW = 0.15;
// How deep a natural road's banks run near a bridge. The profiles' own depth (2 m) left the bank's toe
// standing in the air where a road rides up onto a bridge (the Lane's approach stands 6 m up), its square
// ends a sawtooth every interval. With no Height Map to fit it to, the bank
// deepens where fills are: FILL_DEPTH at a bridge's end, easing back to the profile's depth over FILL_RUN
// metres. Where the ground is higher the extra bank is hidden in it.
export const FILL_DEPTH = 6;
export const FILL_RUN = 80;
// Where the spans of a road (measured, `m`) start and end, in metres along: about `aim` apart, each at a point of its
// curve (`spanCuts`), so that moving one point leaves the joints further on where they are; where no point is near, a
// whole number of `repeat` from the last joint. The bridge (rounded out to the repeat) is one span, and the
// gaps where the road passes through a junction are left empty, so a joint never lands in a junction.
// A stretch of road too short to be a piece beside the bridge is the bridge's; between two junctions, or at the road's
// end, it stays one, since nothing else can fill it.
// Answers the stretches as { d0, d1, kind }, kind "road", "bridge" or "gap".
export function piecesOf(m, aim, repeat, bridge, gaps) {
  const total = m.total;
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
  merged.forEach((s, i) => {
    if (s.kind !== "bridge") return;
    const from = i ? merged[i - 1].d1 : 0, to = i + 1 < merged.length ? merged[i + 1].d0 : total;
    if (s.d0 - from < SHORTEST) s.d0 = from;
    if (to - s.d1 < SHORTEST) s.d1 = to;
  });
  const pieces = [];
  const road = (a, b) => {
    if (b - a < 0.05) return;
    const cuts = spanCuts(m, a, b, step);
    for (let k = 1; k < cuts.length; k++) pieces.push({ d0: cuts[k - 1], d1: cuts[k], kind: "road" });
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
