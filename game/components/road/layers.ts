// The layers the road builders declare into a place, and which of their shapes goes in each.
// A helper, not a component file.
import { GRASS } from "./profiles";
import { section } from "./sections";

// The layers a road declares into its place (Playweft's layer stack): the beds, banks and clears in Roads,
// melting into the ground below; a bridge's concrete deck and parapets in Structures over them, landing hard
// on the road and ground (blend 0). Every builder here declares both and names the layer of each shape it makes
// (`inLayers`), since a shape in no named layer goes in its place's top one: there a new road would land hard
// and cut the others. A place that has them keeps its own order and settings.
const ROAD_LAYERS = [
  { name: "Roads", does: "Add", blend: 1, inside: 0, above: "Ground" },
  { name: "Structures", does: "Add", blend: 0, inside: 0, above: "Roads" },
];
// Every builder's children leave through `lean`. Playweft's build call writes what a builder returns out
// value by value inside the file's step budget: on the Lane (2026-12-12) writing its children cost twice
// what building them did, most of it curve points' sections repeating the same cross-section. A Sweep's
// point with no section takes the shape's shared outline, so each Sweep's outline becomes the section
// most of its points have (its own when that ties), and only the points that differ keep one. The shape
// is the same, and a road's fitted span writes one section instead of thirty.
export function lean(children) {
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

// What every builder here returns: its children, leaned, with each shape in its layer (Roads unless it says). A
// clearance wears the ground's grass: the sides it leaves in the ground draw in its material, plain white with none.
export function inLayers(children) {
  const pieces = lean(children).map((c) => {
    const ws = c.components && c.components.world_shape;
    if (!ws) return c;
    const components = ws.operation === "Subtract" ? Object.assign({ material: { asset: GRASS } }, c.components) : c.components;
    return Object.assign({ layer: "Roads" }, c, { components });
  });
  return { layers: ROAD_LAYERS, pieces };
}
