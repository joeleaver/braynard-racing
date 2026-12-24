// A permanent piece of a race track: a tyre wall, a kerb, a grandstand, a fixed arch. Where one stands, the
// race-day dressing (systems/race_dressing.ts) puts nothing: it leaves out the whole slot the piece fills, such
// as the barrier round the outside of that corner, and anything else that would stand in it. On the root of the
// piece, which stands at the scene's root or under a group left at the origin, unturned: its place is read as
// the world's. A track with every slot filled gets no dressing but its closed roads.
pw.defineComponent("race_fixture", {
  fills: pw.oneOf("nothing", "barrier", "kerb", "board", "arch", { doc: "The race-day piece it stands in for, at the corner or line it stands beside." }),
  across: pw.float(2, { unit: "m", doc: "How much ground it takes up along its own X." }),
  along: pw.float(1, { unit: "m", doc: "How much ground it takes up along its own Z." }),
});
