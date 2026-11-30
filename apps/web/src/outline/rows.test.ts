import { childDiagram, findViolations, type Command } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { createStore, newProjectSession } from "../store/store.ts";
import { expandCommand } from "./expand.ts";
import {
  buildOutline, controlSentence, dataOptions, endOptions, flowSentence, itemLabel, itemSentence, NOT_ATTACHED,
} from "./rows.ts";

// BRIEFS section 4 and SPEC.md 3.3 to 3.5: one line per item shown on the diagram and per
// flow on it; "in" and "out" count this diagram's data flows; labels carry numbers.

function project() {
  const store = createStore(newProjectSession());
  const doc = () => store.getSession().doc;
  const context = doc().settings.topDiagramId ?? "";
  const zero = Object.values(doc().elements).find((e) => e.kind === "process")?.id ?? "";
  let n = 0;
  const id = () => `id${(n += 1)}`;
  const run = (command: Command) => {
    const result = store.dispatch(command);
    if (!result.ok) throw new Error(result.message);
  };
  const box = { x: 0, y: 0, width: 100, height: 50 };
  const node = (type: string, diagramId: string, name: string) => {
    const elementId = id();
    run({ type, args: { id: elementId, occurrenceId: id(), diagramId, name, ...box } });
    return elementId;
  };
  const flow = (diagramId: string, sourceId: string, targetId: string, data: string) => {
    const flowId = id();
    run({ type: "addFlow", args: { id: flowId, routeId: id(), diagramId, sourceId, targetId, dataId: id(), newDataName: data } });
    return flowId;
  };
  return { store, doc, context, zero, id, run, node, flow };
}

describe("buildOutline", () => {
  test("lists the items shown, entities then processes then stores, with in and out counts", () => {
    const p = project();
    p.run({ type: "rename", args: { elementId: p.zero, name: "Run Shop" } });
    const client = p.node("addExternalEntity", p.context, "Client");
    const bank = p.node("addExternalEntity", p.context, "Bank");
    p.flow(p.context, client, p.zero, "Order");
    p.flow(p.context, p.zero, client, "Receipt");
    p.flow(p.context, p.zero, bank, "Payment");
    const { items, flows } = buildOutline(p.doc(), p.context);
    expect(items.map((i) => [i.label, i.flowsIn, i.flowsOut])).toEqual([
      ["Bank", 1, 0],
      ["Client", 1, 1],
      ["0 Run Shop", 1, 2],
    ]);
    // Each flow has two ends, so the "in" figures and the "out" figures both add up to the flows.
    expect(items.reduce((s, i) => s + i.flowsIn, 0)).toBe(flows.length);
    expect(items.reduce((s, i) => s + i.flowsOut, 0)).toBe(flows.length);
    expect(flows.map((f) => [f.dataName, f.fromLabel, f.toLabel])).toEqual([
      ["Order", "Client", "0 Run Shop"],
      ["Payment", "0 Run Shop", "Bank"],
      ["Receipt", "0 Run Shop", "Client"],
    ]);
  });

  test("names an unnamed item by its kind, and labels a store D1", () => {
    const p = project();
    const store = p.node("addDataStore", p.context, "");
    p.node("addExternalEntity", p.context, "");
    const { items } = buildOutline(p.doc(), p.context);
    expect(items.map((i) => i.label)).toEqual(["Unnamed external entity", "0 Untitled project", "D1 Unnamed data store"]);
    expect(itemLabel(p.doc(), store)).toBe("D1 Unnamed data store");
  });

  test("orders processes by number part by part, so 10 comes after 9", () => {
    const p = p0Expanded();
    for (let i = 0; i < 10; i += 1) p.node("addProcess", p.level0, `P${i + 1}`);
    const labels = buildOutline(p.doc(), p.level0).items.map((i) => i.label);
    expect(labels.slice(-2)).toEqual(["9 P9", "10 P10"]);
  });

  test("an entity shown twice on a diagram is one row with both symbols", () => {
    const p = project();
    const client = p.node("addExternalEntity", p.context, "Client");
    p.run({ type: "placeExisting", args: { occurrenceId: "again", elementId: client, diagramId: p.context, x: 0, y: 300, width: 120, height: 90 } });
    const row = buildOutline(p.doc(), p.context).items.find((i) => i.id === client);
    expect(row?.occurrenceIds).toHaveLength(2);
  });

  test("lists control flows with their event and target", () => {
    const p = project();
    p.run({ type: "addControlFlow", args: { id: "c1", routeId: "r1", diagramId: p.context, targetId: p.zero, name: "End of Day" } });
    const { controlFlows, items } = buildOutline(p.doc(), p.context);
    expect(controlFlows).toEqual([{ id: "c1", name: "End of Day", targetId: p.zero, toLabel: "0 Untitled project" }]);
    // Control flows are not counted as data flows in or out.
    expect(items[0]?.flowsIn).toBe(0);
  });

  test("shows nothing from another diagram", () => {
    const p = project();
    p.node("addExternalEntity", p.context, "Client");
    expect(buildOutline(p.doc(), "elsewhere")).toEqual({ items: [], flows: [], controlFlows: [] });
  });
});

/** A context diagram with Client, process 0 expanded to level 0 with processes 1 and 2. */
function p0Expanded() {
  const p = project();
  const client = p.node("addExternalEntity", p.context, "Client");
  p.flow(p.context, client, p.zero, "Order");
  p.run(expandCommand(p.doc(), p.zero, p.id));
  const level0 = childDiagram(p.doc(), p.zero) ?? "";
  return { ...p, client, level0 };
}

describe("on a child diagram", () => {
  test("an inherited flow's inner end reads Not attached", () => {
    const p = p0Expanded();
    const [flow] = buildOutline(p.doc(), p.level0).flows;
    expect(flow).toMatchObject({ dataName: "Order", fromLabel: "Client", toLabel: NOT_ATTACHED, targetId: null });
    expect(flowSentence(flow!)).toBe("Data flow Order, from Client to Not attached");
  });

  test("a process outside the broken-down one is an end option, marked as outside", () => {
    const p = p0Expanded();
    const one = p.node("addProcess", p.level0, "Take Order");
    const two = p.node("addProcess", p.level0, "Ship");
    p.flow(p.level0, one, two, "Picked Order");
    p.run(expandCommand(p.doc(), one, p.id));
    const child = childDiagram(p.doc(), one) ?? "";
    const options = endOptions(p.doc(), child);
    expect(options).toContainEqual({ id: two, label: "2 Ship (outside this diagram)" });
    // Process 1 itself, which this diagram breaks down, is not an end here.
    expect(options.map((o) => o.id)).not.toContain(one);
    const [flow] = buildOutline(p.doc(), child).flows;
    expect(flow?.toLabel).toBe("2 Ship (outside this diagram)");
  });

  test("the context diagram offers only the items shown on it", () => {
    const p = p0Expanded();
    expect(endOptions(p.doc(), p.context).map((o) => o.label)).toEqual(["Client", "0 Untitled project"]);
  });
});

describe("expandCommand", () => {
  test("is accepted, carries every flow down and leaves a valid document", () => {
    const p = p0Expanded();
    expect(findViolations(p.doc())).toEqual([]);
    const level0 = buildOutline(p.doc(), p.level0);
    expect(level0.items.map((i) => i.label)).toEqual(["Client"]);
    expect(level0.flows).toHaveLength(1);
  });

  test("skips a flow from the process to itself and one with an empty end", () => {
    const p = p0Expanded();
    const one = p.node("addProcess", p.level0, "A");
    p.flow(p.level0, one, one, "Loop");
    // Attach the inherited flow's empty end to process 1 so it is carried, and add a store
    // with two flows so its one occurrence is asked for once.
    const inherited = buildOutline(p.doc(), p.level0).flows.find((f) => f.dataName === "Order");
    p.run({ type: "reconnectFlow", args: { flowId: inherited!.id, end: "target", elementId: one } });
    const store = p.node("addDataStore", p.level0, "Orders");
    p.flow(p.level0, one, store, "Order Record");
    p.flow(p.level0, one, store, "Order Again");
    const command = expandCommand(p.doc(), one, p.id);
    const args = command.args as { flowIds: Record<string, unknown>; occurrenceIds: Record<string, string> };
    expect(Object.keys(args.flowIds)).toHaveLength(3);
    expect(Object.keys(args.occurrenceIds).sort()).toEqual([p.client, store].sort());
    expect(p.store.dispatch(command).ok).toBe(true);
  });
});

test("dataOptions lists named data, sorted without regard to case", () => {
  const p = project();
  const client = p.node("addExternalEntity", p.context, "Client");
  p.flow(p.context, client, p.zero, "order");
  p.flow(p.context, client, p.zero, "Bill");
  p.flow(p.context, client, p.zero, "");
  expect(dataOptions(p.doc()).map((d) => d.name)).toEqual(["Bill", "order"]);
});

test("the sentences read as plain words", () => {
  expect(itemSentence({ id: "a", kind: "externalEntity", name: "Client", label: "Client", occurrenceIds: [], flowsIn: 1, flowsOut: 2, childDiagramId: null }))
    .toBe("External entity Client, 1 flow in, 2 flows out");
  expect(flowSentence({ id: "f", dataId: "d", dataName: "", sourceId: null, targetId: null, fromLabel: "A", toLabel: "B" }))
    .toBe("Data flow carrying unnamed data, from A to B");
  expect(controlSentence({ id: "c", name: "", targetId: "p", toLabel: "1 Bill" })).toBe("Control flow with no event named, to 1 Bill");
  expect(controlSentence({ id: "c", name: "Noon", targetId: "p", toLabel: "1 Bill" })).toBe("Control flow Noon, to 1 Bill");
});
