// The race as this tick's systems share it. Every field is read afresh from the scene's cards at the
// top of each tick (systems/race.ts and systems/seats.ts), so a rewound or joined game rebuilds it
// from the game state and never from what a machine remembered.

import type { Vec2, Vec3 } from "../data/shapes";

/** Where the race is: the lobby (picking racers), racing (countdown included), or the results. */
export const LOBBY = 0;
export const RACING = 1;
export const RESULTS = 2;
/** Free roam: the open world, where every player drives their own kart with no lobby (a Free Roam card). */
export const ROAM = 3;

/** The number of karts on the grid, one for each racer. */
export const FIELD = 8;

export const race = {
  phase: LOBBY,
  /** The tick the race moved into its phase: a race starting this tick, or the lobby coming back. */
  started: false,
  backToLobby: false,
  /** Everyone in the lobby has been ready long enough: the race starts this tick (systems/seats.ts). */
  startNow: false,
  /** This scene is the open world (a Free Roam card): systems/roam.ts. */
  roam: false,
};

/** A place and the way faced there, in radians. */
export type Stands = { at: Vec3; heading: number };
/** A seat's input to its free camera, for one tick. */
export type Flying = { move: Vec2; look: Vec2; mouse: Vec2; rise: number; fast: boolean };
/** A kart's order to go somewhere: to a place, or beside another seat's kart, `offset` metres right of it and behind it. */
export type Send =
  | { to: Vec3; heading: number; lift?: number; drop?: boolean; beside?: undefined; offset?: undefined }
  | { beside: number; offset?: Vec2; to?: undefined; heading?: undefined; lift?: number; drop?: boolean };
/** A seat in the game, for one tick. */
export type Seat = { here: boolean; entered: boolean; picked: number; ready: boolean; name: string; object: PwObject };

/** The testing tools this tick (systems/roam.ts, systems/dev.ts, systems/world.ts). */
export const dev = {
  /** A Dev Tools card lets players open the dev menu. */
  enabled: false,
  /** The rivals never drift (systems/telemetry.ts's "nodrift"), to measure what drifting is worth. Testing only. */
  noDrift: false,
  /** This scene's name, for Reload scene; empty when the card doesn't say. */
  scene: "",
  /** The time of day and the weather, for the menu. */
  hour: 0,
  weather: 0,
  /** Each seat's input to its free camera this tick: { move, look, mouse, rise, fast }. */
  flying: new Map<number, Flying>(),
  /** Seats whose kart should wait: their menu is open or they fly. */
  holding: new Set<number>(),
  /** Seats with the pause menu open this tick. */
  inMenu: new Set<number>(),
  /** Karts' last orders this tick, by seat: { to: [x, y, z], heading, lift } from the save, a road race or the dev menu. */
  sends: new Map<number, Send>(),
  /** Blueprints to place this tick, from the dev menu's Spawn page: { seat, name }, in front of that seat's kart. */
  spawns: [] as { seat: number; name: string }[],
  /** Items to give this tick, by seat, from the dev menu: counted from 1 in data/items.ts. */
  items: new Map<number, number>(),
  /** Each free camera's place this tick, by seat, for "the kart to the camera". */
  cameras: new Map<number, Stands>(),
  /** Where each seat's kart is this tick: { at, heading } (systems/dev_hold.ts). */
  kartAt: new Map<number, Stands>(),
  /** Every Place this tick: { name, kind, at, heading }. */
  places: [] as (Stands & { name: string; kind: number })[],
};

/** Each seat in the game this tick, by seat number: whether somebody is there, and what they chose. */
export const seats = new Map<number, Seat>();

/** Seat numbers with somebody on them who has come past the title screen, lowest first. */
export function players() {
  return [...seats.entries()].filter(([, s]) => s.here && s.entered).map(([n]) => n).sort((a, b) => a - b);
}

/** The player who takes everyone back to the lobby after a race: whoever has been in the game longest — the lowest seat with somebody
 * on it, the creator of a private game — or 0 with nobody there. On a player's own machine that is
 * them. */
export function host() {
  return [...seats.entries()].filter(([, s]) => s.here).map(([n]) => n).sort((a, b) => a - b)[0] ?? 0;
}

/** The racer a seat picked, 0 for none. */
export function pickOf(seat: number): number {
  const s = seats.get(seat);
  return s && s.here && s.entered ? s.picked : 0;
}
