import { applyInSession, childDiagram, startSession } from "@diagramble/model";
import { expect, test } from "vitest";
import { expandCommand } from "./expand.ts";
import { contextOnly, shop } from "./fixture.ts";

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
