import { describe, expect, test } from "vitest";
import { SYMBOL_SIZE } from "../store/sizes.ts";
import { shop } from "./test-fixture.ts";
import {
  addControlFlowCommand, addFlowCommand, addSymbolCommand, dataChoices, isSymbolTool, moveToCommand, TOOLS,
} from "./tools.ts";

function counter(): () => string {
  let n = 0;
  return () => `n${(n += 1)}`;
}

// BRIEFS section 3: the six tools of the briefs, in this order, with Move after Select as
// the single-pointer way to move a symbol (WCAG 2.5.7).
test("the strip has the briefs' tools and Move", () => {
  expect(TOOLS.map((t) => t.label)).toEqual(["Select", "Move", "Process", "Data store", "External entity", "Data flow", "Control flow"]);
  expect(TOOLS.filter((t) => isSymbolTool(t.id)).map((t) => t.id)).toEqual(["process", "dataStore", "externalEntity"]);
});

test("moveToCommand centres the symbol on the point and keeps its size", () => {
  expect(moveToCommand({ id: "o", width: 200, height: 56 }, { x: 400.4, y: 300 })).toEqual({
    type: "moveOccurrence",
    args: { occurrenceId: "o", x: 300, y: 272, width: 200, height: 56 },
  });
});

// SPEC.md 4.1: one add command per symbol, at the fixed size for its kind.
describe("addSymbolCommand", () => {
  test.each(["process", "dataStore", "externalEntity"] as const)("a %s is centred on the click at its fixed size", (tool) => {
    const command = addSymbolCommand(tool, { id: "a", occurrenceId: "b", diagramId: "d", name: "  Clerk ", at: { x: 400, y: 300 } });
    const { width, height } = SYMBOL_SIZE[tool];
    expect(command.args).toEqual({
      id: "a", occurrenceId: "b", diagramId: "d", name: "Clerk",
      x: 400 - width / 2, y: 300 - height / 2, width, height,
    });
  });

  test("names the add command for the kind", () => {
    const at = { x: 0, y: 0 };
    const base = { id: "a", occurrenceId: "b", diagramId: "d", name: "", at };
    expect(addSymbolCommand("process", base).type).toBe("addProcess");
    expect(addSymbolCommand("dataStore", base).type).toBe("addDataStore");
    expect(addSymbolCommand("externalEntity", base).type).toBe("addExternalEntity");
  });

  test("lands on whole canvas units when the click is between them", () => {
    const command = addSymbolCommand("process", { id: "a", occurrenceId: "b", diagramId: "d", name: "", at: { x: 100.6, y: 50.2 } });
    expect(command.args).toMatchObject({ x: 21, y: -10 });
  });
});

describe("dataChoices", () => {
  test("lists the dictionary's named data, sorted by name", () => {
    const { store } = shop();
    expect(dataChoices(store.getSession().doc).map((d) => d.name)).toEqual(["Bill", "Booked Slot", "Visit Request"]);
  });
});

// SPEC.md 4.1, addFlow: the ends are the dragged symbols' elements and occurrences.
describe("addFlowCommand", () => {
  test("carries existing data when the name matches, ignoring case", () => {
    const world = shop();
    const doc = world.store.getSession().doc;
    const command = addFlowCommand(doc, { diagramId: world.level0, sourceOccurrenceId: "groom-o", targetOccurrenceId: "visits-o", carries: " booked slot " }, counter());
    expect(command).toEqual({
      type: "addFlow",
      args: {
        id: "n1", routeId: "n2", diagramId: world.level0,
        sourceId: "groom", targetId: "visits", sourceOccurrenceId: "groom-o", targetOccurrenceId: "visits-o",
        dataId: "d-slot",
      },
    });
    expect(world.store.dispatch(command).ok).toBe(true);
  });

  test("names new data when the dictionary has none of that name", () => {
    const world = shop();
    const doc = world.store.getSession().doc;
    const command = addFlowCommand(doc, { diagramId: world.level0, sourceOccurrenceId: "groom-o", targetOccurrenceId: "visits-o", carries: "Groom Notes" }, counter());
    expect(command.args).toMatchObject({ dataId: "n3", newDataName: "Groom Notes" });
    expect(world.store.dispatch(command).ok).toBe(true);
  });
});

describe("addControlFlowCommand", () => {
  test("starts the clicked process with the named event", () => {
    const world = shop();
    const doc = world.store.getSession().doc;
    const command = addControlFlowCommand(doc, { diagramId: world.level0, targetOccurrenceId: "book-o", event: " Shop Closes " }, counter());
    expect(command).toEqual({
      type: "addControlFlow",
      args: { id: "n1", routeId: "n2", diagramId: world.level0, targetId: "book", targetOccurrenceId: "book-o", name: "Shop Closes" },
    });
    expect(world.store.dispatch(command).ok).toBe(true);
  });
});
