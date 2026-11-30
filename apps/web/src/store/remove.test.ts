import { apply, childDiagram, occurrencesOn, type ProjectDocument } from "@diagramble/model";
import { expect, test } from "vitest";
import { shop } from "../canvas/test-fixture.ts";
import { deleteProcess, deleteProcessQuestion, removeFromDiagram } from "./remove.ts";

// SPEC.md 3.5: removing the last occurrence of an entity or store leaves it in the model.
const ownerOn = (doc: ProjectDocument, diagramId: string) =>
  occurrencesOn(doc, diagramId).filter((o) => o.elementId === "owner").map((o) => o.id);

test("an external entity leaves this diagram with its flows and stays in the project", () => {
  const { store, level0 } = shop();
  const step = removeFromDiagram(store.getSession().doc, level0, "owner", ownerOn(store.getSession().doc, level0), store.dispatch);
  expect(step).toEqual({
    type: "removed",
    message: "Removed Owner and its 3 flows from this diagram; Owner is still in the project.",
  });
  const doc = store.getSession().doc;
  expect(doc.elements["owner"]).toBeDefined();
  expect(occurrencesOn(doc, level0).some((o) => o.elementId === "owner")).toBe(false);
});

test("a data store with no flows is removed without mention of flows", () => {
  const { store, level0 } = shop();
  const step = removeFromDiagram(store.getSession().doc, level0, "visits", ["visits-o"], store.dispatch);
  expect(step).toEqual({
    type: "removed",
    message: "Removed D1 Visits from this diagram; D1 Visits is still in the project.",
  });
});

test("every symbol of the item on this diagram goes, and only on this diagram", () => {
  const { store, level0 } = shop();
  const placed = store.dispatch({
    type: "placeExisting",
    args: { occurrenceId: "visits-2", diagramId: level0, elementId: "visits", x: 800, y: 0, width: 200, height: 56 },
  });
  expect(placed.ok).toBe(true);
  removeFromDiagram(store.getSession().doc, level0, "visits", ["visits-o", "visits-2"], store.dispatch);
  expect(occurrencesOn(store.getSession().doc, level0).some((o) => o.elementId === "visits")).toBe(false);
});

test("removing one of two symbols of an item leaves the other, and says the item is still here", () => {
  const { store, level0 } = shop();
  store.dispatch({
    type: "placeExisting",
    args: { occurrenceId: "visits-2", diagramId: level0, elementId: "visits", x: 800, y: 0, width: 200, height: 56 },
  });
  const step = removeFromDiagram(store.getSession().doc, level0, "visits", ["visits-2"], store.dispatch);
  expect(step).toEqual({ type: "removed", message: "Removed one symbol of D1 Visits; D1 Visits is still on this diagram." });
  expect(occurrencesOn(store.getSession().doc, level0).filter((o) => o.elementId === "visits").map((o) => o.id)).toEqual(["visits-o"]);
});

test("a process asks to be confirmed and changes nothing yet", () => {
  const { store, level0 } = shop();
  const before = store.getSession().doc;
  expect(removeFromDiagram(before, level0, "groom", ["groom-o"], store.dispatch)).toEqual({ type: "confirm" });
  expect(store.getSession().doc).toBe(before);
});

test("a process the model will not delete gives the model's reason", () => {
  const { store, context, ids } = shop();
  const doc = store.getSession().doc;
  const trial = apply(doc, { type: "deleteElement", args: { elementId: ids.process0 } }, "student");
  expect(trial.ok).toBe(false);
  const step = removeFromDiagram(doc, context, ids.process0, [], store.dispatch);
  expect(step).toEqual({ type: "refused", message: trial.ok ? "" : trial.message });
});

test("deleting a confirmed process says whether its child diagram went too", () => {
  const { store } = shop();
  expect(childDiagram(store.getSession().doc, "book")).not.toBeNull();
  expect(deleteProcess("book", "1 Book Visit", true, store.dispatch)).toEqual({
    ok: true, message: "Deleted the process 1 Book Visit and its child diagram.",
  });
  expect(deleteProcess("groom", "2 Groom Pet", false, store.dispatch)).toEqual({
    ok: true, message: "Deleted the process 2 Groom Pet.",
  });
  expect(deleteProcess("groom", "2 Groom Pet", false, store.dispatch).ok).toBe(false);
});

test("the question names the process and says what goes with it", () => {
  expect(deleteProcessQuestion("2 Groom Pet", false)).toEqual({
    heading: "Delete the process 2 Groom Pet?",
    body: "The process is deleted from the project, with the flows that touch it.",
    confirm: "Delete the process",
  });
  expect(deleteProcessQuestion("1 Book Visit", true).body).toMatch(/with its child diagram/);
});
