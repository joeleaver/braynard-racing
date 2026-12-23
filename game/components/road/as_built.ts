// The road as it is built, for everything that follows one: the road itself and its turn lanes, slips and their
// gores, junction signs, a road's own signs and the fill between two roads. A road's stored curve is the author's;
// near each junction it names, the road is laid off that curve, eased onto the junction's table
// (junction_table.ts). Whatever follows a road takes it from here and never reads the stored curve, so it cannot
// stand off the road, however close the junctions are.
//
// A builder sees only the objects its own object names and those that name it, not the ones those name. So
// a road's junctions are looked for among both, by the ids the road gives, and one that isn't there is said
// plainly: guessing would leave the follower off the road. (With the refs of a ref, Playweft could find them all here
// and no follower would have to name them.)
import { throughMatrix } from "../../systems/curves";
import { groundOf } from "./ground_fit";
import { easeAt, easedCurve, joinOf } from "./junction_table";
import { JUNCTION_FIELDS, bridgeOf, mouthOf, profileOf } from "./profiles";

const HERE = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

// The object with this id among those `object`'s builder sees (itself, the ones it names, the ones naming it), or null.
function seen(object, id) {
  if (object.id === id) return { id, name: object.name, components: object.components, matrix: HERE };
  return Object.values(object.refs || {}).find((r) => r && r.id === id) || (object.backRefs || []).find((r) => r.id === id) || null;
}

// The junctions `road` names, as `object`'s builder sees them. The road's own builder passes over one that is gone;
// anything else can't tell gone from not named, and says so through `how` (the field, the road's name → a sentence).
function junctionsOf(object, road, how) {
  const own = road.components.road || {}, out = [];
  for (const field of JUNCTION_FIELDS) {
    const id = own[field];
    if (!id || out.some((j) => j.id === id)) continue;
    const j = seen(object, id);
    if (!j && how) throw new Error(how(field, road.name));
    if (j && j.components.junction) out.push(j);
  }
  return out;
}

// `road` (an object with a road and a curve, its matrix into `object`'s space; none for the road's own builder) as it
// is built: `curve`, eased; its measure `m` and `path`; `mouths` (for easeAt); `gaps`, the stretches inside its
// junctions, as [from, to, the junction's name, its id]; and its `bridge`. `terrain` is the id of the Height Map the
// caller names, which must be the road's where it meets a junction, or the two would work out different tables.
export function roadAsBuilt(object, road, terrain, how) {
  const own = road.components.road || {};
  const joined = junctionsOf(object, road, how), ground = groundOf(object);
  if (joined.length && (own.terrain || "") !== (terrain || "")) throw new Error(own.terrain ? "\"" + road.name + "\" meets a junction over its Height Map: name the same one as the terrain here." : "\"" + road.name + "\" is laid over no Height Map: clear the terrain here, or name it on the road too.");
  const raw = road.matrix ? throughMatrix(road.components.curve, road.matrix) : road.components.curve;
  const bridge = bridgeOf(own, profileOf(own.profile).repeat);
  const { curve, m, mouths, gaps } = easedCurve(raw, joined.map((j) => joinOf(ground, own.terrain, j, mouthOf(j.components.junction))), bridge);
  return { name: road.name, curve, m, path: pw.curve.path(curve), mouths, gaps, bridge };
}

// What a card with junction_1… fields of its own says when the road meets a junction it doesn't name.
export const nameItHere = (what) => (field, road) => "\"" + road + "\" meets another junction, its " + field + ", which this " + what + " can't see: name that junction here too (junction_1…), or clear it on the road if it is gone.";

// Those fields, for a card that follows `what`.
const FOLLOWED = ["junction_1", "junction_2", "junction_3", "junction_4", "junction_5", "junction_6", "junction_7", "junction_8"];
export function followedFields(doc) {
  return Object.fromEntries(FOLLOWED.map((f) => [f, pw.object({ group: "Junctions", doc })]));
}

// Where something `out` metres to the right of the road stands at `d` metres along: on the road's plane there, which
// leans across as it reaches a junction. Answers the place and the road's frame.
export function besideRoad(built, d, out) {
  const f = built.path.at(d), q = f.position, flat = Math.hypot(f.right[0], f.right[2]) || 1;
  return { f, at: [q[0] + f.right[0] / flat * out, q[1] + easeAt(built.mouths, f).lean * out, q[2] + f.right[2] / flat * out] };
}

// A stretch of something laid along a road, from `a` to `b` metres, that would run into a junction, where no road is.
export function offMouths(built, a, b, what) {
  const g = built.gaps.find((q) => a < q[1] - 0.01 && b > q[0] + 0.01);
  if (g) throw new Error(what + " runs along \"" + built.name + "\" from " + a.toFixed(0) + " m to " + b.toFixed(0) + " m, into \"" + g[2] + "\", which takes " + g[0].toFixed(0) + " m to " + g[1].toFixed(0) + " m: move one of them.");
}
