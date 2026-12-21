// Rain and snow: a Particles emitter that plays in its weather (systems/weathers.ts, `falls`) and
// keeps over the camera named here, so it always rains where that camera looks; give every camera a
// player looks through one of each (a split screen rains on each half).
//
// A Particles emitter gives off from a point, and its `radius` is how far along its way each drop is
// born. So the emitter sits `high` metres over the camera, turned upside down (its "up" pointing at
// the ground), with a narrow spread and a radius a little under `high`: the drops are born in a wide
// patch just above the camera and fall almost straight down, in the world, as the camera moves on.
// The Particles card says how they look (systems/precipitation.ts only places, starts and stops it).
pw.defineComponent("precipitation", {
  falls: pw.text("rain", { doc: "What it is: rain or snow. It plays in any weather whose `falls` says the same." }),
  camera: pw.object({ doc: "The camera it keeps over: a top-level object (as the chase and free cameras are)." }),
  high: pw.float(200, { unit: "m", doc: "How far over the camera the emitter sits. The Particles' radius, a little less, is where the drops are born." }),
  ahead: pw.float(10, { unit: "m", doc: "How far ahead of the camera, along the way it faces, the patch they fall on is centred." }),
});
