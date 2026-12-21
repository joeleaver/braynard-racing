// What the time of day and the weather may change beyond the sky itself. They change only what carries
// one of these cards, so an interior's own Ambient Light, or a camera drawing into a texture, keeps the
// values it was given.
pw.defineComponent("daylit", {
  offset: pw.float(0, { unit: "EV", doc: "On a camera: its exposure follows the time of day and the weather (systems/exposure.ts), plus this; above 0 reads darker." }),
});

pw.defineComponent("cloudLight", {
  share: pw.float(1, { doc: "On an Ambient Light: it gives this share of the cloud deck's grey light, from the Weather card's `fill` (systems/cloud_light.ts)." }),
});
