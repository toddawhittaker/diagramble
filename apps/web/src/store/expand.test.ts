import { applyInSession, childDiagram, findViolations, startSession } from "@diagramble/model";
import { expect, test } from "vitest";
import { expandCommand } from "./expand.ts";
import { contextOnly, shop } from "../canvas/test-fixture.ts";

function counter(): () => string {
  let n = 0;
  return () => `n${(n += 1)}`;
}

// SPEC.md 4.1: the command carries an id for the child diagram and for each flow, route
// and occurrence it makes, and is refused unless they cover exactly what it carries.
test("the model accepts the command and makes the child diagram it names", () => {
  const { store, ids } = contextOnly();
  const command = expandCommand(store.getSession().doc, ids.process0, counter());
  const result = applyInSession(store.getSession(), command, "student");
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(childDiagram(result.session.doc, ids.process0)).toBe(command.args.diagramId);
});

test("names each carried flow once and each placed entity or store once", () => {
  const { store, ids } = contextOnly();
  const command = expandCommand(store.getSession().doc, ids.process0, counter());
  const { args } = command;
  expect(Object.keys(args.flowIds).sort()).toEqual(["f-bill", "f-req"]);
  expect(Object.keys(args.occurrenceIds)).toEqual([ids.owner]);
});

test("a flow to another process gives an id for the flow but no occurrence", () => {
  const { store } = shop();
  const command = expandCommand(store.getSession().doc, "groom", counter());
  const { args } = command;
  expect(Object.keys(args.flowIds)).toEqual(["f-slot"]);
  expect(args.occurrenceIds).toEqual({});
  expect(applyInSession(store.getSession(), command, "student").ok).toBe(true);
});

test("a flow from the process to itself is not carried", () => {
  const { store, child } = shop();
  store.dispatch({
    type: "addProcess",
    args: { id: "inner", occurrenceId: "inner-o", diagramId: child, name: "Check Diary", x: 0, y: 0, width: 160, height: 120 },
  });
  store.dispatch({
    type: "addFlow",
    args: { id: "loop", routeId: "loop-r", diagramId: child, sourceId: "inner", targetId: "inner", dataId: "d-slot" },
  });
  const command = expandCommand(store.getSession().doc, "inner", counter());
  expect(command.args.flowIds).toEqual({});
  expect(applyInSession(startSession(store.getSession().doc), command, "student").ok).toBe(true);
});

test("a flow with an empty far end is not carried, and a store with two flows is placed once", () => {
  const { store, level0 } = shop();
  const run = (command: Parameters<typeof store.dispatch>[0]) => expect(store.dispatch(command).ok).toBe(true);
  // Level 0's copy of Visit Request runs from the Owner to an empty end; attach its source to Groom Pet.
  const open = Object.values(store.getSession().doc.elements).find(
    (e) => e.kind === "dataFlow" && e.diagramId === level0 && e.targetId === null,
  );
  if (open === undefined) throw new Error("no flow with an empty end on level 0");
  run({ type: "reconnectFlow", args: { flowId: open.id, end: "source", elementId: "groom" } });
  run({ type: "addFlow", args: { id: "f-v1", routeId: "r-v1", diagramId: level0, sourceId: "groom", targetId: "visits", dataId: "d-slot" } });
  run({ type: "addFlow", args: { id: "f-v2", routeId: "r-v2", diagramId: level0, sourceId: "visits", targetId: "groom", dataId: "d-slot" } });
  const command = expandCommand(store.getSession().doc, "groom", counter());
  expect(Object.keys(command.args.flowIds).sort()).toEqual(["f-slot", "f-v1", "f-v2"]);
  expect(Object.keys(command.args.occurrenceIds)).toEqual(["visits"]);
  const result = store.dispatch(command);
  expect(result.ok).toBe(true);
  if (result.ok) expect(findViolations(result.session.doc)).toEqual([]);
});
