// Where the outline puts a new symbol (docs/SPEC.md section 3.5): one column per kind,
// external entities on the left, processes in the middle and data stores on the right,
// each at a fixed size for its kind. A new symbol goes below the lowest symbol whose
// horizontal span overlaps its column, so it never sits on a symbol and never moves one.
import { occurrencesOn, type ProjectDocument } from "@diagramble/model";
import { SYMBOL_SIZE } from "../store/sizes.ts";

export type PlacedKind = keyof typeof SYMBOL_SIZE;

// The process column starts at 0 so it lines up with process 0, which createProject puts
// at the origin. Each column is 80 from the next.
export const COLUMN_X: Record<PlacedKind, number> = {
  externalEntity: -200,
  process: 0,
  dataStore: 240,
};
export const TOP_Y = 0;
export const ROW_GAP = 40;

export type Box = { x: number; y: number; width: number; height: number };

export function placeNew(doc: ProjectDocument, diagramId: string, kind: PlacedKind): Box {
  const { width, height } = SYMBOL_SIZE[kind];
  const x = COLUMN_X[kind];
  let y = TOP_Y;
  for (const o of occurrencesOn(doc, diagramId)) {
    const overlaps = o.x < x + width && o.x + o.width > x;
    if (overlaps) y = Math.max(y, o.y + o.height + ROW_GAP);
  }
  return { x, y, width, height };
}
