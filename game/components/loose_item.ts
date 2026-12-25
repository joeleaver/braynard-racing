// An item let go of in a race (systems/loose_items.ts): an egg or a mud slick on the road, or a rocket under way.
// On the root of each one's blueprint, which says its kind; a rocket sets off the way its blueprint is placed.
pw.defineComponent("loose_item", {
  kind: pw.int(1, { doc: "Which item it is, counted from 1 in data/items.ts." }),
  age: pw.float(0, { unit: "s", group: "Doing", doc: "How long ago it was let go of." }),
  goingX: pw.float(0, { unit: "m/s", group: "Doing", doc: "A rocket's way along the ground, east." }),
  goingZ: pw.float(0, { unit: "m/s", group: "Doing", doc: "… and south." }),
  falling: pw.float(0, { unit: "m/s", group: "Doing", doc: "How fast a rocket with no ground under it is dropping." }),
  bounces: pw.int(0, { group: "Doing", doc: "The walls it has bounced off." }),
});
