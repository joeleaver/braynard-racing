// The shapes the game's code shares, named in one place: points, the county's roads as a graph, the line a race
// follows, the courses, the items and the karts of a race. Types only: nothing here runs, so import it with
// `import type`. What a shape means is told where it is made; each says where that is.

/** [x, z] on the ground: a place, or a way one long. */
export type Vec2 = [number, number];
/** [x, y, z] in the world. */
export type Vec3 = [number, number, number];
/** A turn, [x, y, z, w]. */
export type Quat = [number, number, number, number];

/** Where a player is put: a place, and which way they face there in radians. */
export type Spot = { x: number; y: number; z: number; heading: number; region?: string };

// ── Roads (systems/map_roads.ts reads them, systems/road_graph.ts joins them) ──

/** A road as the graph is made from it: its centre line, how wide it is and how fast it is driven (m/s). */
export type Road = { points: Vec3[]; width: number; speed: number };
/** How far the line of a course may be left on either side of it on a road, and how far right of its middle the line runs. */
export type Lane = { half: number; side: number };
/** One road of the graph: its nodes in order, the metres along it to each, and whether its ends meet. */
export type GraphRoad = { ids: number[]; cum: number[]; loop: boolean };
/** The roads as a graph: each node's place, its neighbours ([node, seconds]), and the road it is on with its place in it. */
export type RoadGraph = { nodes: Vec3[]; next: [node: number, seconds: number][][]; roadOf: number[]; placeOf: number[]; roads: GraphRoad[] };

// ── The line of a race (systems/course_line.ts) ──

/** A corner a driver is told of: where it is, in metres along, and how far it turns (positive right). */
export type LineTurn = { d: number; angle: number };
/** Where something is by a line: metres along it, metres right of it, and how far from it. */
export type OnLine = { d: number; offset: number; off: number };
/** The line a race follows. Each method is told of in systems/course_line.ts. */
export type CourseLine = {
  length: number;
  closed: boolean;
  turns: LineTurn[];
  headingAt(d: number): Vec2;
  bends(d: number, metres: number): number[];
  at(d: number): Vec3;
  halfAt(d: number): number;
  turnAhead(d: number, within: number): { angle: number; in: number } | null;
  closest(p: readonly number[], from?: number | null, within?: number): OnLine;
};

// ── Courses (data/courses.ts) ──

export type HazardKind = "cows" | "hoist" | "mud";
/** Something in the way on a course, `d` metres along it; mud lies as far as `to`, on one side of the road (1 right, -1 left). */
export type Hazard = { kind: "cows"; d: number; to?: undefined; side?: undefined } | { kind: "hoist"; d: number; to?: undefined; side?: undefined } | { kind: "mud"; d: number; to: number; side: number };
type AnyCourse = {
  id: string;
  name: string;
  says: string;
  via: Vec3[];
  laps: number;
  start: number;
  checkpoints: number[];
  field: number;
  slot: number;
  prize: number[];
  medals: { gold: number; silver: number; bronze: number };
  hazards?: Hazard[];
  sacks?: { d: number; side?: number }[];
};
/** A course: a loop, which finishes where it starts, or one from a start to a finish. */
export type Course = AnyCourse & ({ closed: true; finish?: undefined } | { closed: false; finish: number });
/** What a player has done on a course: the medal (0 for none) and their best time (0 for none). */
export type CourseRecord = { medal: number; best: number };

// ── What stands along a course (systems/course_dressing.ts, systems/course_edges.ts) ──

/** The pieces a course is dressed with. */
export type PieceName = "closed" | "left" | "right" | "finish" | "barrier" | "kerb" | "board100" | "board50" | "warnCows" | "warnHoist" | "warnMud";
/** A piece put up: which, where its foot is, and which way it faces in radians. `guards` for a barrier that keeps karts from a drop. */
export type Piece = { piece: PieceName; at: readonly number[]; heading: number; guards?: boolean };
/** The ground something takes up: half of it across and along the way it faces, and for a permanent piece the slot it fills. */
export type Fixture = { fills?: string; at: readonly number[]; heading: number; half: readonly number[] };
/** Answers the height of the ground under [x, y, z]; null where none is known. */
export type GroundAt = (at: readonly number[]) => number | null;

// ── Items (data/items.ts, systems/items_field.ts) ──

/** One kind of item, a row of data/items.ts. */
export type Item = { id: string; weights: number[]; held: boolean; of?: number; count?: number };

/** What a hit is worked out from: where a kart is and the ways it faces. */
export type KartStands = { at: Vec3; forward: Vec3; right: Vec3; up: Vec3 };
/** A kart as a race's items see it, for one tick. Each part is told of in systems/items_field.ts. */
export type FieldKart = KartStands & {
  on: boolean;
  velocity: PwObject["rigidBody"]["velocity"];
  course: number;
  along: number;
  d: number;
  number: number;
  place: number;
  human: number;
  racer: number;
  trails: number;
  safe: boolean;
  row: number;
  honks: boolean;
  honked: boolean;
  own: Vec3 | null;
};
/** What is after a kart: the item, and the seconds until it arrives. */
export type Chaser = { kind: number; in: number };
/** A sack there for the taking, by a course's line. */
export type StandingSack = { d: number; lane: number };
