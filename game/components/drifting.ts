// Something small that drifts in the air round a player: pollen, fireflies, leaves on the wind (systems/drifting.ts).
// It goes on an object with a Particles card, which says how one looks; data/air.ts says how much of it there is by the
// region, the hour, the weather and the wind, and where it is born. The system asks for each one itself
// (`particles.burst`), so the card's rate and burst are 0 and it doesn't play.
//
// A Particles card fades each one out but not in: start its size at 0 and it swells into sight as it is born.
pw.defineComponent("drifting", {
  kind: pw.text("pollen", { doc: "What it is, a row of data/air.ts: pollen, seeds, fireflies, leaves, straw." }),
  camera: pw.object({ doc: "The chase camera it keeps round, at the top level or under a parent at the world's origin." }),
  seat: pw.object({ doc: "The seat whose player looks through that camera: nothing is born while it is empty. Empty for a camera that is always looked through." }),
  share: pw.float(0, { doc: "How much of it is out, 0 to 1, easing as the hour, weather or region changes (kept by systems/drifting.ts)." }),
  clock: pw.float(0, { unit: "s", doc: "Kept on the first of them for all: how long they have run, for where the next is born and when the gusts come (systems/drifting.ts)." }),
  turn: pw.int(0, { doc: "Kept on the first of them for all: whose turn it is this tick (systems/drifting.ts)." }),
});
