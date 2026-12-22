// The night sky's big things: the clay moon and its light, the planet's ring, and the stars.
// systems/moon.ts moves and lights them from the clock on the sun (components/daylight.ts).
//
// A Moon card goes on one object that carries both a Sky Body (the moon you see) and a directional Light with
// its disc off (the light it throws), so the two can never come apart. A Far Lit card goes on anything beyond
// the air that the sun lights (that object, the Sky Ring) and keeps it looking right as the cameras open up
// at dusk. A Star Turn card goes on the Star Field.
pw.defineComponent("moon", {
  rise: pw.float(17, { unit: "h", doc: "When its middle comes over the horizon. Before sunset, so it hangs pale in the evening. The sun lights it from one side for most of the night, so it reads as a ball, not a disc; it is full in the small hours." }),
  set: pw.float(8, { unit: "h", doc: "When it goes down. After sunrise, so its light lasts until the sun's takes over and the hour before dawn never goes black." }),
  facing: pw.float(185, { unit: "°", doc: "The compass direction it is highest in, clockwise from north (−Z). The same as the ring's, so it follows the ring's arch." }),
  height: pw.float(20, { unit: "°", doc: "How high it climbs. 20 keeps it low over the road, in sight while driving, and in front of the ring (Joe, 2026-12-22). With the ring's latitude at 48, 42 would put it just outside the ring's outer edge." }),
  lux: pw.float(24, { unit: "lx", doc: "The light it throws once it is well up. A real full moon gives about 0.25 lx; the game's gives far more, so the road can be read at night though the light comes in low." }),
});

pw.defineComponent("farLit", {
  tint: pw.text("#ffffff", { doc: "Its colour, as #rrggbb, laid over its picture." }),
  night: pw.float(1, { doc: "How bright it looks at night: 1 is as bright as a sunlit thing looks at noon." }),
  day: pw.float(1, { doc: "The same by day, when the bright air in front of it pales it as well." }),
});

pw.defineComponent("starTurn", {
  facing: pw.float(5, { unit: "°", doc: "The compass direction of the point the stars turn about: the ring's pole, opposite the way the ring arches." }),
  pole: pw.float(48, { unit: "°", doc: "How high that point is: the ring's latitude." }),
});
