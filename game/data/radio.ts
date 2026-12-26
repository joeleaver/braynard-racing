// The radio: the four stations, their songs, and which song a station plays when (Design, "Radio stations").
// Numbers and names only, no system, so the screens and the tests read it too. The radio itself is
// systems/radio.ts; its card is screens/radio.ts.
//
// To add a song: import its file as a sound called "Radio: <title>" that plays on the station's bus, and
// add its title and length here. Nothing else changes.

type Station = { id: string; name: string; bus: string; dj: string; songs: [title: string, seconds: number][] };

/**
 * The stations, in the order the d-pad steps through them. `id` is what a save keeps, so it never changes;
 * `bus` is the station's own bus in the game's mix, under "Radio"; `dj` is the DJ's picture in the library,
 * "" while there isn't one. Each song is its title and its length in seconds (the engine doesn't tell game
 * code when a sound ends).
 */
export const STATIONS: Station[] = [
  {
    id: "bpm-104", name: "BPM 104.1", bus: "Radio BPM", dj: "DJ Strut",
    songs: [
      ["Barn Door Breakdown", 179.88],
      ["Chickens Can Fly", 215.04],
      ["Cowbell Overload", 218.0],
      ["Drift King of the Ring", 235.52],
      ["Final Lap Fever", 251.76],
      ["Gravel Trap", 211.6],
      ["Hay Bale Hyperdrive", 289.88],
      ["Honk Step", 187.6],
      ["Lava Tube Express", 292.8],
      ["Midnight at the Fair", 278.64],
      ["Moo-n Gate", 300.0],
      ["Mudflap Rave", 225.0],
      ["Pit Stop Pulse", 271.96],
      ["Silo Bass", 193.16],
      ["Square Dance Protocol", 223.2],
      ["Tractor Beam", 399.48],
    ],
  },
  {
    id: "k-corn", name: "K-CORN 98.7", bus: "Radio K-CORN", dj: "DJ Easy Earl",
    songs: [
      ["Bonfire at the Fair", 182.96],
      ["Dirt Road Rearview", 194.4],
      ["Feathers and Fenders", 210.0],
      ["Hometown Champion", 257.6],
      ["Kick Up the Dust", 185.6],
      ["Levanta el Polvo", 182.36],
      ["Lost in Your Corn Maze", 212.0],
      ["Mile Marker 98", 207.76],
      ["Mill River Morning", 194.76],
      ["Mud on My Tyres, You on My Mind", 208.84],
      ["Orchard Hills Drive", 177.44],
      ["Riding Shotgun in a Wheelbarrow", 194.0],
      ["Ring Road Hum", 223.72],
      ["Salt Marsh Sunset", 218.88],
      ["Second Place Heart", 268.32],
      ["Small Town, Big Ring", 238.56],
      ["Tailgate at the Tea Room", 245.72],
    ],
  },
  {
    id: "hay-1050", name: "HAY 1050 AM", bus: "Radio HAY", dj: "DJ Old Gus",
    songs: [
      ["Cowbell Blues", 304.96],
      ["Don't Race the Railroad", 217.2],
      ["Gulch Run Gallop", 159.92],
      ["Hen House Waltz", 226.92],
      ["Lighthouse Reel", 127.2],
      ["Lonesome Goose", 236.52],
      ["Midnight at the Level Crossing", 136.8],
      ["My Kart Ran Off with the Milk Truck", 177.48],
      ["Ninety Years on the Hay Ride", 193.96],
      ["Sawmill Breakdown", 180.0],
      ["Six Bales Short of a Barn", 214.68],
      ["Steel Guitar Sundown", 188.8],
      ["The Ballad of Old Grumbly", 198.0],
      ["The Bridge Is Out (and So Is My Heart)", 257.56],
      ["The Old Logging Road", 179.84],
    ],
  },
  {
    id: "bray-965", name: "BRAY 96.5", bus: "Radio BRAY", dj: "",
    songs: [
      ["Leave the Gate Open", 397.6],
      ["Old Dog, Same Porch", 322.4],
    ],
  },
];

/** The bus the four stations feed: the player's own radio volume. */
export const RADIO_BUS = "Radio";
/** The stations' buses. They choose who hears what, so the Sound settings never list them. */
export const STATION_BUSES = STATIONS.map((s) => s.bus);

/** Quiet between two songs, in seconds. */
export const GAP = 1.5;
/** How long the card stays after the last press, in seconds. */
export const CARD_FOR = 3;
/** How many presses take the volume from silent to full. */
export const VOLUME_STEPS = 10;

/** A song's sound in the library. */
export const soundOf = (title: string) => `Radio: ${title}`;

/** The place in STATIONS of the station with this id; the first for an id there isn't. */
export const stationAt = (id: string | undefined) => Math.max(0, STATIONS.findIndex((s) => s.id === id));

/** The volume one press up (`by` 1) or down (`by` -1) from `v`, on whole steps from 0 to 1. */
export const volumeStep = (v: number, by: number) => Math.max(0, Math.min(VOLUME_STEPS, Math.round(v * VOLUME_STEPS) + by)) / VOLUME_STEPS;

/** A repeatable stream of numbers from 0 up to 1, from two whole numbers (mulberry32). */
function numbers(a: number, b: number): () => number {
  let s = (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Station `station`'s songs shuffled for their `round`-th time through, as places in its list. */
function shuffled(station: number, round: number): number[] {
  const order = STATIONS[station].songs.map((_, i) => i);
  const next = numbers(station, round);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * The `n`-th song a station plays (from 0), as a place in its list. Every song plays once before any plays
 * again, each time through is in a new order, and a song never follows itself.
 */
export function songAt(station: number, n: number): number {
  const count = STATIONS[station].songs.length;
  const round = Math.floor(n / count);
  // One or two songs can only take turns.
  if (count <= 2) return n % count;
  const order = shuffled(station, round);
  // Swapping the first two leaves the last alone, so the round before can be asked without its own swap.
  if (round > 0 && shuffled(station, round - 1)[count - 1] === order[0]) [order[0], order[1]] = [order[1], order[0]];
  return order[n % count];
}
/** The race song's own bus on the county's roads, so only who is racing hears it (systems/music.ts). */
export const RACERS_BUS = "Racers";
