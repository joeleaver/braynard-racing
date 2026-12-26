// The painted signboards: the billboards and the hand-made country signs (components/signboards.ts builds them, and
// data/signboard_faces.ts, written by tools/billboards, says which picture is where). Here, the things in the asset
// library they are made of. A sculpted model or a repainted sheet comes in as a new version, so these ids stay.

/** A country sign's board: what its painter found to paint on (tools/billboards/blanks.py). */
export type Blank = "planks" | "long" | "door" | "pallet" | "ply" | "arrow" | "shave" | "shave_last";
/** A billboard's make: the wide one, the wide one with an end eaten off, and the tall one on a single column. */
export type Hoarding = "wide" | "bitten" | "tall";
/** A picture: the sheet it is on, its place there as shares of the sheet (left, top, width, height), and the model it is for. */
export type Face = { sheet: "ring" | "hand"; model: Hoarding | Blank; rect: [number, number, number, number] };

/** The material that shows each sheet. */
export const SHEETS: Record<Face["sheet"], string> = {
  ring: "01MAR2GEPXJF1F5SPHMQTYQN20",
  hand: "01MAR2GEVWHMZC1ATWQD85GAMF",
};

export const MODELS: Record<Hoarding | Blank | "post", string> = {
  wide: "27Z1Z79Q8VEHV8ACH6BWXGHEYK",
  bitten: "7FDSREF872D9HB2H9SYPKNQYS1",
  tall: "4DZ14Q5397SG51TEKX9GWNGZ47",
  planks: "2C72WBR9QFA3N673BBNNREZRP5",
  long: "7C2F9FHWMDDTXKZRRN78YBYG8R",
  door: "7S80XKEAXF8V88BE04TQ4AK546",
  pallet: "2T97NAF9Y9RXS7J5SDT6X27BTK",
  ply: "59YX0CW2VS0YQPXY36QK4WJEJA",
  arrow: "2DNNH7VKB2M45NCZ7MN2XARJDY",
  shave: "4RQSHX13V370DXM0TNR8BFQ05C",
  shave_last: "4HDJJ2MG6AA9RWZ2Q0AJRT1BFK",
  post: "5YAEG72Z0SWC52NYBGBC2RECKY",
};

/** An upright a kart can hit: where its middle is, its size, and how far it leans back in degrees. */
export type Upright = { at: [number, number, number]; size: [number, number, number]; lean: number };

const wide: Upright[] = [-4.7, -1.6, 1.6, 4.7].flatMap((x): Upright[] => [
  { at: [x, 2, -0.42], size: [0.32, 6, 0.32], lean: 0 },
  // The brace behind, from the ground up to the frame.
  { at: [x, 2.05, -2.08], size: [0.2, 7.7, 0.2], lean: 23.2 },
]);

/** What is solid of each make, as its model has it (tools/billboards/models.py). */
export const UPRIGHTS: Record<Hoarding, Upright[]> = {
  wide,
  bitten: wide,
  tall: [{ at: [0, 3, -0.75], size: [0.9, 8, 0.9], lean: 0 }],
};

/** The lamps along each make's foot. */
export const LAMPS: Record<Hoarding, number> = { wide: 5, bitten: 5, tall: 3 };
