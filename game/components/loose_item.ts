// An item let go of in a race (systems/loose_items.ts): an egg, a hay bale or a slick on the road, or something under
// way. On the root of each one's blueprint, which says its kind; a thing that flies sets off the way its blueprint is
// placed.
pw.defineComponent("loose_item", {
  kind: pw.int(1, { doc: "Which item it is, counted from 1 in data/items.ts." }),
  age: pw.float(0, { unit: "s", group: "Doing", doc: "How long ago it was let go of." }),
  by: pw.int(0, { group: "Doing", doc: "The number of the kart that let it go (its Kart Items card); 0 for nobody." }),
  apart: pw.int(0, { group: "Doing", doc: "1 once it and that kart have been apart: from then on it hits that kart too." }),
  goingX: pw.float(0, { unit: "m/s", group: "Doing", doc: "A rocket's way along the ground, or that of a thing knocked away, east." }),
  goingZ: pw.float(0, { unit: "m/s", group: "Doing", doc: "... and south." }),
  falling: pw.float(0, { unit: "m/s", group: "Doing", doc: "How fast one of those with no ground under it is dropping." }),
  bounces: pw.int(0, { group: "Doing", doc: "The walls a rocket has bounced off." }),
  knocked: pw.float(0, { unit: "s", group: "Doing", doc: "Seconds left of its tumble once a Honk has knocked it away, hitting nobody; 0 for not knocked." }),
  way: pw.int(0, { group: "Along the course", doc: "1 for a tomato, pie or nest going the way the race goes, -1 for the other way; 0 until it has set off." }),
  d: pw.float(0, { unit: "m", group: "Along the course", doc: "How far along the course's line it is." }),
  lane: pw.float(0, { unit: "m", group: "Along the course", doc: "How far right of that line." }),
  chases: pw.int(0, { group: "Along the course", doc: "The number of the kart it is after; 0 for none." }),
  over: pw.float(0, { unit: "s", group: "Along the course", doc: "How long a nest has been over that kart; 0 while it is on its way." }),
});
