import type { Command, ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { describeWith } from "../finding.ts";
import { buildDocument } from "../testing.ts";
import { dictionaryRules } from "./dictionary.ts";

const box = { x: 0, y: 0, width: 120, height: 80 };

// A context diagram with one outside party and no flows. Tests add what they need.
const project: Command[] = [
  { type: "createProject", args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
  { type: "addExternalEntity", args: { id: "ee-a", occurrenceId: "o-a", diagramId: "d-ctx", name: "Buyer", ...box } },
];

const structure = (id: string, name: string): Command => ({ type: "defineData", args: { id, dataKind: "structure", name } });
const element = (id: string, name: string): Command => ({ type: "defineData", args: { id, dataKind: "element", name } });
const compose = (structureId: string, ...parts: string[]): Command => ({
  type: "setComposition",
  args: { structureId, components: parts.map((dataId) => ({ dataId, occurs: "once", limit: null })) },
});
const carry = (dataId: string): Command => ({
  type: "addFlow",
  args: { id: `f-${dataId}`, routeId: `r-${dataId}`, diagramId: "d-ctx", sourceId: "ee-a", targetId: "p0", dataId },
});

const doc = (...commands: Command[]): ProjectDocument => buildDocument([...project, ...commands]);

function rule(id: string) {
  const found = dictionaryRules.find((r) => r.id === id);
  if (found === undefined) throw new Error(`No rule ${id}`);
  return found;
}

const check = (id: string, d: ProjectDocument) => rule(id).check(d);

describe("the dictionary rules as listed (SPEC.md section 5.4)", () => {
  test("DD-01 to DD-03 with their default severities", () => {
    expect(dictionaryRules.map((r) => [r.id, r.defaultSeverity])).toEqual([
      ["DD-01", "warning"], ["DD-02", "error"], ["DD-03", "warning"],
    ]);
  });
});

describe("DD-01: a data structure has no components", () => {
  test("fires on a structure with no components, and describes it", () => {
    const d = doc(structure("ds-a", "Order"), carry("ds-a"));
    const found = check("DD-01", d);
    expect(found).toEqual([{ elementIds: ["ds-a"], diagramId: null, values: { kind: "data structure", name: "Order" } }]);
    const text = describeWith(rule("DD-01"), { ruleId: "DD-01", severity: "warning", ...found[0]! });
    expect(text.message).toBe('"Order" has no contents defined.');
  });

  test("stays quiet for a structure with a component, and for a data element", () => {
    const d = doc(structure("ds-a", "Order"), element("de-a", "Order Date"), compose("ds-a", "de-a"), carry("ds-a"));
    expect(check("DD-01", d)).toEqual([]);
  });

  test("a structure with an empty name is reported with a trimmed, empty name", () => {
    const found = check("DD-01", doc(structure("ds-a", "  ")));
    expect(found[0]?.values).toEqual({ kind: "data structure", name: "" });
    const text = describeWith(rule("DD-01"), { ruleId: "DD-01", severity: "warning", ...found[0]! });
    expect(text.message).toBe("The unnamed data structure has no contents defined.");
  });
});

describe("DD-02: a data structure contains itself", () => {
  test("fires on a structure that contains itself", () => {
    const d = doc(structure("ds-a", "Order"), compose("ds-a", "ds-a"), carry("ds-a"));
    expect(check("DD-02", d)).toEqual([{ elementIds: ["ds-a"], diagramId: null, values: { kind: "data structure", name: "Order" } }]);
  });

  test("fires on both structures of a cycle of two", () => {
    const d = doc(structure("ds-a", "Course Record"), structure("ds-b", "Course Section"), compose("ds-a", "ds-b"), compose("ds-b", "ds-a"));
    expect(check("DD-02", d).map((f) => f.elementIds)).toEqual([["ds-a"], ["ds-b"]]);
  });

  test("handles a cycle of any length, and reports only the structures on it", () => {
    const d = doc(
      structure("ds-a", "A"), structure("ds-b", "B"), structure("ds-c", "C"), structure("ds-d", "D"), structure("ds-e", "E"),
      element("de-x", "X"),
      compose("ds-a", "ds-b", "de-x"), compose("ds-b", "ds-c"), compose("ds-c", "ds-d"), compose("ds-d", "ds-b"),
      compose("ds-e", "ds-a"),
    );
    // A and E lead into the cycle B, C, D but are not on it.
    expect(check("DD-02", d).map((f) => f.elementIds[0]).sort()).toEqual(["ds-b", "ds-c", "ds-d"]);
  });

  test("stays quiet for a structure that ends in elements, even when two parts share a definition", () => {
    const d = doc(
      structure("ds-a", "Order"), structure("ds-b", "Address"), element("de-x", "Street"),
      compose("ds-b", "de-x"), compose("ds-a", "ds-b", "ds-b", "de-x"),
    );
    expect(check("DD-02", d)).toEqual([]);
  });

  test("a message names the structure", () => {
    const [found] = check("DD-02", doc(structure("ds-a", "Order"), compose("ds-a", "ds-a")));
    const text = describeWith(rule("DD-02"), { ruleId: "DD-02", severity: "error", ...found! });
    expect(text.message).toBe('"Order" is defined in terms of itself.');
  });
});

describe("DD-03: a data definition is never used", () => {
  test("fires on a structure and a data element that no flow carries and nothing contains", () => {
    const d = doc(structure("ds-a", "Order"), element("de-a", "Order Date"));
    expect(check("DD-03", d)).toEqual([
      { elementIds: ["ds-a"], diagramId: null, values: { kind: "data structure", name: "Order" } },
      { elementIds: ["de-a"], diagramId: null, values: { kind: "data element", name: "Order Date" } },
    ]);
    const text = describeWith(rule("DD-03"), { ruleId: "DD-03", severity: "warning", ...check("DD-03", d)[1]! });
    expect(text.message).toBe('"Order Date" is defined but never used.');
  });

  test("stays quiet for a definition a flow carries, and for a part of a structure", () => {
    const d = doc(structure("ds-a", "Order"), element("de-a", "Order Date"), compose("ds-a", "de-a"), carry("ds-a"));
    expect(check("DD-03", d)).toEqual([]);
  });

  test("a data element carried directly by a flow is used", () => {
    expect(check("DD-03", doc(element("de-a", "Order Date"), carry("de-a")))).toEqual([]);
  });

  test("a part of an unused structure is itself used, but the structure is not", () => {
    const d = doc(structure("ds-a", "Order"), element("de-a", "Order Date"), compose("ds-a", "de-a"));
    expect(check("DD-03", d).map((f) => f.elementIds)).toEqual([["ds-a"]]);
  });
});
