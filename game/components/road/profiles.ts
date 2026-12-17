// A road's cross-section as data, and the fields and constants the road modules share.
// A helper, not a component file.
// ---- Profiles, as data -------------------------------------------------------------------------
// deck: half its width; kerb: a flush strip beyond the deck, 0 for none; verge: flat grass beyond
// that; depth and slope: the bank from the verge down into the ground (metres down, and across per
// metre down). repeat: the deck material's dash period (metres): spans are cut at whole numbers of
// them where they can be, and each deck span tells its material where it starts along the road. span: how long a span is aimed at. material: the deck's material.
export const GRASS = "01M7401DG253AMVJXK6H82N33K";
export const KERB = "01M7TXFYTVTZPQ53CG8VXAMNFN";
export const PARAPET = "01M7TXFYWMQTG4T8QK8K89JRY2";
export const PLAIN = "01M7TXHM4N940498SBC5G8HKVR";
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
// Over this many metres before a junction's mouth a natural road's crossfall eases away, and over a Height Map its tilt
// eases onto the junction's table (easeAt), so it meets the junction's pad with no kink. A bed has a section every
// EASE_INTERVAL metres there.
export const EASE = 10;
// Whether those easing spans carry per-point sections (lofted). Off: they keep the crowned section, and
// the mouth meets the pad with the crown's small kink. A switch for testing the Rounded-build stall.
export const EASE_LOFT = true;
// The lip from a natural road's tarmac edge down onto its grass shoulder: across, down (metres). It
// must be steep: a gentle crease is rounded away by the melt and the tarmac-to-grass line comes out
// ragged at the mesh's resolution. Upright (2 mm over 6 cm), like the wall of a junction's slab, so the
// two run on as one edge where they meet.
export const LIP = [0.002, 0.06];
const PROFILE_NAMES = ["two-lane", "back lane", "slip road", "freeway"];
// A bridge's deck carries the same markings between parapets this wide and high, over a slab this deep.
export const BRIDGE = { parapet: 0.5, height: 1.0, under: 1.4 };
// The deck stands this far above its curve.
export const DECK_Y = 0.06;
// And the verges this far below the deck.
export const VERGE_STEP = 0.06;
export function profileName(value) {
  const name = typeof value === "number" ? PROFILE_NAMES[value] : value;
  return PROFILES[name] ? name : "two-lane";
}
export const profileOf = (value) => PROFILES[profileName(value)];
const SHOULDERS = ["natural", "stepped"];
export const isNatural = (road) => !!road && (typeof road.shoulders === "number" ? SHOULDERS[road.shoulders] : road.shoulders || "natural") === "natural";
export const JUNCTION_FIELDS = ["junction_1", "junction_2", "junction_3", "junction_4"];
// How far from a junction's centre the roads stop.
export const mouthOf = (junction) => (junction && junction.mouth > 0 ? junction.mouth : 12);

// How each profile's deck is marked, as its material says (assets "Road deck: …"), for carrying a
// priority road's lines across a pad: [lanes out, line width, edge width, centre (1 dashed, 2 solid)],
// [dash, period].
export const MARKS = {
  "two-lane": [[3.5, 0.12, 0.15, 1], [4, 12]],
  "back lane": [[3, 0.1, 0.12, 1], [3, 12]],
  "slip road": [[2.5, 0.12, 0.15, 0], [4, 12]],
  "freeway": [[15, 0.15, 0.2, 0], [4, 9]],
};

// ---- Roads, take two: shape the ground, then lay the road (Pimble, approved 2026-12-12) -------------------
// A road kind listed here, natural and over a Height Map, builds no banks: each span is a narrow flat bed (a
// Sweep whose outline carries the crown, the tarmac's few-cm drop and the shoulder, with
// a skirt straight down into the ground) and each stretch has a clearance (a Subtract on the ground) just
// under the bed's top, as high as the ground stands over it. The place's Roads layer cuts the clearance out of
// the ground and melts the bed in, and that melt makes the bank: the bed has a flat top and plain fill sides, and
// its rim melts into the ground over the layer's blend. shoulder: metres of dirt beyond the lip, falling `fall`
// per metre, out to the rim; skirt: how far the bed's bottom goes below the lowest ground under it. No ditches
// for now (Decisions, 2026-12-16): they come back as cuts along the road, in a layer above the Roads layer.
// Until a builder can lay a surface layer (Playweft card), the tarmac stays the deck material on the bed.
export const FORMATION = {
  // At a junction every kind's level end has its rim at the same height (the deck less the lip), so any of them
  // meet there on the junction's one flat formation.
  "two-lane": { shoulder: 0.8, fall: 0.04, skirt: 1 },
  "back lane": { shoulder: 0.8, fall: 0.04, skirt: 1 },
  "slip road": { shoulder: 0.8, fall: 0.04, skirt: 1 },
  "freeway": { shoulder: 1.5, fall: 0.04, skirt: 1 },
};
export const formationOf = (road) => (isNatural(road) && FORMATION[profileName(road.profile)]) || null;
// The profile a road is laid with: where it builds a bed (over a Height Map, `reach`), a copy that carries the bed
// as `bed`, so whatever lies against the road (a slip's taper, a gore, a turn lane) takes the bed's shape too.
export function laidProfile(road, reach) {
  const p = profileOf(road.profile), f = reach && road.terrain ? formationOf(road) : null;
  return f ? Object.assign({}, p, { bed: f }) : p;
}
// A natural road's crossfall where it is `level`: all the way at true or 1, partly in between.
export const crossfallAt = (n, level) => n.crossfall * (1 - Number(level || 0));
// The stretch a road's bridge takes, rounded out to the deck's repeat as the road rounds it; null with none.
export const bridgeOf = (road, rep) => (road.bridge_to > road.bridge_from && road.bridge_to > 0
  ? [Math.max(0, Math.floor(road.bridge_from / rep) * rep), Math.ceil(road.bridge_to / rep) * rep] : null);
// A oneOf field's value, whether it comes as its name or its index.
export function pick(v, list) { return (typeof v === "number" ? list[v] : v) || list[0]; }
