// The birds of the sky, by kind: how each flies, and when it is out. A region gets its own birds by a line here and a
// mesh with that `kind` on its card (components/birds.ts); the rules are systems/bird_rules.ts.
//
// Every kind:
//   height, speed    metres over its home, metres a second
//   far, fade        how far from its home it comes into sight and goes out of it, and over how much of that distance it
//                    grows from nothing to its full size, so it never pops
//   after, before    hours after sunrise it comes out, and before sunset it heads off
//   wet              whether it is out in rain and snow
//                    A flock on its way over when its time is up, or the rain comes, finishes its crossing: none sets
//                    out after. So a flock's `before` leaves it time to be gone by sunset.
// One that soars in circles over its home:
//   radius, wander   how wide its circle is, and how far the circle's middle drifts from home
//   lean             degrees it leans into its circle, more than 0
// A flock that crosses, now and then:
//   every            seconds from one coming to the next. A crossing takes twice `far` at `speed`
//   aside            how far to one side of its home it may pass
export const BIRDS = {
  hawk: { flies: "circles", height: 19, speed: 8.7, far: 850, fade: 200, after: 0.5, before: 0.75, wet: false, radius: 30, wander: 38, lean: 26 },
  geese: { flies: "crosses", height: 27, speed: 13, far: 850, fade: 200, after: 0.5, before: 1.1, wet: false, every: 170, aside: 40 },
  // Quick ones that keep near home, for tests/birds.ts.
  "test hawk": { flies: "circles", height: 30, speed: 9, far: 90, fade: 40, after: 0.5, before: 0.75, wet: false, radius: 15, wander: 10, lean: 24 },
  "test geese": { flies: "crosses", height: 30, speed: 25, far: 90, fade: 40, after: 0.5, before: 0.75, wet: false, every: 9, aside: 20 },
};
