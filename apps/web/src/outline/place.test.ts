import { occurrencesOn, type ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { SYMBOL_SIZE } from "../store/sizes.ts";
import { createStore, newProjectSession } from "../store/store.ts";
import { COLUMN_X, placeNew, ROW_GAP, TOP_Y } from "./place.ts";

// SPEC.md 3.5: a new symbol from the outline goes in its kind's column, at its kind's
// fixed size, below the lowest symbol overlapping that column, and never moves a symbol.

function start() {
  const store = createStore(newProjectSession());
  const diagramId = store.getSession().doc.settings.topDiagramId ?? "";
  let n = 0;
  const entity = (box: { x: number; y: number }) => {
    n += 1;
    const result = store.dispatch({
      type: "addExternalEntity",
      args: { id: `e${n}`, occurrenceId: `o${n}`, diagramId, name: `E${n}`, ...box, width: 120, height: 90 },
    });
    if (!result.ok) throw new Error(result.message);
  };
  return { store, diagramId, entity, doc: () => store.getSession().doc };
}

function snapshot(doc: ProjectDocument) {
  return JSON.stringify(doc.views.occurrences);
}

describe("placeNew", () => {
  test("each kind has its own column, left to right: entities, processes, stores", () => {
    expect(COLUMN_X.externalEntity).toBeLessThan(COLUMN_X.process);
    expect(COLUMN_X.process).toBeLessThan(COLUMN_X.dataStore);
    // The columns do not overlap, so a symbol in one never pushes another column down.
    expect(COLUMN_X.externalEntity + SYMBOL_SIZE.externalEntity.width).toBeLessThan(COLUMN_X.process);
    expect(COLUMN_X.process + SYMBOL_SIZE.process.width).toBeLessThan(COLUMN_X.dataStore);
  });

  test("the first symbol in an empty column goes at the top, at its kind's size", () => {
    const { doc, diagramId } = start();
    expect(placeNew(doc(), diagramId, "externalEntity")).toEqual({
      x: COLUMN_X.externalEntity, y: TOP_Y, ...SYMBOL_SIZE.externalEntity,
    });
    expect(placeNew(doc(), diagramId, "dataStore")).toEqual({ x: COLUMN_X.dataStore, y: TOP_Y, ...SYMBOL_SIZE.dataStore });
  });

  test("process 0 sits in the process column, so a process goes below it", () => {
    const { doc, diagramId } = start();
    const [zero] = occurrencesOn(doc(), diagramId);
    expect(placeNew(doc(), diagramId, "process")).toEqual({
      x: COLUMN_X.process, y: (zero?.y ?? 0) + (zero?.height ?? 0) + ROW_GAP, ...SYMBOL_SIZE.process,
    });
  });

  test("goes below the lowest symbol whose span overlaps the column, wherever it was added", () => {
    const { doc, diagramId, entity } = start();
    entity({ x: COLUMN_X.externalEntity, y: 0 });
    entity({ x: COLUMN_X.externalEntity + 60, y: 400 }); // half in the column, lowest
    entity({ x: COLUMN_X.externalEntity, y: 200 });
    expect(placeNew(doc(), diagramId, "externalEntity").y).toBe(400 + 90 + ROW_GAP);
  });

  test("ignores a symbol that only touches the column's edge or lies in another column", () => {
    const { doc, diagramId, entity } = start();
    entity({ x: COLUMN_X.dataStore - 120, y: 600 }); // its right edge touches the store column
    expect(placeNew(doc(), diagramId, "dataStore").y).toBe(TOP_Y);
  });

  test("looks only at the given diagram", () => {
    const { doc, entity } = start();
    entity({ x: COLUMN_X.externalEntity, y: 900 });
    expect(placeNew(doc(), "another", "externalEntity").y).toBe(TOP_Y);
  });

  test("never moves a symbol: the document's occurrences are unchanged", () => {
    const { doc, diagramId, entity } = start();
    entity({ x: COLUMN_X.externalEntity, y: 0 });
    const before = snapshot(doc());
    placeNew(doc(), diagramId, "externalEntity");
    placeNew(doc(), diagramId, "process");
    expect(snapshot(doc())).toBe(before);
  });

  test("a symbol placed this way does not overlap any other in its column", () => {
    const { doc, diagramId, entity, store } = start();
    entity({ x: COLUMN_X.externalEntity + 30, y: 50 });
    const box = placeNew(doc(), diagramId, "externalEntity");
    store.dispatch({ type: "addExternalEntity", args: { id: "new", occurrenceId: "newo", diagramId, name: "N", ...box } });
    const all = occurrencesOn(doc(), diagramId);
    const added = all.find((o) => o.id === "newo");
    for (const o of all) {
      if (o === added || added === undefined) continue;
      const apart = o.x + o.width <= added.x || added.x + added.width <= o.x ||
        o.y + o.height <= added.y || added.y + added.height <= o.y;
      expect(apart).toBe(true);
    }
  });
});
