// The county's roads as the maps' routes know them (systems/road_graph.ts), read from the world itself:
// every object with a Road card, by its own centre line; or, in a scene drawn without Road cards, every
// bare Sweep with a curve. Rebuilt only when a road is added, taken away or moved, and every machine
// builds the same one.
//
// Runs in `act`, just before systems/map.ts reads it.
import { FREEWAY, LANE, buildGraph } from "./road_graph";
import type { Lane, Road } from "../data/shapes";

/** The graph as last built, the key of the roads it was built from, and how each road is raced: { half, side } (systems/course_line.ts). */
export const county = { key: "", graph: buildGraph([]), lanes: [] as Lane[] };

/** How far apart a road's centre line is sampled, in metres. */
const EVERY = 10;
/** Each road profile's deck width, in metres (components/road/profiles.ts). */
const WIDTHS: Record<string, number> = { freeway: 30, "two-lane": 8, "back lane": 7, "slip road": 6 };
/** A bare Sweep wider than this is a freeway. */
const WIDE = 20;

const profile = pw.choice("road", "profile");
const outlineOf = pw.field("world_shape", "outline");
let cards = 0;

const keyOf = (list: PwObject[]) => list.map((o) => `${o.curve.length.toFixed(1)}@${o.curve.at(0).map((v) => v.toFixed(1))}`).join(";");

type Seen = [long: number, x: number, y: number, z: number];
/** The roads as last looked at: each one's length and where it starts. Told apart by these numbers, not by the key, which is slow to write. */
let seen: Seen[] = [];
function moved(list: PwObject[]) {
  let same = list.length === seen.length;
  const now = list.map((o, i): Seen => {
    const curve = o.curve, long = curve.length, [x, y, z] = curve.at(0), was = seen[i];
    if (same && (was[0] !== long || was[1] !== x || was[2] !== y || was[3] !== z)) same = false;
    return [long, x, y, z];
  });
  seen = now;
  return !same;
}

function rebuild(kind: string, list: PwObject[], kindOf: (o: PwObject) => { width: number; speed: number }) {
  if (!moved(list) && county.key.startsWith(kind)) return;
  const key = `${kind} ${keyOf(list)}`;
  if (key === county.key) return;
  county.key = key;
  const roads = list.map((o): Road => {
    const n = Math.max(2, Math.ceil(o.curve.length / EVERY));
    return { points: [...Array(n + 1).keys()].map((i) => o.curve.at(i / n)), ...kindOf(o) };
  });
  county.graph = buildGraph(roads);
  // A race has the whole of a lane, and the right-hand half of a freeway.
  county.lanes = roads.map((r) => (r.speed === FREEWAY ? { half: r.width / 4, side: r.width / 4 } : { half: r.width / 2, side: 0 }));
}

pw.registerSystem("map roads", { includeComponents: ["road", "curve"] }, ({ objects }) => {
  const list = [...objects];
  cards = list.length;
  if (cards === 0) return;
  rebuild("roads", list, (o) => {
    const kind = o.get(profile);
    return { width: WIDTHS[kind] ?? 8, speed: kind === "freeway" ? FREEWAY : LANE };
  });
});

/** A Sweep's width: its outline's widest point across, or a lane's with no outline to read. */
function sweepWidth(o: PwObject): number {
  const outline = o.get(outlineOf);
  if (!Array.isArray(outline) || outline.length === 0) return 8;
  const xs = outline.map((p) => p[0]);
  return Math.max(...xs) - Math.min(...xs);
}

pw.registerSystem("map sweeps", { includeComponents: ["curve", "world_shape"] }, ({ objects }) => {
  if (cards > 0) return;
  const list = [...objects];
  rebuild("sweeps", list, (o) => {
    const width = sweepWidth(o);
    return { width, speed: width > WIDE ? FREEWAY : LANE };
  });
});
