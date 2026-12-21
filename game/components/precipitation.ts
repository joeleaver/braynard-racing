// Rain and snow: a Particles emitter that plays in its weather (systems/weathers.ts, `falls`) and
// keeps over the camera named here, so it always rains where that camera looks; give every camera a
// player looks through one of each (a split screen rains on each half). The Player blueprint carries a
// pair beside its chase camera, naming its seat, so they play only while that player is here.
// Every machine plays the pair of every occupied seat, its own player's or not (a remote player's patch
// falls far off, usually out of sight), until Playweft can tell game code which seat is the local one.
//
// A Particles emitter gives off from a point, and its `radius` is how far along its way each drop is
// born. So the emitter sits `high` metres over the camera, turned upside down (its "up" pointing at
// the ground), with a narrow spread and a radius a little under `high`: the drops are born in a wide
// patch just above the camera and fall almost straight down, in the world, as the camera moves on.
// The Particles card says how they look (systems/precipitation.ts only places, starts and stops it).
pw.defineComponent("precipitation", {
  falls: pw.text("rain", { doc: "What it is: rain or snow. It plays in any weather whose `falls` says the same." }),
  camera: pw.object({ doc: "The camera it keeps over, under the same parent as the emitter (or both at the top level), so their places are in the same frame." }),
  seat: pw.object({ doc: "The seat whose player looks through that camera: it plays only while a player is on it. Empty for a camera that is always looked through (a test scene's one camera)." }),
  high: pw.float(200, { unit: "m", doc: "How far over the camera the emitter sits. The Particles' radius, a little less, is where the drops are born." }),
  ahead: pw.float(10, { unit: "m", doc: "How far ahead of the camera, along the way it faces, the patch they fall on is centred." }),
});
