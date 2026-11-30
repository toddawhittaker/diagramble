import type { Command, ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { describeWith, type Finding, type RuleDefinition } from "../finding.ts";
import { buildDocument, reverseKeyOrder } from "../testing.ts";
import { balancingRules } from "./balancing.ts";

// "comes from" is spelled with an escape because scripts/check-boundaries.mjs reads a quoted
// word ending in "from" as the start of an import.
const COMES_FROM = "comes fro\u006d";

const box = { x: 0, y: 0, width: 120, height: 80 };
const once = (dataId: string) => ({ dataId, occurs: "once" as const, limit: null });

// A shop. "Order" is made of "Contact" (Name, Phone) and "Line" (Item, Quantity); the
// customer sends an Order to process 0 and gets a Receipt back. Level 0 has processes p1
// and p2, and both inherited flows are still unattached at their inner ends.
const base: Command[] = [
  { type: "createProject", args: { name: "Shop System", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
  { type: "addExternalEntity", args: { id: "ee-c", occurrenceId: "o-c-ctx", diagramId: "d-ctx", name: "Customer", ...box } },
  { type: "defineData", args: { id: "de-name", dataKind: "element", name: "Name" } },
  { type: "defineData", args: { id: "de-phone", dataKind: "element", name: "Phone" } },
  { type: "defineData", args: { id: "de-item", dataKind: "element", name: "Item" } },
  { type: "defineData", args: { id: "de-qty", dataKind: "element", name: "Quantity" } },
  { type: "defineData", args: { id: "de-receipt", dataKind: "element", name: "Receipt" } },
  { type: "defineData", args: { id: "st-contact", dataKind: "structure", name: "Contact" } },
  { type: "defineData", args: { id: "st-line", dataKind: "structure", name: "Line" } },
  { type: "defineData", args: { id: "st-order", dataKind: "structure", name: "Order" } },
  { type: "setComposition", args: { structureId: "st-contact", components: [once("de-name"), once("de-phone")] } },
  { type: "setComposition", args: { structureId: "st-line", components: [once("de-item"), once("de-qty")] } },
  { type: "setComposition", args: { structureId: "st-order", components: [once("st-contact"), once("st-line")] } },
  { type: "addFlow", args: { id: "f-order", routeId: "r-order", diagramId: "d-ctx", sourceId: "ee-c", targetId: "p0", dataId: "st-order" } },
  { type: "addFlow", args: { id: "f-receipt", routeId: "r-receipt", diagramId: "d-ctx", sourceId: "p0", targetId: "ee-c", dataId: "de-receipt" } },
  { type: "expandProcess", args: {
    processId: "p0", diagramId: "d-l0",
    flowIds: { "f-order": { flowId: "f0-order", routeId: "r0-order" }, "f-receipt": { flowId: "f0-receipt", routeId: "r0-receipt" } },
    occurrenceIds: { "ee-c": "o-c-l0" },
  } },
  { type: "addProcess", args: { id: "p1", occurrenceId: "o-p1", diagramId: "d-l0", name: "Take Order", ...box } },
  { type: "addProcess", args: { id: "p2", occurrenceId: "o-p2", diagramId: "d-l0", name: "Send Receipt", ...box } },
];

// The inherited flows attached, and an internal flow from p1 to p2: balanced.
const attached: Command[] = [
  ...base,
  { type: "reconnectFlow", args: { flowId: "f0-order", end: "target", elementId: "p1" } },
  { type: "reconnectFlow", args: { flowId: "f0-receipt", end: "source", elementId: "p2" } },
  { type: "addFlow", args: { id: "f0-line", routeId: "r0-line", diagramId: "d-l0", sourceId: "p1", targetId: "p2", dataId: "st-line" } },
];

// The Order split on level 0 into a Contact flow and a Line flow.
const split: Command[] = [
  ...attached,
  { type: "setFlowData", args: { flowId: "f0-order", dataId: "st-contact" } },
  { type: "addFlow", args: { id: "f0-line-in", routeId: "r0-line-in", diagramId: "d-l0", sourceId: "ee-c", targetId: "p1", dataId: "st-line" } },
];

type Found = Omit<Finding, "ruleId" | "severity">;

function rule(id: string): RuleDefinition {
  const found = balancingRules.find((r) => r.id === id);
  if (found === undefined) throw new Error(`No rule ${id}`);
  return found;
}

/** Every balancing finding, keyed by rule id, leaving out rules that found nothing. */
function findings(doc: ProjectDocument): Record<string, Found[]> {
  const result: Record<string, Found[]> = {};
  for (const r of balancingRules) {
    const found = r.check(doc);
    if (found.length > 0) result[r.id] = found;
  }
  return result;
}

const check = (commands: Command[]) => findings(buildDocument(commands));

function message(id: string, found: Found): string {
  return describeWith(rule(id), { ...found, ruleId: id, severity: rule(id).defaultSeverity }).message;
}

describe("balancing: the catalogue entries (SPEC.md section 5.5)", () => {
  test("BAL-01 and BAL-02 are errors, BAL-03 and BAL-04 warnings", () => {
    expect(balancingRules.map((r) => [r.id, r.defaultSeverity])).toEqual([
      ["BAL-01", "error"], ["BAL-02", "error"], ["BAL-03", "warning"], ["BAL-04", "warning"],
    ]);
  });

  test("templates carry no quote marks of their own", () => {
    for (const r of balancingRules) expect(`${r.message}${r.reason}${r.fix}`).not.toMatch(/["']/);
  });
});

describe("balancing: what balances (SPEC.md section 5.5)", () => {
  test("an inherited flow's unattached end counts as inside, so a new expansion balances", () => {
    expect(check(base)).toEqual({});
  });

  test("the same data on both levels balances, and a flow between two child processes is not on the edge", () => {
    expect(check(attached)).toEqual({});
  });

  test("a flow split into parts on the child diagram balances through the dictionary", () => {
    expect(check(split)).toEqual({});
  });

  test("the result does not depend on the order of the document's keys", () => {
    const doc = buildDocument(split.slice(0, -1));
    expect(findings(reverseKeyOrder(doc))).toEqual(findings(doc));
  });
});

describe("BAL-01 and BAL-02: data missing from the child diagram", () => {
  test("a split flow with one part dropped names the missing part", () => {
    const found = check(split.slice(0, -1));
    expect(found).toEqual({
      "BAL-01": [{
        elementIds: ["p0", "st-order", "st-line"],
        diagramId: "d-l0",
        values: { data: "Order", process: "Shop System", missing: "\"Line\"" },
      }],
    });
    expect(message("BAL-01", found["BAL-01"]![0]!)).toBe(
      "\"Order\" enters \"Shop System\" on the parent diagram but does not fully enter this diagram. Missing: \"Line\".",
    );
  });

  test("a wholly missing flow names the definition itself", () => {
    const found = check([...attached, { type: "deleteElement", args: { elementId: "f0-order" } }]);
    expect(found).toEqual({
      "BAL-01": [{
        elementIds: ["p0", "st-order"],
        diagramId: "d-l0",
        values: { data: "Order", process: "Shop System", missing: "\"Order\"" },
      }],
    });
  });

  test("missing parts are the largest wholly missing components, in composition order", () => {
    // Only Name crosses: Contact is partly there, so Phone is named; Line is wholly missing.
    const found = check([...attached, { type: "setFlowData", args: { flowId: "f0-order", dataId: "de-name" } }]);
    expect(found).toEqual({
      "BAL-01": [{
        elementIds: ["p0", "st-order", "de-phone", "st-line"],
        diagramId: "d-l0",
        values: { data: "Order", process: "Shop System", missing: "\"Phone\", \"Line\"" },
      }],
    });
  });

  test("an output missing from the child diagram is BAL-02", () => {
    const found = check([...attached, { type: "deleteElement", args: { elementId: "f0-receipt" } }]);
    expect(found).toEqual({
      "BAL-02": [{
        elementIds: ["p0", "de-receipt"],
        diagramId: "d-l0",
        values: { data: "Receipt", process: "Shop System", missing: "\"Receipt\"" },
      }],
    });
    expect(message("BAL-02", found["BAL-02"]![0]!)).toBe(
      "\"Receipt\" leaves \"Shop System\" on the parent diagram but does not fully leave this diagram. Missing: \"Receipt\".",
    );
  });

  test("an unnamed missing part is written as the unnamed data definition", () => {
    const found = check([
      ...attached,
      { type: "rename", args: { elementId: "st-line", name: "" } },
      { type: "setFlowData", args: { flowId: "f0-order", dataId: "st-contact" } },
    ]);
    expect(found["BAL-01"]?.[0]?.values.missing).toBe("the unnamed data definition");
  });
});

describe("balancing: names in values are trimmed, like every other rule's (SPEC.md section 5.1)", () => {
  test("a name with spaces around it is written without them", () => {
    const doc = buildDocument([...attached, { type: "deleteElement", args: { elementId: "f0-receipt" } }]);
    for (const id of ["p0", "de-receipt"]) {
      const element = doc.elements[id];
      if (element === undefined) throw new Error(`no ${id}`);
      element.name = `  ${element.name} `;
    }
    expect(findings(doc)["BAL-02"]?.[0]?.values).toEqual({ data: "Receipt", process: "Shop System", missing: "\"Receipt\"" });
  });
});

describe("BAL-03: data added on the child diagram", () => {
  test("a flow the parent does not show gives a warning for its definition", () => {
    const found = check([
      ...attached,
      { type: "addExternalEntity", args: { id: "ee-s", occurrenceId: "o-s-l0", diagramId: "d-l0", name: "Supplier", ...box } },
      { type: "defineData", args: { id: "de-price", dataKind: "element", name: "Price List" } },
      { type: "addFlow", args: { id: "f0-price", routeId: "r0-price", diagramId: "d-l0", sourceId: "ee-s", targetId: "p1", dataId: "de-price" } },
    ]);
    expect(found).toEqual({
      "BAL-03": [{ elementIds: ["p0", "de-price"], diagramId: "d-l0", values: { data: "Price List", process: "Shop System", how: "enters" } }],
    });
    expect(message("BAL-03", found["BAL-03"]![0]!)).toBe(
      "\"Price List\" enters this diagram but not \"Shop System\" on the parent diagram.",
    );
  });

  test("a data store shown above the child diagram is outside, so its flows cross the edge once each way", () => {
    const store: Command[] = [
      ...attached,
      { type: "defineData", args: { id: "de-record", dataKind: "element", name: "Order Record" } },
      { type: "addDataStore", args: { id: "ds-orders", occurrenceId: "o-ds-l0", diagramId: "d-l0", name: "Orders", ...box } },
      { type: "addFlow", args: { id: "f0-save", routeId: "r0-save", diagramId: "d-l0", sourceId: "p1", targetId: "ds-orders", dataId: "de-record" } },
      { type: "addFlow", args: { id: "f0-read", routeId: "r0-read", diagramId: "d-l0", sourceId: "ds-orders", targetId: "p2", dataId: "de-record" } },
    ];
    expect(check(store)).toEqual({});
    const placedAbove = check([
      ...store,
      { type: "placeExisting", args: { occurrenceId: "o-ds-ctx", elementId: "ds-orders", diagramId: "d-ctx", ...box } },
    ]);
    const record = (how: string) => ({
      elementIds: ["p0", "de-record"], diagramId: "d-l0", values: { data: "Order Record", process: "Shop System", how },
    });
    expect(placedAbove).toEqual({ "BAL-03": [record("enters"), record("leaves")] });
    expect(placedAbove["BAL-03"]?.map((f) => message("BAL-03", f))).toEqual([
      "\"Order Record\" enters this diagram but not \"Shop System\" on the parent diagram.",
      "\"Order Record\" leaves this diagram but not \"Shop System\" on the parent diagram.",
    ]);
  });
});

describe("BAL-04: the same data from a different outside element", () => {
  test("a wrong source names both ends", () => {
    const found = check([
      ...attached,
      { type: "addExternalEntity", args: { id: "ee-s", occurrenceId: "o-s-l0", diagramId: "d-l0", name: "Supplier", ...box } },
      { type: "reconnectFlow", args: { flowId: "f0-order", end: "source", elementId: "ee-s" } },
    ]);
    expect(found).toEqual({
      "BAL-04": [{
        elementIds: ["p0", "f0-order", "ee-s", "ee-c"],
        diagramId: "d-l0",
        values: {
          data: "Order", how: COMES_FROM, childEnd: "Supplier", parentEnd: "Customer",
          childEndKind: "external entity", parentEndKind: "external entity",
        },
      }],
    });
    expect(message("BAL-04", found["BAL-04"]![0]!)).toBe(
      "\"Order\" comes from \"Supplier\" here but comes from \"Customer\" on the parent diagram.",
    );
  });

  test("an output to the wrong place says where it goes on both levels", () => {
    const found = check([
      ...attached,
      { type: "addExternalEntity", args: { id: "ee-s", occurrenceId: "o-s-l0", diagramId: "d-l0", name: "Supplier", ...box } },
      { type: "reconnectFlow", args: { flowId: "f0-receipt", end: "target", elementId: "ee-s" } },
    ]);
    expect(found["BAL-04"]).toEqual([{
      elementIds: ["p0", "f0-receipt", "ee-s", "ee-c"],
      diagramId: "d-l0",
      values: {
        data: "Receipt", how: "goes to", childEnd: "Supplier", parentEnd: "Customer",
        childEndKind: "external entity", parentEndKind: "external entity",
      },
    }]);
    expect(message("BAL-04", found["BAL-04"]![0]!)).toBe(
      "\"Receipt\" goes to \"Supplier\" here but goes to \"Customer\" on the parent diagram.",
    );
  });

  test("an unnamed end reads as the unnamed kind of that end", () => {
    const found = check([
      ...attached,
      { type: "addExternalEntity", args: { id: "ee-s", occurrenceId: "o-s-l0", diagramId: "d-l0", name: "Supplier", ...box } },
      { type: "reconnectFlow", args: { flowId: "f0-order", end: "source", elementId: "ee-s" } },
      { type: "rename", args: { elementId: "ee-c", name: "" } },
    ]);
    expect(message("BAL-04", found["BAL-04"]![0]!)).toBe(
      "\"Order\" comes from \"Supplier\" here but comes from the unnamed external entity on the parent diagram.",
    );
  });

  test("a parent flow whose other end is unattached is skipped", () => {
    const doc = buildDocument([
      ...attached,
      { type: "addExternalEntity", args: { id: "ee-s", occurrenceId: "o-s-l0", diagramId: "d-l0", name: "Supplier", ...box } },
      { type: "reconnectFlow", args: { flowId: "f0-order", end: "source", elementId: "ee-s" } },
    ]);
    const parentFlow = doc.elements["f-order"];
    if (parentFlow?.kind !== "dataFlow") throw new Error("no parent flow");
    parentFlow.sourceId = null;
    expect(findings(doc)["BAL-04"]).toBeUndefined();
  });
});

// Process p1 expanded below level 0: its flow to p2 keeps p2 as an off-diagram end.
const deeper: Command[] = [
  ...attached,
  { type: "addProcess", args: { id: "p3", occurrenceId: "o-p3", diagramId: "d-l0", name: "File Order", ...box } },
  { type: "expandProcess", args: {
    processId: "p1", diagramId: "d-l1",
    flowIds: { "f0-order": { flowId: "f1-order", routeId: "r1-order" }, "f0-line": { flowId: "f1-line", routeId: "r1-line" } },
    occurrenceIds: { "ee-c": "o-c-l1" },
  } },
  { type: "addProcess", args: { id: "p11", occurrenceId: "o-p11", diagramId: "d-l1", name: "Check Order", ...box } },
  { type: "reconnectFlow", args: { flowId: "f1-order", end: "target", elementId: "p11" } },
  { type: "reconnectFlow", args: { flowId: "f1-line", end: "source", elementId: "p11" } },
];

describe("balancing: an off-diagram end (SPEC.md sections 3.3 and 5.5)", () => {
  test("an off-diagram process is outside, so a flow to it crosses the edge and balances", () => {
    expect(check(deeper)).toEqual({});
  });

  test("a flow moved to a different off-diagram process is BAL-04", () => {
    const found = check([...deeper, { type: "reconnectFlow", args: { flowId: "f1-line", end: "target", elementId: "p3" } }]);
    expect(found).toEqual({
      "BAL-04": [{
        elementIds: ["p1", "f1-line", "p3", "p2"],
        diagramId: "d-l1",
        values: {
          data: "Line", how: "goes to", childEnd: "File Order", parentEnd: "Send Receipt",
          childEndKind: "process", parentEndKind: "process",
        },
      }],
    });
  });
});

describe("balancing: contents through the dictionary (SPEC.md section 5.5)", () => {
  test("a self-containing structure stops safely and still balances its other parts", () => {
    const loop = { type: "setComposition", args: { structureId: "st-contact", components: [once("de-name"), once("st-contact"), once("de-phone")] } } as const;
    expect(check([...split, loop])).toEqual({});
    const found = check([...split, loop, { type: "deleteElement", args: { elementId: "f0-order" } }]);
    expect(found["BAL-01"]?.[0]?.values.missing).toBe("\"Contact\"");
  });

  test("a structure that leads only back to itself counts as one item", () => {
    const found = check([
      ...attached,
      { type: "setComposition", args: { structureId: "st-line", components: [once("st-line")] } },
      { type: "setFlowData", args: { flowId: "f0-order", dataId: "st-contact" } },
    ]);
    expect(found["BAL-01"]?.[0]).toEqual({
      elementIds: ["p0", "st-order", "st-line"],
      diagramId: "d-l0",
      values: { data: "Order", process: "Shop System", missing: "\"Line\"" },
    });
  });

  test("an empty structure counts as a single item", () => {
    const empty = { type: "setComposition", args: { structureId: "st-line", components: [] } } as const;
    expect(check([...split, empty])).toEqual({});
    const found = check([...split.slice(0, -1), empty]);
    expect(found["BAL-01"]?.[0]?.values.missing).toBe("\"Line\"");
  });

  test("renaming a definition changes the label on both levels and still balances", () => {
    expect(check([...split, { type: "rename", args: { elementId: "st-order", name: "Purchase" } }])).toEqual({});
  });
});

describe("balancing: the top diagram (SPEC.md section 3.7)", () => {
  // Process 0 has no flows; level 0 is drawn as a fragment of its own.
  const fragment: Command[] = [
    { type: "createProject", args: { name: "Shop System", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
    { type: "expandProcess", args: { processId: "p0", diagramId: "d-l0", flowIds: {}, occurrenceIds: {} } },
    { type: "addProcess", args: { id: "p1", occurrenceId: "o-p1", diagramId: "d-l0", name: "Take Order", ...box } },
    { type: "addExternalEntity", args: { id: "ee-c", occurrenceId: "o-c-l0", diagramId: "d-l0", name: "Customer", ...box } },
    { type: "defineData", args: { id: "de-order", dataKind: "element", name: "Order" } },
    { type: "addFlow", args: { id: "f0-order", routeId: "r0-order", diagramId: "d-l0", sourceId: "ee-c", targetId: "p1", dataId: "de-order" } },
  ];

  test("a top diagram whose parent has no flows is not balanced", () => {
    const doc = buildDocument(fragment);
    expect(findings(doc)["BAL-03"]).toHaveLength(1);
    doc.settings.topDiagramId = "d-l0";
    expect(findings(doc)).toEqual({});
  });

  test("a top diagram whose parent has flows is balanced against them", () => {
    const doc = buildDocument(split.slice(0, -1));
    doc.settings.topDiagramId = "d-l0";
    expect(findings(doc)["BAL-01"]).toHaveLength(1);
  });
});
