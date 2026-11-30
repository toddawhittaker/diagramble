import { applyInSession, startSession, type Command, type ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { buildDiagram, type DiagramView } from "./diagram.ts";
import { contextOnly, shop } from "./test-fixture.ts";
import { boundingBox, contains, CONTROL_FLOW_OFFSET, NOTE_SIZE, type Point, type Rect } from "./geometry.ts";

function flowNamed(view: DiagramView, text: string) {
  const flow = view.flows.find((f) => f.text === text);
  if (flow === undefined) throw new Error(`no flow carrying ${text}`);
  return flow;
}

function setRoute(doc: ProjectDocument, routeId: string, points: { x: number; y: number }[]): ProjectDocument {
  const result = applyInSession(startSession(doc), { type: "setRoute", args: { routeId, points } }, "student");
  if (!result.ok) throw new Error(result.message);
  return result.session.doc;
}

// SPEC.md 3.5: Gane and Sarson symbols, each with its number or label and its name.
describe("symbols", () => {
  test("each occurrence on the diagram is a symbol with its kind, tag, name and size", () => {
    const { store, level0 } = shop();
    const view = buildDiagram(store.getSession().doc, level0);
    const byLabel = Object.fromEntries(view.symbols.map((s) => [s.label, s]));
    expect(Object.keys(byLabel).sort()).toEqual([
      "Data store D1 Visits", "External entity Owner", "Process 1 Book Visit", "Process 2 Groom Pet",
    ]);
    expect(byLabel["Process 1 Book Visit"]).toMatchObject({
      kind: "process", tag: "1", name: "Book Visit", rect: { x: 200, y: 0, width: 160, height: 120 },
    });
    expect(byLabel["Data store D1 Visits"]).toMatchObject({ kind: "dataStore", tag: "D1" });
    expect(byLabel["External entity Owner"]).toMatchObject({ kind: "externalEntity", tag: "" });
  });

  test("a process knows its child diagram, or that it has none", () => {
    const { store, level0, child } = shop();
    const view = buildDiagram(store.getSession().doc, level0);
    expect(view.symbols.find((s) => s.name === "Book Visit")?.childDiagramId).toBe(child);
    expect(view.symbols.find((s) => s.name === "Groom Pet")?.childDiagramId).toBeNull();
  });

  test("an unnamed symbol says so in its accessible name", () => {
    const { store, context, ids } = contextOnly();
    store.dispatch({ type: "rename", args: { elementId: ids.process0, name: "" } });
    const view = buildDiagram(store.getSession().doc, context);
    expect(view.symbols.map((s) => s.label)).toContain("Process 0 unnamed");
  });

  test("a symbol being moved is drawn where it is going, with its size kept", () => {
    const { store, context, ids } = contextOnly();
    const view = buildDiagram(store.getSession().doc, context, new Map([[ids.ownerOnContext, { x: 7, y: 9 }]]));
    expect(view.symbols.find((s) => s.id === ids.ownerOnContext)?.rect).toEqual({ x: 7, y: 9, width: 120, height: 90 });
  });

  test("shows only the symbols of the diagram asked for", () => {
    const { store, context } = shop();
    const view = buildDiagram(store.getSession().doc, context);
    expect(view.symbols.map((s) => s.label).sort()).toEqual(["External entity Owner", "Process 0 Grooming Shop"]);
  });
});

describe("data flows", () => {
  test("run between the edges of the two symbols, labelled with the carried data's name", () => {
    const { store, level0 } = shop();
    const flow = flowNamed(buildDiagram(store.getSession().doc, level0), "Booked Slot");
    expect(flow).toMatchObject({ kind: "dataFlow", sourceId: "book-o", targetId: "groom-o" });
    // Book Visit sits straight above Groom Pet: the line leaves its bottom and meets the other's top.
    expect(flow.points).toEqual([{ x: 280, y: 120 }, { x: 280, y: 300 }]);
    expect(flow.labelAt).toEqual({ x: 280, y: 210 });
    expect(flow.label).toBe("Data flow Booked Slot: from Process 1 Book Visit to Process 2 Groom Pet");
  });

  test("a renamed data definition renames the flow's label", () => {
    const { store, level0 } = shop();
    store.dispatch({ type: "rename", args: { elementId: "d-slot", name: "Slot" } });
    expect(flowNamed(buildDiagram(store.getSession().doc, level0), "Slot").label).toContain("Data flow Slot:");
  });

  test("follow a symbol that is being moved", () => {
    const { store, level0 } = shop();
    const moved = new Map([["groom-o", { x: 600, y: 0 }]]);
    const flow = flowNamed(buildDiagram(store.getSession().doc, level0, moved), "Booked Slot");
    expect(flow.points).toEqual([{ x: 360, y: 60 }, { x: 600, y: 60 }]);
  });

  test("pass through the bend points a route stores", () => {
    const { store, level0 } = shop();
    const doc = setRoute(store.getSession().doc, "r-slot", [{ x: 100, y: 210 }]);
    const flow = flowNamed(buildDiagram(doc, level0), "Booked Slot");
    expect(flow.points).toHaveLength(3);
    expect(flow.points[1]).toEqual({ x: 100, y: 210 });
  });
});

// SPEC.md 3.3 and 3.5: on a child diagram, an end at a process outside is a note such as
// "To Process 2", and an end not yet attached is drawn at the diagram's edge. Neither
// writes anything to the model.
// Two flows between the same two symbols must both be seen, with their labels apart.
describe("flows between the same two symbols", () => {
  function onEdge(rect: Rect, p: Point): boolean {
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
    const inX = p.x >= rect.x - 0.01 && p.x <= rect.x + rect.width + 0.01;
    const inY = p.y >= rect.y - 0.01 && p.y <= rect.y + rect.height + 0.01;
    return (inX && (near(p.y, rect.y) || near(p.y, rect.y + rect.height))) ||
      (inY && (near(p.x, rect.x) || near(p.x, rect.x + rect.width)));
  }

  test("are drawn side by side, each ending on its symbols' edges, with their labels apart", () => {
    const { store, level0 } = shop();
    const run = (command: Command) => expect(store.dispatch(command).ok).toBe(true);
    run({ type: "addFlow", args: { id: "f-done", routeId: "r-done", diagramId: level0, sourceId: "groom", targetId: "book", dataId: "d-done", newDataName: "Groomed" } });
    const view = buildDiagram(store.getSession().doc, level0);
    const there = flowNamed(view, "Booked Slot");
    const back = flowNamed(view, "Groomed");
    const book = view.symbols.find((s) => s.name === "Book Visit")?.rect as Rect;
    const groom = view.symbols.find((s) => s.name === "Groom Pet")?.rect as Rect;
    // Book Visit sits straight above Groom Pet, so the two lines are upright and apart.
    expect(there.points[0]?.x).not.toBe(back.points[1]?.x);
    expect(Math.abs((there.points[0]?.x ?? 0) - (back.points[1]?.x ?? 0))).toBeGreaterThanOrEqual(20);
    for (const [flow, from, to] of [[there, book, groom], [back, groom, book]] as const) {
      expect(onEdge(from, flow.points[0] as Point)).toBe(true);
      expect(onEdge(to, flow.points[1] as Point)).toBe(true);
    }
    expect(Math.abs(there.labelAt.y - back.labelAt.y)).toBeGreaterThanOrEqual(20);
  });

  test("a single flow between two symbols stays on the line between their centres", () => {
    const { store, level0 } = shop();
    const view = buildDiagram(store.getSession().doc, level0);
    const slot = flowNamed(view, "Booked Slot");
    expect(slot.points).toEqual([{ x: 280, y: 120 }, { x: 280, y: 300 }]);
  });

  test("a label that would sit on a symbol moves along its line", () => {
    const { store, level0 } = shop();
    // A store across the middle of the line from Book Visit down to Groom Pet.
    expect(store.dispatch({
      type: "addDataStore",
      args: { id: "mid", occurrenceId: "mid-o", diagramId: level0, name: "Middle", x: 180, y: 182, width: 200, height: 56 },
    }).ok).toBe(true);
    const view = buildDiagram(store.getSession().doc, level0);
    const slot = flowNamed(view, "Booked Slot");
    expect(view.symbols.some((s) => contains(s.rect, slot.labelAt))).toBe(false);
    expect(slot.labelAt.x).toBe(280);
  });
});

describe("ends with no symbol", () => {
  test("an off-diagram end is a note outside the symbols' box, and the inner end is unattached", () => {
    const { store, child } = shop();
    const view = buildDiagram(store.getSession().doc, child);
    const flow = flowNamed(view, "Booked Slot");
    const note = view.ends.find((e) => e.id === flow.targetId);
    const loose = view.ends.find((e) => e.id === flow.sourceId);
    expect(note).toMatchObject({ kind: "offDiagram", text: "To Process 2" });
    expect(note?.rect).toMatchObject({ width: NOTE_SIZE.width, height: NOTE_SIZE.height });
    expect(loose).toMatchObject({ kind: "unattached", text: "" });
    expect(flow.label).toBe("Data flow Booked Slot: from an unattached end to Process 2 Groom Pet (off this diagram)");

    const box = boundingBox(view.symbols.map((s) => s.rect));
    const outside = (r: { x: number; y: number; width: number; height: number }) =>
      r.x + r.width < box.x || r.x > box.x + box.width || r.y + r.height < box.y || r.y > box.y + box.height;
    expect(outside(note?.rect ?? box)).toBe(true);
  });

  test("an end from an outside element is attached to its new occurrence, the other end unattached", () => {
    const { store, child } = shop();
    const view = buildDiagram(store.getSession().doc, child);
    const flow = flowNamed(view, "Visit Request");
    const owner = view.symbols.find((s) => s.name === "Owner");
    expect(flow.sourceId).toBe(owner?.id);
    expect(view.ends.find((e) => e.id === flow.targetId)?.kind).toBe("unattached");
    expect(flow.label).toBe("Data flow Visit Request: from External entity Owner to an unattached end");
  });

  test("a free end is on the side of the box facing the attached end", () => {
    const { store, context, ids } = contextOnly();
    // A second entity makes the box tall, so the Owner sits halfway down its left side.
    store.dispatch({
      type: "addExternalEntity",
      args: { id: "vet", occurrenceId: "vet-c", diagramId: context, name: "Vet", x: -300, y: 400, width: 120, height: 90 },
    });
    const moved = new Map([[ids.ownerOnContext, { x: -300, y: 150 }]]);
    // Two flows from the Owner to an unattached end.
    const view = buildDiagram(unattach(store.getSession().doc, ids.process0), context, moved);
    const owner = view.symbols.find((s) => s.name === "Owner");
    const dots = view.ends.filter((e) => e.kind === "unattached");
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot.rect.x + dot.rect.width).toBeLessThan(owner?.rect.x ?? 0);
    // Stacked, not on top of each other.
    expect(dots[0]?.rect.y).not.toBe(dots[1]?.rect.y);
  });

  test("a free end with a stored point is drawn at that point", () => {
    const { store, child } = shop();
    const before = buildDiagram(store.getSession().doc, child);
    const route = flowNamed(before, "Booked Slot").id;
    const doc = setRoute(store.getSession().doc, route, [{ x: -500, y: -500 }, { x: 900, y: 40 }]);
    const view = buildDiagram(doc, child);
    const flow = flowNamed(view, "Booked Slot");
    expect(view.ends.find((e) => e.id === flow.sourceId)?.rect).toMatchObject({ x: -506, y: -506 });
    expect(view.ends.find((e) => e.id === flow.targetId)?.rect).toMatchObject({ x: 900 - NOTE_SIZE.width / 2 });
  });

  test("leave the model as it was", () => {
    const { store, child } = shop();
    const doc = store.getSession().doc;
    const copy = structuredClone(doc);
    buildDiagram(doc, child);
    expect(doc).toEqual(copy);
  });
});

// A flow whose two ends are both process 0 is impossible, so this test detaches the
// process end by hand to make a context diagram whose flows each have one free end.
function unattach(doc: ProjectDocument, processId: string): ProjectDocument {
  const copy = structuredClone(doc);
  for (const element of Object.values(copy.elements)) {
    if (element.kind !== "dataFlow") continue;
    if (element.sourceId === processId) element.sourceId = null;
    if (element.targetId === processId) element.targetId = null;
  }
  for (const route of Object.values(copy.views.routes)) {
    const flow = copy.elements[route.flowId];
    if (flow?.kind !== "dataFlow") continue;
    if (flow.sourceId === null) route.sourceOccurrenceId = null;
    if (flow.targetId === null) route.targetOccurrenceId = null;
  }
  return copy;
}

describe("control flows", () => {
  test("start a fixed offset above their process and are named for their event", () => {
    const { store, level0 } = shop();
    const view = buildDiagram(store.getSession().doc, level0);
    const flow = flowNamed(view, "Shop Opens");
    expect(flow.kind).toBe("controlFlow");
    expect(flow.targetId).toBe("groom-o");
    expect(flow.points).toEqual([{ x: 280, y: 300 - CONTROL_FLOW_OFFSET }, { x: 280, y: 300 }]);
    expect(view.ends.find((e) => e.id === flow.sourceId)?.kind).toBe("controlStart");
    expect(flow.label).toBe("Control flow Shop Opens: into Process 2 Groom Pet");
  });

  test("several into one process start apart", () => {
    const { store, level0 } = shop();
    store.dispatch({ type: "addControlFlow", args: { id: "c-two", routeId: "r-two", diagramId: level0, targetId: "groom", name: "" } });
    const view = buildDiagram(store.getSession().doc, level0);
    const starts = view.flows.filter((f) => f.kind === "controlFlow").map((f) => f.points[0]?.x);
    expect(new Set(starts).size).toBe(2);
    expect(view.flows.find((f) => f.id === "r-two")?.label).toBe("Control flow unnamed: into Process 2 Groom Pet");
  });
});

test("an empty diagram draws nothing", () => {
  const { store } = contextOnly();
  expect(buildDiagram(store.getSession().doc, "no-such-diagram")).toEqual({ symbols: [], ends: [], flows: [] });
});
