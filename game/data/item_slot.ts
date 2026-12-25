// The item slot on the race HUD (Design, "The HUD"), top left: a polished metal rim round a dark, glossy well,
// with a drawing of the item in it and no words. While the reel spins the drawings run past; an item held behind
// the kart sits in a lit rim. Drawn by screens/race.ts.
import { box, path, svg } from "@pw/ui";
import { CARROT, EGG, MUD, ROCKET } from "./items";

const INK = "#3A1E08";
const line = { stroke: INK, strokeWidth: 1.3, strokeLinejoin: "round", strokeLinecap: "round" };
const shine = (d) => path({ d, fill: "none", stroke: "#FFFFFFB8", strokeWidth: 1.3, strokeLinecap: "round" });

/** Each item's drawing, in a 24 by 24 square. */
const DRAWN = {
  [EGG]: [
    path({ d: "M12 2.500c4 0 7 5.700 7 10.800a7 7.700 0 0 1-14 0C5 8.200 8 2.500 12 2.500z", fill: "#FFF6E2", ...line }),
    shine("M8 12c.3-2.500 1.300-4.600 2.600-5.700"),
  ],
  [ROCKET]: [
    path({ d: "M6.500 14.500L2.500 18l4 .3.8 3.700 3.200-4z", fill: "#FF7A2E", ...line }),
    path({ d: "M9 11l-5.500 1.500 3 3zM13 15l-1.500 5.500-3-3z", fill: "#5FA83A", ...line }),
    path({ d: "M21.500 2.500c-5.500-.3-10 2.500-13.300 8.200a3.600 3.600 0 0 0 5.100 5.100c5.700-3.300 8.500-7.800 8.200-13.300z", fill: "#FFC531", ...line }),
    path({ d: "M18 4.500l1.500 1.500M14.500 6.500l3 3M11.500 9l3.500 3.500M17.500 6.500L11 13", fill: "none", stroke: "#C9820F", strokeWidth: 1, strokeLinecap: "round" }),
  ],
  [CARROT]: [
    path({ d: "M15 9c-.5-3 .3-5.500 2-7 .6 1.600.6 2.900.2 4.300C18.600 5 20.300 4.300 22 4.500c-.6 2.500-2.700 4.500-7 4.500z", fill: "#5FA83A", ...line }),
    path({ d: "M16.500 7.500c2 2 1.600 4.700-.6 6.400C12 17 7 20 2.500 21.500 4 17 7 12 10.100 8.100c1.700-2.200 4.400-2.600 6.400-.6z", fill: "#FF8A2B", ...line }),
    path({ d: "M9 11.500l2 1.500M12.500 14.500l1.500 1M7 16l1.500 1", fill: "none", stroke: "#C9560F", strokeWidth: 1.200, strokeLinecap: "round" }),
  ],
  [MUD]: [
    path({ d: "M3 15.500c-1.500-2.500.5-4.500 3-4.200C6 7.500 9.500 6.500 11.500 8.500c1.500-3 6-2.500 6 1 3-.3 5 2 4 4.500 1 3-2 5-5 4.200-2 2.300-6 2.300-7.500.3C6 20 3 18.500 3 15.500z", fill: "#7A4A24", ...line }),
    path({ d: "M7 13.500c1-1 2.500-1 3.500-.3M14 12c1-.7 2-.6 3 0", fill: "none", stroke: "#B98253", strokeWidth: 1.300, strokeLinecap: "round" }),
  ],
};
const ORDER = [EGG, ROCKET, CARROT, MUD];
/** How many drawings run past in a second while the reel spins. */
const RUN = 12;

export const ITEM_SLOT_CSS = `
.itemslot { position: absolute; left: 36px; top: 30px; width: 108px; height: 108px; border-radius: 30px; padding: 8px; background: linear-gradient(160deg, #FFFFFF 0%, #B9C4C9 30%, #6E7B82 62%, #DCE4E8 100%); box-shadow: 0 0 0 3px ${INK}, 0 6px 0 3px #0008; }
.itemslot.lit { background: linear-gradient(160deg, #FFF6B8 0%, #FFC531 40%, #D98A12 70%, #FFE48A 100%); }
.itemwell { position: relative; width: 92px; height: 92px; border-radius: 23px; overflow: hidden; background: linear-gradient(180deg, #0E1510, #2C3A31); box-shadow: inset 0 4px 8px #000C; display: flex; align-items: center; justify-content: center; }
.itemgloss { position: absolute; left: 0; top: 0; width: 92px; height: 38px; background: linear-gradient(180deg, #FFFFFF40, #FFFFFF08); }
`;

/** The slot holding `item` (0 for nothing), its reel spinning for `reel` more seconds, and `lit` while it is held behind the kart. */
export function itemSlot(item, reel, lit) {
  // It slows onto the item: the drawings run past by how much of the spin is left, squared.
  const shown = item === 0 ? 0 : reel > 0 ? ORDER[(ORDER.indexOf(item) + Math.floor(reel * reel * RUN)) % ORDER.length] : item;
  return box({ class: lit ? "itemslot lit" : "itemslot" }, [
    box({ class: "itemwell" }, [
      ...(shown > 0 ? [svg({ width: 68, height: 68, viewBox: "0 0 24 24" }, DRAWN[shown])] : []),
      box({ class: "itemgloss" }, []),
    ]),
  ]);
}
