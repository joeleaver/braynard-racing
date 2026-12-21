// The chunky clay clouds (art/world/props-lowpoly/cloud-a/b/c.glb, materials/cloud.material.wgsl).
// A Clouds card on the group object says where they drift and how far; a Cloud card on each says its
// size and when it shows. systems/clouds.ts drifts them with the wind, wraps them round the area,
// spreads them into a deck and greys them in cloudy weather. The sun and sky light them, so
// they warm at dusk and darken at night by themselves. The wind moves the group object and its clouds
// wrap round the square below, which is in the world: place the group at the origin when building.
pw.defineComponent("clouds", {
  x0: pw.float(-1800, { unit: "m", doc: "The west edge of the square they drift over, in the world." }),
  z0: pw.float(-1800, { unit: "m", doc: "Its north edge." }),
  size: pw.float(4000, { unit: "m", doc: "How wide the square is. A cloud that drifts off one side comes back on the other." }),
  fade: pw.float(500, { unit: "m", doc: "How far in from the square's edge a cloud grows to its full size, so none pops in or out." }),
  wind: pw.float(7, { unit: "m/s", doc: "How fast they drift." }),
  heading: pw.float(250, { unit: "°", doc: "Which way they drift, clockwise from north (−Z)." }),
  clear: pw.float(0.45, { doc: "The share of the clouds out on a clear day; all of them come out in cloudy weather." }),
  grow: pw.float(6.5, { doc: "How much wider each cloud spreads in cloudy weather, closing them into a deck (taller by its square root)." }),
  beat: pw.int(0, { doc: "Whose turn it is to be looked at this tick (kept by systems/clouds.ts)." }),
});

pw.defineComponent("cloud", {
  width: pw.float(24, { doc: "Its scale across (the models are about 5 m wide, so 24 is about 120 m)." }),
  height: pw.float(18, { doc: "Its scale upward." }),
  cover: pw.float(0.5, { doc: "When it comes out: 0 is out on the clearest day, 1 only under full overcast. Spread them between." }),
  shown: pw.float(1, { doc: "How far out it is, 0 to 1, eased toward what the weather asks (kept by systems/clouds.ts)." }),
});
