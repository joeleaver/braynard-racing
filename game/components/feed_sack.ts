// A feed sack standing across a course for a race (systems/feed_sacks.ts): drive through it for an item. On the
// root of the "Feed sack" blueprint. It stays while it is empty and only its look goes, so it comes back in its place.
pw.defineComponent("feed_sack", {
  look: pw.object({ doc: "The part that is seen, switched off while the sack is taken." }),
  back: pw.float(0, { unit: "s", doc: "Seconds until a taken sack is back; 0 while it is there." }),
});
