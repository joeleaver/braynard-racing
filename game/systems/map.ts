// Each player's county map, compass and waypoint (components/map_view.ts, beside their Seat), and the way
// there along the real roads. Design: Pimble, Braynard Racing/Design → "The map".
//
// It belongs to the seat, not the kart, so a waypoint survives changing racer. Where the player is comes
// from the kart their seat drives now (systems/players.ts), copied onto the card for the screens.
//
// A route is the quickest way along the county's roads (systems/map_roads.ts; the County Ring counts at
// freeway speed, the lanes at lane speed), laid out as breadcrumbs for the two maps, with its next turn for
// the cue under the compass (systems/route.ts).
//
// Runs in `act`, after the dev menu has said whose kart waits (dev_seats) and before the karts drive
// (dev_hold): a player with the map open waits too. Only in the open world: a race has no map or compass.
import { dev, race, seats, ROAM } from "./state";
import { axesOf } from "./axes";
import { drivenKart } from "./players";
import { county } from "./map_roads";
import { nearestNode, waysTo } from "./road_graph";
import { alongRoute, compass, crumbsAhead, crumbsAlong, nextTurn, routeFrom, wrap } from "./route";
import { put } from "./put";
import type { Route } from "./route";
import type { Stands } from "./state";
import { isOn } from "../data/options";
import { SHEET, SNAP, ZOOM_MIN, ZOOM_MAX, ARRIVE, COURSE, CRUMB, CRUMBS, NEAR_CRUMB, NEAR_CRUMBS, PLAYER, REVEAL, TURN_SHOWS, packCrumbs } from "../data/map";

const V = pw.component("map_view");
const f = Object.fromEntries(
  ["open", "zoom", "cx", "cz", "held", "wpOn", "wpX", "wpZ", "on", "atX", "atZ", "heading", "speed", "dist", "bearing", "turn", "turnDist", "archOn", "archBearing"].map((n) => [n, V.property(n)]),
);
const t = Object.fromEntries(["wpName", "route", "near"].map((n) => [n, V.text(n)]));
const S = pw.component("seat");
const [opts, menuOpen, raceCourse] = ["opts", "menuOpen", "raceCourse"].map((n) => S.property(n));
const player = pw.field("controls", "player");
const kartSpeed = pw.field("kart", "speed");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
// The map's controls live in the drive set, since a seat's Controls card reads one set: `map` opens and
// closes it, and while it's open the stick moves the cursor, rise and sink (E and Q, the bumpers) zoom,
// drift (Space, B) sets the waypoint and respawn (R, Back) clears it.
const a = { open: pw.action("drive", "map"), pan: pw.action("drive", "stick"), zoomIn: pw.action("drive", "rise"), zoomOut: pw.action("drive", "sink"), mark: pw.action("drive", "drift"), clear: pw.action("drive", "respawn") };
const BIT = { open: 1, zoomIn: 2, zoomOut: 4, mark: 8, clear: 16 };

// ---- Where everyone is -------------------------------------------------------------------------

/** Each player's kart this tick, by seat number: { at, heading }. Rebuilt every tick. */
const karts = new Map<number, Stands>();

pw.registerSystem("map players", { includeComponents: ["map_view", "seat", "controls"] }, ({ objects }) => {
  karts.clear();
  for (const me of objects) {
    const n = me.get(player);
    const here = race.phase === ROAM && (seats.get(n)?.here ?? false);
    if (!here) {
      // Gone, or not in the open world: nothing is kept for whoever sits here next. Only somebody here has any of it set.
      if (me.get(f.on) === 0) continue;
      for (const field of [f.on, f.open, f.held, f.wpOn, f.turn, f.archOn]) put(me, field, 0);
      for (const field of [t.wpName, t.route, t.near]) put(me, field, "");
      routes.delete(n);
      continue;
    }
    const kart = drivenKart(me);
    // Between karts (the tick one is swapped for another racer's) they stay where they were.
    if (kart === null) continue;
    const at = kart.get(position);
    const { forward } = axesOf(kart.get(rotation));
    const heading = compass(forward[0], forward[2]);
    karts.set(n, { at, heading });
    put(me, f.on, 1);
    me.set(f.atX, at[0]);
    me.set(f.atZ, at[2]);
    me.set(f.heading, heading);
    me.set(f.speed, Math.abs(kart.get(kartSpeed) ?? 0));
  }
});

// ---- Pins: what the map shows, and who has found what ----------------------------------------

const pinKind = pw.field("map_pin", "kind");
const pinLabel = pw.text("map_pin", "label");
const pinAlways = pw.field("map_pin", "always");
const pinFound = pw.field("map_pin", "found");
type Pin = { name: string | null; kind: number; x: number; z: number; found: number };
/** This tick's pins: { name, kind, x, z, found }. Rebuilt every tick from the pins in the world. */
let pins: Pin[] = [];

pw.registerSystem("map pins", { includeComponents: ["map_pin"] }, ({ objects }) => {
  pins = [];
  for (const o of objects) {
    const kind = o.get(pinKind);
    if (kind === PLAYER) continue;
    const [x, , z] = o.get(position);
    let found = o.get(pinFound);
    for (const [seat, { at }] of karts) {
      const bit = 1 << (seat - 1);
      if ((found & bit) === 0 && Math.hypot(at[0] - x, at[2] - z) < REVEAL) found |= bit;
    }
    if (o.get(pinAlways) === 1) found = 255;
    put(o, pinFound, found);
    pins.push({ name: o.get(pinLabel), kind, x, z, found });
  }
});
const seen = (p: Pin, seat: number) => ((p.found >> (seat - 1)) & 1) === 1;

// ---- The way there ------------------------------------------------------------------------------

/** Within this of a road's middle is on it: half the Ring's width, in metres. */
const ON_ROAD = 15;
/** Each seat's ways to its waypoint and its route from where it was, kept until an end moves. Worked out again if missing. */
const routes = new Map<number, Way>();
type Way = { key: string; x: number; z: number; hop: (number | null)[]; from: number; route: Route | null; crumbs: string };

/** The route from `at` to [x, z] for a seat, or null where no road leads. */
function routeFor(seat: number, at: readonly number[], x: number, z: number): Way | null {
  const g = county.graph;
  if (g.nodes.length === 0) return null;
  const from = nearestNode(g, at[0], at[1], at[2]);
  let r = routes.get(seat);
  if (r === undefined || r.key !== county.key || r.x !== x || r.z !== z) {
    // The waypoint is a spot on a flat map: the road nearest it from above.
    const to = nearestNode(g, x, null, z);
    r = { key: county.key, x, z, hop: waysTo(g, to), from: -1, route: null, crumbs: "" };
    routes.set(seat, r);
  }
  if (r.from !== from) {
    r.from = from;
    r.route = routeFrom(g, r.hop, from, [x, z]);
    r.crumbs = r.route === null ? "" : packCrumbs(crumbsAlong(r.route, 0, CRUMB, CRUMBS));
  }
  return r;
}

/** Keep a player's waypoint: how far and which way, the route and its next turn; true once they've arrived. */
function guide(me: PwObject, seat: number, { at, heading }: Stands): boolean {
  const x = me.get(f.wpX);
  const z = me.get(f.wpZ);
  const straight = Math.hypot(x - at[0], z - at[2]);
  if (straight < ARRIVE) return true;
  me.set(f.bearing, wrap(compass(x - at[0], z - at[2]) - heading));
  const r = routeFor(seat, at, x, z);
  if (r === null || r.route === null) {
    me.set(f.dist, straight);
    put(me, f.turn, 0);
    put(me, t.route, "");
    put(me, t.near, "");
    return false;
  }
  const { route } = r;
  const { along, off } = alongRoute(route, at[0], at[2]);
  // Out in the fields, the way back to the road counts too; anywhere on the road's width doesn't.
  me.set(f.dist, route.length - along + Math.max(0, off - ON_ROAD));
  const turn = nextTurn(route, along, heading);
  const soon = turn !== null && turn.d < TURN_SHOWS;
  put(me, f.turn, soon ? turn.turn : 0);
  if (soon) me.set(f.turnDist, turn.d);
  put(me, t.route, r.crumbs);
  put(me, t.near, isOn(me.get(opts), "minimap") ? packCrumbs(crumbsAhead(route, along, NEAR_CRUMB, NEAR_CRUMBS)) : "");
  return false;
}

// ---- Each player's map ------------------------------------------------------------------------

pw.registerSystem("map", { includeComponents: ["map_view", "seat", "controls"], events: ["map"] }, ({ objects, events }) => {
  for (const me of objects) {
    const seat = me.get(player);
    if (me.get(f.on) !== 1) continue;
    const mark = (x: number, z: number, name: string | null) => { me.set(f.wpOn, 1); me.set(f.wpX, x); me.set(f.wpZ, z); me.set(t.wpName, name); };
    const clear = () => { me.set(f.wpOn, 0); me.set(f.turn, 0); me.set(t.wpName, ""); me.set(t.route, ""); me.set(t.near, ""); routes.delete(seat); };
    const show = (on: boolean) => {
      me.set(f.open, on ? 1 : 0);
      if (on) { me.set(f.cx, me.get(f.atX)); me.set(f.cz, me.get(f.atZ)); } // opens on you
    };

    // In a race on the county's roads there is no map; the waypoint waits for free roam.
    if (me.get(raceCourse) > 0) {
      if (me.get(f.open) === 1) show(false);
      put(me, f.archOn, 0);
      continue;
    }

    // The pause menu goes over the map, so opening it puts the map away.
    const paused = me.get(menuOpen) === 1;
    if (paused && me.get(f.open) === 1) show(false);

    // Buttons on the map screen and in the pause menu, and agents in Play.
    for (const e of events) {
      if (e.seat !== seat || e.name !== "map") continue;
      if (e.what === "open") show(true);
      else if (e.what === "close") show(false);
      else if (e.what === "zoom") me.set(f.zoom, Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, e.n)));
      else if (e.what === "clear") clear();
      else if (e.what === "mark") {
        const p = pins.find((q) => q.name === e.place && seen(q, seat));
        if (p !== undefined) mark(p.x, p.z, p.name);
        else if (e.place === "") mark(e.x, e.z, "");
      }
    }

    // The map's own controls: a press acts once.
    const held = me.get(f.held);
    const now = (me.get(a.open) ? BIT.open : 0) | (me.get(a.zoomIn) ? BIT.zoomIn : 0) | (me.get(a.zoomOut) ? BIT.zoomOut : 0) | (me.get(a.mark) ? BIT.mark : 0) | (me.get(a.clear) ? BIT.clear : 0);
    const pressed = (b: number) => (now & b) !== 0 && (held & b) === 0;
    put(me, f.held, now);
    if (pressed(BIT.open) && !paused) show(me.get(f.open) !== 1);

    if (me.get(f.open) === 1) {
      dev.holding.add(seat);
      const zoom = me.get(f.zoom);
      if (pressed(BIT.zoomIn)) me.set(f.zoom, Math.min(ZOOM_MAX, zoom * 2));
      if (pressed(BIT.zoomOut)) me.set(f.zoom, Math.max(ZOOM_MIN, zoom / 2));
      // The cursor crosses the frame in about two seconds at any zoom.
      const [px, py] = me.get(a.pan) ?? [0, 0];
      const step = (SHEET.size / me.get(f.zoom)) * 0.5 * objects.dt;
      me.set(f.cx, me.get(f.cx) + px * step);
      me.set(f.cz, me.get(f.cz) - py * step);
      // The cursor stays on the sheet. (The screen keeps the sheet filling the frame, so near an edge
      // the sheet stops and the cursor walks on towards the edge.)
      me.set(f.cx, Math.min(SHEET.x0 + SHEET.size, Math.max(SHEET.x0, me.get(f.cx))));
      me.set(f.cz, Math.min(SHEET.z0 + SHEET.size, Math.max(SHEET.z0, me.get(f.cz))));
      // A gamepad's right bumper is both zoom in and drift: there it only zooms.
      if (pressed(BIT.mark) && (now & BIT.zoomIn) === 0) {
        const cx = me.get(f.cx);
        const cz = me.get(f.cz);
        let snap: Pin | null = null;
        let snapD = SNAP / me.get(f.zoom);
        for (const p of pins) {
          const d = Math.hypot(p.x - cx, p.z - cz);
          if (seen(p, seat) && d < snapD) { snapD = d; snap = p; }
        }
        if (snap !== null) mark(snap.x, snap.z, snap.name);
        else mark(cx, cz, "");
      }
      if (pressed(BIT.clear)) clear();
    }

    const kart = karts.get(seat);
    if (kart === undefined) continue;
    if (me.get(f.wpOn) === 1 && guide(me, seat, kart)) clear();

    // The nearest start arch, for the compass's flag: they stand tall by the road, so found or not.
    let arch: { d: number; p: Pin } | null = null;
    for (const p of pins) {
      const d = Math.hypot(p.x - kart.at[0], p.z - kart.at[2]);
      if (p.kind === COURSE && (arch === null || d < arch.d)) arch = { d, p };
    }
    put(me, f.archOn, arch === null ? 0 : 1);
    if (arch !== null) me.set(f.archBearing, wrap(compass(arch.p.x - kart.at[0], arch.p.z - kart.at[2]) - kart.heading));
  }
});
