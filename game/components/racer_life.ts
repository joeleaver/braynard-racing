// A racer who lives while they drive (systems/racer_life.ts): they steer, lean, look into the corner, and react when they
// pass somebody, are passed or are spun out. On the racer's model, beside an Animator whose graph has the numbers `turn`,
// `tail`, `nod`, `act` and `spinning` and the triggers `pass_l`, `pass_r`, `passed_l`, `passed_r` and `spin`, which that system
// sets; a reaction's state goes back to waiting by itself, or it plays only once. Only for show: nothing here is read by
// anything that drives a kart or counts a race.
const doing = (value, doc, unit) => pw.float(value, { ...(unit ? { unit } : {}), group: "Doing", doc });

pw.defineComponent("racer_life", {
  kart: pw.object({ group: "Links", doc: "The kart they drive." }),
  body: pw.object({ group: "Links", doc: "That kart's body, whose Animator turns the steering wheel with them." }),
  passFor: pw.float(1.9, { unit: "s", group: "Reactions", doc: "How long their reaction to passing somebody is, both ways alike." }),
  passedFor: pw.float(1.7, { unit: "s", group: "Reactions", doc: "How long their reaction to being passed is." }),
  spinFor: pw.float(2.3, { unit: "s", group: "Reactions", doc: "How long their spin-out is, pulling themselves together included." }),

  turn: doing(0, "How far they steer: 0 straight, 1 the wheel hard to the right, 2 the tightest drift; less than 0 to the left."),
  tail: doing(0, "Where the tail swings, behind the turn: -1 left to 1 right."),
  nod: doing(0, "How far the head is thrown by the kart's speeding up (above 0, back) and braking (below 0, forward)."),
  reaction: pw.int(0, { group: "Doing", doc: "What they are reacting to now: 0 nothing, 1 passing, 2 being passed, 3 spinning out." }),
  side: pw.int(1, { group: "Doing", doc: "The side the other kart is on: -1 left, 1 right." }),
  about: pw.int(0, { group: "Doing", doc: "Whom they last reacted to: the racer (1 to 8) when the game drives, or 8 and the player's number; 0 for nobody." }),
  count: pw.int(0, { group: "Doing", doc: "How many times they have reacted, for whatever goes with one, such as a voice line: when it goes up, `reaction` says to what." }),
  at: doing(0, "How long ago that reaction started.", "s"),
  quiet: doing(0, "How long they won't react to a pass again.", "s"),
  aboutFor: doing(0, "How long they won't react to that same racer again; every pass between the two starts it over.", "s"),
  front: pw.int(0, { group: "Doing", doc: "Who is clearly ahead of them, of those near: a bit for each, numbered as in `about`." }),
  back: pw.int(0, { group: "Doing", doc: "Who is clearly behind them, the same way. Somebody who goes from one to the other passed, or was passed." }),
  act: doing(0, "How much of the reaction to a pass shows over the driving, 0 to 1."),
  spinning: doing(0, "How much of the spin-out shows over everything, 0 to 1."),

  known: pw.int(0, { group: "Last tick", doc: "1 once the numbers below are the kart's." }),
  x: pw.float(0, { unit: "m", group: "Last tick", doc: "Where the kart was, east," }),
  y: pw.float(0, { unit: "m", group: "Last tick", doc: "up" }),
  z: pw.float(0, { unit: "m", group: "Last tick", doc: "and south." }),
  speed: pw.float(0, { unit: "m/s", group: "Last tick", doc: "How fast it went." }),
  spun: pw.float(0, { unit: "s", group: "Last tick", doc: "What was left of a hit's spin." }),
});
