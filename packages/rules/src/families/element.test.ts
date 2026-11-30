import type { Command } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { describeFinding, type Finding } from "../finding.ts";
import { buildDocument } from "../testing.ts";
import { elementRules } from "./element.ts";

const box = { x: 0, y: 0, width: 100, height: 60 };

const create: Command = {
  type: "createProject",
  args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" },
};
const expand: Command = {
  type: "expandProcess",
  args: { processId: "p0", diagramId: "d-l0", flowIds: {}, occurrenceIds: {} },
};
// Process 0 on the context diagram, and an empty level 0 diagram below it.
const start: Command[] = [create, expand];

const process = (id: string, name: string, diagramId = "d-l0"): Command => ({
  type: "addProcess", args: { id, occurrenceId: `o-${id}`, diagramId, name, ...box },
});
const entity = (id: string, name: string, diagramId = "d-l0"): Command => ({
  type: "addExternalEntity", args: { id, occurrenceId: `o-${id}`, diagramId, name, ...box },
});
const store = (id: string, name: string, diagramId = "d-l0"): Command => ({
  type: "addDataStore", args: { id, occurrenceId: `o-${id}`, diagramId, name, ...box },
});
const structure = (id: string, name: string): Command => ({
  type: "defineData", args: { id, dataKind: "structure", name },
});
const dataElement = (id: string, name: string): Command => ({
  type: "defineData", args: { id, dataKind: "element", name },
});
const flow = (id: string, sourceId: string, targetId: string, dataId: string, diagramId = "d-l0"): Command => ({
  type: "addFlow", args: { id, routeId: `r-${id}`, diagramId, sourceId, targetId, dataId },
});
const control = (id: string, targetId: string, name: string, diagramId = "d-l0"): Command => ({
  type: "addControlFlow", args: { id, routeId: `r-${id}`, diagramId, targetId, name },
});
const describeIt = (elementId: string, description: string): Command => ({
  type: "describe", args: { elementId, description },
});

function rule(id: string) {
  const found = elementRules.find((r) => r.id === id);
  if (found === undefined) throw new Error(`No rule ${id}`);
  return found;
}

/** What one rule finds in the document the commands build. */
function found(ruleId: string, commands: Command[]) {
  return rule(ruleId).check(buildDocument(commands));
}

describe("the rule list", () => {
  test("holds the twelve element and connection rules, each once, with the catalogue's default severities", () => {
    expect(elementRules.map((r) => [r.id, r.defaultSeverity])).toEqual([
      ["DFD-01", "error"], ["DFD-02", "error"], ["DFD-03", "error"], ["DFD-04", "error"],
      ["DFD-05", "error"], ["DFD-06", "error"], ["DFD-07", "error"], ["DFD-08", "error"],
      ["DFD-09", "warning"], ["DFD-13", "warning"], ["DFD-14", "warning"], ["DFD-15", "warning"],
    ]);
  });

  test("no template carries a quote mark of its own, and the only placeholders are known values", () => {
    for (const r of elementRules) {
      for (const text of [r.message, r.reason, r.fix]) {
        for (const [, key] of text.matchAll(/\{(\w+)\}/g)) {
          expect(["kind", "name", "data", "how"]).toContain(key);
        }
      }
      expect(r.message).not.toMatch(/["']/);
    }
  });
});

describe("DFD-01: an item has no name (SPEC.md 5.2)", () => {
  test("fires for each kind of nameable item, with the diagram a process or control flow is on", () => {
    const findings = found("DFD-01", [
      ...start,
      process("p1", ""), process("p2", "Fill"),
      entity("ee-a", ""), store("st-a", ""), structure("ds-a", ""), dataElement("de-a", ""),
      control("cf-a", "p2", ""),
    ]);
    expect(findings).toHaveLength(6);
    const by = (id: string) => findings.find((f) => f.elementIds[0] === id);
    expect(by("p1")).toEqual({ elementIds: ["p1"], diagramId: "d-l0", values: { kind: "process" } });
    expect(by("ee-a")).toEqual({ elementIds: ["ee-a"], diagramId: null, values: { kind: "external entity" } });
    expect(by("st-a")).toEqual({ elementIds: ["st-a"], diagramId: null, values: { kind: "data store" } });
    expect(by("ds-a")).toEqual({ elementIds: ["ds-a"], diagramId: null, values: { kind: "data structure" } });
    expect(by("de-a")).toEqual({ elementIds: ["de-a"], diagramId: null, values: { kind: "data element" } });
    expect(by("cf-a")).toEqual({ elementIds: ["cf-a"], diagramId: "d-l0", values: { kind: "control flow" } });
  });

  test("a name of only spaces is empty", () => {
    expect(found("DFD-01", [...start, process("p1", "   ")]).map((f) => f.elementIds)).toEqual([["p1"]]);
  });

  test("process 0 is reported on the context diagram", () => {
    const findings = found("DFD-01", [
      { type: "createProject", args: { name: "", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
    ]);
    expect(findings).toEqual([{ elementIds: ["p0"], diagramId: "d-ctx", values: { kind: "process" } }]);
  });

  test("stays quiet for named items, for data flows (their label is the data) and for diagrams", () => {
    const commands = [
      ...start, process("p1", "Fill"), entity("ee-a", "Buyer"), structure("ds-a", "Order"),
      flow("f-a", "ee-a", "p1", "ds-a"),
    ];
    expect(found("DFD-01", commands)).toEqual([]);
  });
});

describe("DFD-02: two items have the same name (SPEC.md 5.2)", () => {
  test("fires once for a pair, ignoring case and surrounding spaces, first by id", () => {
    const findings = found("DFD-02", [...start, process("p2", "Take Order"), process("p1", " take order ")]);
    expect(findings).toEqual([
      { elementIds: ["p1", "p2"], diagramId: null, values: { kind: "process", name: "take order" } },
    ]);
  });

  test("gives one finding for each pair among three, by id", () => {
    const findings = found("DFD-02", [...start, entity("e3", "Buyer"), entity("e1", "buyer"), entity("e2", "BUYER")]);
    expect(findings.map((f) => f.elementIds)).toEqual([["e1", "e2"], ["e1", "e3"], ["e2", "e3"]]);
    expect(findings.every((f) => f.values.kind === "external entity")).toBe(true);
  });

  test("groups a data structure and a data element together as data definitions", () => {
    const findings = found("DFD-02", [...start, structure("ds-a", "Order"), dataElement("de-a", "order")]);
    expect(findings).toEqual([
      { elementIds: ["de-a", "ds-a"], diagramId: null, values: { kind: "data definition", name: "order" } },
    ]);
  });

  test("two data structures, or two data elements, are named by their own kind", () => {
    expect(found("DFD-02", [...start, structure("ds-a", "Order"), structure("ds-b", "ORDER")]).map((f) => f.values.kind))
      .toEqual(["data structure"]);
    expect(found("DFD-02", [...start, dataElement("de-a", "Order"), dataElement("de-b", "ORDER")]).map((f) => f.values.kind))
      .toEqual(["data element"]);
  });

  test("covers data stores too", () => {
    const findings = found("DFD-02", [...start, store("st-a", "Courses"), store("st-b", "courses")]);
    expect(findings.map((f) => f.values.kind)).toEqual(["data store"]);
  });

  test("stays quiet for different names, the same name across kinds, and empty names", () => {
    expect(
      found("DFD-02", [
        ...start,
        process("p1", "Order"), entity("ee-a", "Order"), store("st-a", "Order"), structure("ds-a", "Order"),
        process("p2", ""), process("p3", ""), entity("ee-b", "  "), entity("ee-c", ""),
        process("p4", "Ship"),
      ]),
    ).toEqual([]);
  });
});

describe("DFD-03: a process produces data from nothing (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), process("p2", "Ship"), structure("ds-a", "Order")];

  test("fires when a process has a data flow out and nothing in", () => {
    expect(found("DFD-03", [...base, flow("f-a", "p1", "p2", "ds-a")])).toEqual([
      { elementIds: ["p1"], diagramId: "d-l0", values: { kind: "process", name: "Take Order" } },
    ]);
  });

  test("stays quiet with a data flow in, a control flow in, or no flows at all", () => {
    expect(found("DFD-03", [...base, flow("f-a", "p1", "p2", "ds-a"), flow("f-b", "p2", "p1", "ds-a")])).toEqual([]);
    expect(found("DFD-03", [...base, flow("f-a", "p1", "p2", "ds-a"), control("cf-a", "p1", "Start of Day")])).toEqual([]);
    expect(found("DFD-03", base)).toEqual([]);
  });

  test("counts a flow that comes from an off-diagram process as a flow in", () => {
    const commands = [
      ...base,
      { type: "expandProcess", args: { processId: "p1", diagramId: "d-l1", flowIds: {}, occurrenceIds: {} } } as Command,
      process("p11", "Check", "d-l1"),
      flow("f-off", "p2", "p11", "ds-a", "d-l1"),
      flow("f-out", "p11", "p2", "ds-a", "d-l1"),
    ];
    expect(found("DFD-03", commands).map((f) => f.elementIds)).toEqual([]);
  });
});

describe("DFD-04: a process receives data and produces nothing (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), process("p2", "Ship"), structure("ds-a", "Order")];

  test("fires when a process has a data flow in and none out", () => {
    expect(found("DFD-04", [...base, flow("f-a", "p1", "p2", "ds-a")])).toEqual([
      { elementIds: ["p2"], diagramId: "d-l0", values: { kind: "process", name: "Ship" } },
    ]);
  });

  test("stays quiet with a flow out, and with only a control flow in", () => {
    expect(found("DFD-04", [...base, flow("f-a", "p1", "p2", "ds-a"), flow("f-b", "p2", "p1", "ds-a")])).toEqual([]);
    expect(found("DFD-04", [...base, control("cf-a", "p1", "Start of Day")])).toEqual([]);
  });

  test("counts the data flow of a diagram below, which has an off-diagram end", () => {
    const commands = [
      ...base,
      { type: "expandProcess", args: { processId: "p1", diagramId: "d-l1", flowIds: {}, occurrenceIds: {} } } as Command,
      process("p11", "Check", "d-l1"),
      flow("f-off", "p11", "p2", "ds-a", "d-l1"),
    ];
    const findings = found("DFD-04", commands);
    expect(findings.map((f) => f.elementIds)).toEqual([["p2"]]);
  });
});

describe("DFD-05: a flow does not start or end at a process (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), entity("ee-a", "Buyer"), store("st-a", "Orders"), structure("ds-a", "Order")];

  test("fires when neither end is a process", () => {
    expect(found("DFD-05", [...base, flow("f-a", "ee-a", "st-a", "ds-a")])).toEqual([
      { elementIds: ["f-a"], diagramId: "d-l0", values: { data: "Order" } },
    ]);
  });

  test("fires when one end is unattached, as left by expandProcess", () => {
    const commands: Command[] = [
      create, entity("ee-a", "Buyer", "d-ctx"), structure("ds-a", "Order"),
      flow("f-ctx", "ee-a", "p0", "ds-a", "d-ctx"),
      {
        type: "expandProcess",
        args: {
          processId: "p0", diagramId: "d-l0",
          flowIds: { "f-ctx": { flowId: "f-l0", routeId: "r-l0" } }, occurrenceIds: { "ee-a": "o-ee-l0" },
        },
      },
    ];
    expect(found("DFD-05", commands)).toEqual([
      { elementIds: ["f-l0"], diagramId: "d-l0", values: { data: "Order" } },
    ]);
  });

  test("stays quiet when one end is a process, whichever the direction", () => {
    expect(
      found("DFD-05", [
        ...base,
        flow("f-a", "ee-a", "p1", "ds-a"), flow("f-b", "p1", "st-a", "ds-a"), flow("f-c", "st-a", "p1", "ds-a"),
      ]),
    ).toEqual([]);
  });

  test("a control flow is not a data flow and is never reported", () => {
    expect(found("DFD-05", [...base, control("cf-a", "p1", "Start of Day")])).toEqual([]);
  });
});

describe("DFD-06: a flow goes back to the same element (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), process("p2", "Ship"), entity("ee-a", "Buyer"), structure("ds-a", "Order")];

  test("fires with the flow first and the element second", () => {
    expect(found("DFD-06", [...base, flow("f-a", "p1", "p1", "ds-a")])).toEqual([
      { elementIds: ["f-a", "p1"], diagramId: "d-l0", values: { kind: "process", data: "Order", name: "Take Order" } },
    ]);
  });

  test("names the kind of the element it loops on", () => {
    const findings = found("DFD-06", [...base, flow("f-a", "ee-a", "ee-a", "ds-a")]);
    expect(findings[0]?.values).toEqual({ kind: "external entity", data: "Order", name: "Buyer" });
  });

  test("stays quiet for a flow between two elements", () => {
    expect(found("DFD-06", [...base, flow("f-a", "p1", "p2", "ds-a")])).toEqual([]);
  });
});

describe("DFD-07: a process has no flows at all (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), process("p2", "Ship"), structure("ds-a", "Order")];

  test("fires for a process with no flows, on the diagram that shows it", () => {
    const findings = found("DFD-07", [...base, flow("f-a", "p1", "p1", "ds-a")]);
    expect(findings.filter((f) => f.diagramId === "d-l0")).toEqual([
      { elementIds: ["p2"], diagramId: "d-l0", values: { kind: "process", name: "Ship" } },
    ]);
  });

  test("fires for process 0 alone on the context diagram", () => {
    expect(found("DFD-07", [create])).toEqual([
      { elementIds: ["p0"], diagramId: "d-ctx", values: { kind: "process", name: "Shop" } },
    ]);
  });

  test("stays quiet for a process with a data flow in or out, or a control flow in", () => {
    const onLevel0 = (commands: Command[]) => found("DFD-07", commands).filter((f) => f.diagramId === "d-l0");
    expect(onLevel0([...base, flow("f-a", "p1", "p2", "ds-a")])).toEqual([]);
    expect(onLevel0([...base, flow("f-a", "p1", "p1", "ds-a"), control("cf-a", "p2", "Start of Day")])).toEqual([]);
  });
});

describe("DFD-08: an external entity has no flows (SPEC.md 5.2)", () => {
  test("fires for an entity with no flows, with no diagram", () => {
    expect(found("DFD-08", [...start, entity("ee-a", "Buyer")])).toEqual([
      { elementIds: ["ee-a"], diagramId: null, values: { kind: "external entity", name: "Buyer" } },
    ]);
  });

  test("stays quiet when a flow touches it on any one diagram", () => {
    const commands = [
      ...start, process("p1", "Take Order"), structure("ds-a", "Order"),
      entity("ee-a", "Buyer", "d-ctx"),
      { type: "placeExisting", args: { occurrenceId: "o-ee-l0", elementId: "ee-a", diagramId: "d-l0", ...box } } as Command,
      flow("f-a", "ee-a", "p0", "ds-a", "d-ctx"),
    ];
    expect(found("DFD-08", commands)).toEqual([]);
  });
});

describe("DFD-09: a data store is only written to or only read from (SPEC.md 5.2)", () => {
  const base = [...start, process("p1", "Take Order"), store("st-a", "Orders"), structure("ds-a", "Order")];

  test("fires with 'written to' when flows go in and none out", () => {
    expect(found("DFD-09", [...base, flow("f-a", "p1", "st-a", "ds-a")])).toEqual([
      { elementIds: ["st-a"], diagramId: null, values: { kind: "data store", name: "Orders", how: "written to" } },
    ]);
  });

  test("fires with the way it is read when flows go out and none in", () => {
    expect(found("DFD-09", [...base, flow("f-a", "st-a", "p1", "ds-a")])[0]?.values.how).toMatch(/^read fro[m]$/);
  });

  test("one finding for a store with several flows the same way", () => {
    const commands = [...base, process("p2", "Ship"), flow("f-a", "p1", "st-a", "ds-a"), flow("f-b", "p2", "st-a", "ds-a")];
    expect(found("DFD-09", commands)).toHaveLength(1);
  });

  test("stays quiet for a store with no flows, and for one written on one diagram and read on another", () => {
    expect(found("DFD-09", base)).toEqual([]);
    const commands = [
      ...base,
      { type: "expandProcess", args: { processId: "p1", diagramId: "d-l1", flowIds: {}, occurrenceIds: {} } } as Command,
      process("p11", "Check", "d-l1"),
      { type: "placeExisting", args: { occurrenceId: "o-st-l1", elementId: "st-a", diagramId: "d-l1", ...box } } as Command,
      flow("f-in", "p1", "st-a", "ds-a"),
      flow("f-out", "st-a", "p11", "ds-a", "d-l1"),
    ];
    expect(found("DFD-09", commands)).toEqual([]);
  });
});

describe("DFD-13: an item has no description (SPEC.md 5.2)", () => {
  test("fires for a process, entity, store, structure and element, with the diagram of a process", () => {
    const findings = found("DFD-13", [
      ...start, process("p1", "Fill"), entity("ee-a", "Buyer"), store("st-a", "Orders"),
      structure("ds-a", "Order"), dataElement("de-a", "Order Date"),
      describeIt("p0", "The shop."),
    ]);
    expect(findings).toHaveLength(5);
    expect(findings.find((f) => f.elementIds[0] === "p1")).toEqual({
      elementIds: ["p1"], diagramId: "d-l0", values: { kind: "process", name: "Fill" },
    });
    expect(findings.find((f) => f.elementIds[0] === "de-a")).toEqual({
      elementIds: ["de-a"], diagramId: null, values: { kind: "data element", name: "Order Date" },
    });
  });

  test("a description of only spaces is empty", () => {
    const findings = found("DFD-13", [...start, describeIt("p0", "The shop."), entity("ee-a", "Buyer"), describeIt("ee-a", "  ")]);
    expect(findings.map((f) => f.elementIds)).toEqual([["ee-a"]]);
  });

  test("stays quiet for described items, and never reports control flows, data flows or diagrams", () => {
    const commands = [
      ...start, process("p1", "Fill"), structure("ds-a", "Order"), flow("f-a", "p1", "p1", "ds-a"),
      control("cf-a", "p1", "Start of Day"),
      describeIt("p0", "The shop."), describeIt("p1", "Fills."), describeIt("ds-a", "An order."),
    ];
    expect(found("DFD-13", commands)).toEqual([]);
  });
});

describe("DFD-14: a process name contains the word and (SPEC.md 5.2)", () => {
  test("fires for the whole word in any case", () => {
    const findings = found("DFD-14", [
      ...start, process("p1", "Check and Ship"), process("p2", "AND"), process("p3", "Fish And Chips"),
    ]);
    expect(findings).toEqual([
      { elementIds: ["p1"], diagramId: "d-l0", values: { kind: "process", name: "Check and Ship" } },
      { elementIds: ["p2"], diagramId: "d-l0", values: { kind: "process", name: "AND" } },
      { elementIds: ["p3"], diagramId: "d-l0", values: { kind: "process", name: "Fish And Chips" } },
    ]);
  });

  test("stays quiet when the letters are part of another word, and for other kinds", () => {
    expect(
      found("DFD-14", [
        ...start, process("p1", "Handle Order"), process("p2", "Brand Sandwich"), process("p3", "Android"),
        entity("ee-a", "Cats and Dogs"), structure("ds-a", "Salt and Pepper"),
      ]),
    ).toEqual([]);
  });
});

describe("DFD-15: a process sends out what it receives (SPEC.md 5.2)", () => {
  const base = [
    ...start, process("p1", "Take Order"), process("p2", "Ship"), entity("ee-a", "Buyer"),
    structure("ds-a", "Order"), structure("ds-b", "Approved Order"),
  ];

  test("fires with the process and the definition, on the process's diagram", () => {
    const commands = [...base, flow("f-in", "ee-a", "p1", "ds-a"), flow("f-out", "p1", "p2", "ds-a")];
    expect(found("DFD-15", commands)).toEqual([
      { elementIds: ["p1", "ds-a"], diagramId: "d-l0", values: { kind: "process", name: "Take Order", data: "Order" } },
    ]);
  });

  test("one finding for each definition, however many flows carry it", () => {
    const commands = [
      ...base,
      flow("f-in", "ee-a", "p1", "ds-a"), flow("f-in2", "ee-a", "p1", "ds-b"),
      flow("f-out", "p1", "p2", "ds-a"), flow("f-out2", "p1", "ee-a", "ds-a"), flow("f-out3", "p1", "p2", "ds-b"),
    ];
    expect(found("DFD-15", commands).map((f) => f.elementIds)).toEqual([["p1", "ds-a"], ["p1", "ds-b"]]);
  });

  test("stays quiet when the output is a different definition, even with the same name", () => {
    expect(found("DFD-15", [...base, flow("f-in", "ee-a", "p1", "ds-a"), flow("f-out", "p1", "p2", "ds-b")])).toEqual([]);
    const twin = [
      ...base, structure("ds-c", "Order"), flow("f-in", "ee-a", "p1", "ds-a"), flow("f-out", "p1", "p2", "ds-c"),
    ];
    expect(found("DFD-15", twin)).toEqual([]);
  });

  test("stays quiet when the same definition passes through two different processes", () => {
    const commands = [...base, flow("f-in", "ee-a", "p1", "ds-a"), flow("f-out", "p2", "ee-a", "ds-a")];
    expect(found("DFD-15", commands)).toEqual([]);
  });
});

describe("the text of a finding (SPEC.md 5.2)", () => {
  const describeFound = (ruleId: string, commands: Command[], index = 0) => {
    const values = found(ruleId, commands)[index];
    if (values === undefined) throw new Error("no finding");
    const finding: Finding = { ruleId, severity: rule(ruleId).defaultSeverity, ...values };
    return describeFinding(finding);
  };

  test("a name is put in double quotes", () => {
    const commands = [...start, process("p1", "Take Order"), process("p2", "Ship"), structure("ds-a", "Order"), flow("f-a", "p1", "p2", "ds-a")];
    expect(describeFound("DFD-03", commands).message).toBe('"Take Order" produces data from nothing.');
    expect(describeFound("DFD-04", commands).message).toBe('"Ship" receives data and produces nothing.');
    expect(describeFound("DFD-13", commands, 0).message).toMatch(/^".+" has no description\.$/);
  });

  test("an unnamed item reads as the unnamed kind, capitalised at the start", () => {
    const commands = [...start, process("p1", ""), process("p2", "Ship"), structure("ds-a", "Order"), flow("f-a", "p1", "p2", "ds-a")];
    expect(describeFound("DFD-03", commands).message).toBe("The unnamed process produces data from nothing.");
    expect(describeFound("DFD-01", commands).message).toBe("This process has no name.");
  });

  test("the store, duplicate and flow messages fill in their values", () => {
    const store1 = [...start, process("p1", "Take"), store("st-a", "Orders"), structure("ds-a", "Order"), flow("f-a", "p1", "st-a", "ds-a")];
    expect(describeFound("DFD-09", store1).message).toBe('"Orders" is only written to.');
    const twins = [...start, entity("e1", "Buyer"), entity("e2", "buyer")];
    expect(describeFound("DFD-02", twins).message).toBe('Two external entity items are both named "Buyer".');
    const loop = [...start, process("p1", "Take"), structure("ds-a", "Order"), flow("f-a", "p1", "p1", "ds-a")];
    expect(describeFound("DFD-06", loop).message).toMatch(/^"Order" flows fro[m] "Take" back to itself\.$/);
    expect(describeFound("DFD-15", [...loop, flow("f-b", "p1", "p1", "ds-a")], 0).message).toBe('"Take" sends out "Order" unchanged.');
  });
});
