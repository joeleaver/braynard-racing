// The birds of the sky, by kind: how each flies, and when it is out. A region gets its own birds by a line here and a
// mesh with that `kind` on its card (components/birds.ts); the rules are systems/bird_rules.ts.
//
// Every kind:
//   height           metres over its home
//   after, before    hours after sunrise it comes out, and before sunset it heads off
//   evening          if given, it is out only toward sunset: from this many hours before it
//   wet              whether it is out in rain and snow
//                    A flock on its way over when its time is up, or the rain comes, finishes its crossing: none sets
//                    out after. So a flock's `before` leaves it time to be gone by sunset.
// One that soars or crosses:
//   speed            metres a second
//   far, fade        how far from its home it comes into sight and goes out of it, and over how much of that distance it
//                    grows from nothing to its full size, so it never pops
// One that soars in circles over its home:
//   radius, wander   how wide its circle is, and how far the circle's middle drifts from home
//   lean             degrees it leans into its circle, more than 0
// A flock that crosses, now and then:
//   every            seconds from one coming to the next. A crossing takes twice `far` at `speed`
//   aside            how far to one side of its home it may pass
// A flock that swarms from one place to another: up out of a field, over, and down into the next, where it rests unseen:
//   every, aloft     seconds from one going up to the next, and how many of them it is in the air
//   roam             how far from its home the places it comes down in may be, a new one every time. Keep that far, and
//                    the flock's own reach, clear of roads: it goes down through the ground, as if into the grass
//   under            how far below its home its middle is as it starts and ends, so that none of it shows
type Bird = { height: number; after: number; before: number; wet: boolean; evening?: number };
type FromAfar = Bird & { speed: number; far: number; fade: number };
export type Circling = FromAfar & { flies: "circles"; radius: number; wander: number; lean: number };
export type Swarming = Bird & { flies: "swarms"; every: number; aloft: number; roam: number; under: number };
export type Crossing = FromAfar & { flies: "crosses"; every: number; aside: number };

export const BIRDS: Record<string, Circling | Crossing | Swarming> = {
  hawk: { flies: "circles", height: 19, speed: 8.7, far: 850, fade: 200, after: 0.5, before: 0.75, wet: false, radius: 30, wander: 38, lean: 26 },
  geese: { flies: "crosses", height: 27, speed: 13, far: 850, fade: 200, after: 0.5, before: 1.1, wet: false, every: 170, aside: 40 },
  // Thousands of them, one mesh that goes about as one: materials/starlings.material.wgsl moves each bird in it.
  starlings: { flies: "swarms", height: 55, after: 0.5, evening: 2.5, before: 0.4, wet: false, every: 58, aloft: 36, roam: 130, under: 50 },
  // Quick ones that keep near home, for tests/birds.ts.
  "test hawk": { flies: "circles", height: 30, speed: 9, far: 90, fade: 40, after: 0.5, before: 0.75, wet: false, radius: 15, wander: 10, lean: 24 },
  "test geese": { flies: "crosses", height: 30, speed: 25, far: 90, fade: 40, after: 0.5, before: 0.75, wet: false, every: 9, aside: 20 },
  "test starlings": { flies: "swarms", height: 30, after: 0.5, before: 0.75, wet: false, every: 9, aloft: 6, roam: 40, under: 50 },
};
