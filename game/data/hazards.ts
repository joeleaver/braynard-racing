// The numbers of the hazards that stand on the county's courses (Design, "Track hazards"). Which stands where is
// each course's own list (`hazards` in data/courses.ts); how each moves and what is in its way is
// systems/hazard_rules.ts, and systems/hazards.ts carries it out.

/** The cows that cross for milking, one behind another from a shed on the right to one on the left, for as long as a race is on. */
export const COWS = {
  count: 5,
  apart: 7, // m from one cow's middle to the next one's
  speed: 1.5, // m/s
  shed: 10.5, // m from the road's middle to a shed's: a cow further out than this is indoors and isn't there
  long: 1.1, // m, half a cow's length: it crosses, so this is across the road
  wide: 0.4, // m, half its width, along the road
  high: 1.4, // m: a kart higher than this over the road clears it
  shove: 5, // m/s: how hard a kart that touches one is pushed aside
  keeps: 0.67, // the share of its speed it has left (no unit)
  again: 1, // s in which no cow shoves the same kart again
  leaps: 2.7, // m from the middle of a kart that touches one to where it comes down, on its own side: clear of the view of whoever follows that kart
  air: 0.6, // s it is in the air, touching nobody
  rests: 0.4, // s it stands where it came down, before it goes after its place in the file
  near: 2.5, // m from one cow's middle to the next one's at the least, when leaps have closed up the file
  jump: 1.1, // m, how high: over the kart as that goes by beneath
};

/** The hay hoist: two round bales on ropes, one over each half of the road, let fall on their marks by turns. */
export const HOIST = {
  every: 4, // s from one fall of a bale to its next; the other falls half way between
  creaks: 1, // s it swings over its mark first, for all to see and hear
  falls: 0.5, // s from the top to the road
  sits: 1, // s
  hauled: 1.2, // s back up to the top
  springs: 0.45, // s in which one that has struck a kart springs back up to the top, off it and out of its driver's view
  top: 4.4, // m from the road to the bottom of a bale at rest
  beam: 6.6, // m from the road to where the ropes hang
  rope: 0.08, // m thick
  aside: 2, // m from the road's middle to a mark's
  half: 0.95, // m, half a bale's width, both ways
  high: 1.9, // m, how high a bale is
  clears: 1.35, // m: a bale whose bottom is higher than this is over a kart's head
  swings: 0.12, // m either way, as it creaks
};

/** Mud lies from the road's edge to this far short of its middle, in metres: the other half stays dry. */
export const MUD_SHORT = 0.2;
