// A cow of the file that crosses a course while it is raced (systems/hazards.ts): touched, it shoves the kart aside
// and takes no harm. On the root of the "Crossing cow" blueprint. The cows that graze by the lane don't have it.
pw.defineComponent("crossing_cow", {
  look: pw.object({ doc: "The part that is seen, switched off while the cow is in a shed." }),
  number: pw.int(0, { doc: "Which of the file it is, counted from 1; 0 until it has been told." }),
  startled: pw.float(0, { unit: "s", doc: "Seconds left of its little jump, after a kart has touched it." }),
});
