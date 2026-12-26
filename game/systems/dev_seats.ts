// The dev menu, for each player: the button that opens and closes it, its pages, the free camera's
// switch, and the actions that send a kart somewhere or change the player's save. The world's actions
// (time of day, weather, time scale) are systems/world.ts's, and only the host's count there.
//
// Every action is the "dev" event (events/dev.ts), said by the menu's buttons or by an agent in Play.
// The kart's moves are carried out by systems/dev_hold.ts, which runs before the kart drives.
//
// Runs in `act`, after the grid.
import { dev, seats } from "./state";
import { ITEMS } from "../data/items";
import { headingOf } from "./axes";
import { put } from "./put";
import type { Spot } from "../data/shapes";
import { spotOf, addMoney, unlockAll, startOver } from "../data/save";
export { headingOf };

const P = pw.component("place");
const placeName = P.text("name");
const placeKind = P.property("kind");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

// Every Place in the scene, for the menu's Go to page and for where a new player starts.
pw.registerSystem("places", { includeComponents: ["place"] }, ({ objects }) => {
  saveNow.clear();
  pauseSave.clear();
  for (const o of objects) dev.places.push({ name: o.get(placeName) ?? "", kind: o.get(placeKind), at: o.get(position), heading: headingOf(o.get(rotation)) });
});

// Where each free camera is, for "the kart to the camera".
const camSeat = pw.field("freeCamera", "seat");
pw.registerSystem("free camera places", { includeComponents: ["freeCamera"] }, ({ objects }) => {
  for (const o of objects) dev.cameras.set(o.get(camSeat), { at: o.get(position), heading: headingOf(o.get(rotation)) });
});

const S = pw.component("seat");
const f = Object.fromEntries(["devOpen", "devPage", "devHeld", "devOk", "fly", "placed", "devListMore", "radioStation"].map((n) => [n, S.property(n)]));
const devList = S.text("devList");

/** A string's length in UTF-8 bytes, as a text field counts it. */
const bytes = (s: string) => [...s].reduce((n, ch) => { const c = ch.codePointAt(0) ?? 0; return n + (c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4); }, 0);

/**
 * The project's blueprints by name, as many as fit in a seat's text (256 bytes), for the Spawn page;
 * screens can't read the blueprint list themselves. Fixed for the run.
 */
/** Blueprints the Spawn page leaves out: the player rig (a second one would be a second seat for a player). */
const NOT_SPAWNABLE = ["Player 1"];
const SPAWNABLE = (() => {
  const names = [...new Set(pw_blueprints().map((b) => b.name))].filter((n) => !NOT_SPAWNABLE.includes(n)).sort();
  let text = "";
  let fit = 0;
  for (const name of names) {
    const next = text === "" ? name : `${text}\n${name}`;
    if (bytes(next) > 250) break;
    text = next;
    fit += 1;
  }
  return { text, more: names.length - fit };
})();
const player = pw.field("controls", "player");
// Written out, so that each is known by its own kind: a stick, a delta or a button.
const a = {
  dev: pw.action("drive", "dev"), stick: pw.action("drive", "stick"), look: pw.action("drive", "look"), mouse: pw.action("drive", "mouse"),
  rise: pw.action("drive", "rise"), sink: pw.action("drive", "sink"), drift: pw.action("drive", "drift"),
};

pw.registerSystem("dev seats", { includeComponents: ["seat", "controls"], events: ["dev"] }, ({ objects, events }) => {
  for (const seat of objects) {
    const n = seat.get(player);
    put(seat, f.devOk, dev.enabled ? 1 : 0);
    if (!dev.enabled || !(seats.get(n)?.here ?? false)) {
      put(seat, f.devOpen, 0);
      put(seat, f.fly, 0);
      put(seat, f.devHeld, 0);
      continue;
    }
    // The menu's button: a press opens or closes it.
    const down = seat.get(a.dev) === true;
    if (down && seat.get(f.devHeld) === 0) seat.set(f.devOpen, seat.get(f.devOpen) === 1 ? 0 : 1);
    put(seat, f.devHeld, down ? 1 : 0);
    put(seat, devList, SPAWNABLE.text);
    put(seat, f.devListMore, SPAWNABLE.more);

    for (const e of events) {
      if (e.seat !== n) continue;
      const what = e.what;
      if (what === "open") seat.set(f.devOpen, 1);
      else if (what === "close") seat.set(f.devOpen, 0);
      else if (what === "page") seat.set(f.devPage, Math.max(0, Math.min(5, Math.round(e.n))));
      else if (what === "fly") {
        const on = e.n !== 0 && dev.cameras.has(n);
        seat.set(f.fly, on ? 1 : 0);
        if (on) pw.pointer.lock(n);
        else pw.pointer.unlock(n);
      } else if (what === "goto") {
        const place = dev.places.find((p) => p.name === e.place);
        if (place !== undefined) dev.sends.set(n, { to: place.at, heading: place.heading });
      } else if (what === "here") {
        const cam = dev.cameras.get(n);
        if (cam !== undefined) dev.sends.set(n, { to: cam.at, heading: cam.heading, drop: true });
        seat.set(f.fly, 0);
        pw.pointer.unlock(n);
      } else if (what === "road") {
        const spot = spotOf(n) ?? startOf();
        if (spot !== null) dev.sends.set(n, { to: [spot.x, spot.y, spot.z], heading: spot.heading });
      } else if (what === "reload" && dev.scene !== "") {
        pw.changeScene(dev.scene);
      } else if (what === "spawn" && e.place !== "") {
        dev.spawns.push({ seat: n, name: e.place });
      } else if (what === "item") dev.items.set(n, Math.max(1, Math.min(ITEMS.length, Math.round(e.n))));
      else if (what === "money") addMoney(n, e.n);
      else if (what === "unlock") unlockAll(n);
      // Where the kart is now is known after physics: systems/save.ts saves it then.
      else if (what === "spot") saveNow.add(n);
      else if (what === "clear") {
        startOver(n);
        seat.set(f.radioStation, 0);
      }
    }

    const open = seat.get(f.devOpen) === 1;
    const flying = seat.get(f.fly) === 1;
    if (open || flying) dev.holding.add(n);
    if (flying) {
      dev.flying.set(n, {
        move: seat.get(a.stick) ?? [0, 0],
        look: seat.get(a.look) ?? [0, 0],
        mouse: seat.get(a.mouse) ?? [0, 0],
        rise: (seat.get(a.rise) === true ? 1 : 0) - (seat.get(a.sink) === true ? 1 : 0),
        fast: seat.get(a.drift) === true,
      });
    }
  }
});

/** Seats that asked for their spot to be saved this tick (systems/save.ts saves it after physics). */
export const saveNow = new Set<number>();
/** Seats that opened the pause menu this tick: their spot is saved if it's a safe one (systems/save.ts). */
export const pauseSave = new Set<number>();

/** Where a new player starts: the first Place of kind 2, else the first Place, else nowhere. */
export function startOf(): Spot | null {
  const p = dev.places.find((q) => q.kind === 2) ?? dev.places[0];
  return p === undefined ? null : { x: p.at[0], y: p.at[1], z: p.at[2], heading: p.heading };
}
