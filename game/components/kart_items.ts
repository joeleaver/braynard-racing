// What a kart holds and what has hit it, in a race with items (systems/items.ts). On every kart beside its Kart
// card, and all of it cleared as a race starts or ends.
const doing = (value, doc, unit) => pw.float(value, { ...(unit ? { unit } : {}), group: "Doing", doc });

pw.defineComponent("kart_items", {
  item: pw.int(0, { group: "Doing", doc: "The item in its slot, counted from 1 in data/items.ts; 0 for none." }),
  reel: doing(0, "Seconds the reel still spins before the item can be used.", "s"),
  had: doing(0, "How long the item has been ready.", "s"),
  wait: doing(0, "How long a rival keeps this item before it thinks of using it.", "s"),
  held: doing(0, "How long the item button has been down; -1 once this press has done its work.", "s"),
  trail: pw.object({ group: "Doing", doc: "The item it holds behind it, which takes one hit from behind." }),
  letGo: pw.object({ group: "Doing", doc: "The egg or rocket it let go of last, which can't hit it until the two have been apart." }),
  row: pw.int(0, { group: "Doing", doc: "The row of sacks it took one from, counted from 1, until it has driven off; 0 for none." }),
  spun: doing(0, "Seconds left of a hit's spin.", "s"),
  spinYaw: doing(0, "The heading a spin started from, and ends on.", "rad"),
  safe: doing(0, "Seconds left in which nothing hits it.", "s"),
  hits: pw.int(0, { group: "Doing", doc: "How many times it has been hit this race." }),
  used: pw.int(0, { group: "Doing", doc: "How many items it has used this race." }),
  ask: pw.int(0, { group: "Asks", doc: "1 while its driver has the item button down." }),
  back: pw.int(0, { group: "Asks", doc: "1 while its driver asks for a throw behind." }),
});
