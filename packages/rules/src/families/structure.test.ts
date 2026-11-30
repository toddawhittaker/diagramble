import type { Command, ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { describeFinding, type Finding } from "../finding.ts";
import { getFindings } from "../queries.ts";
import { buildDocument, reverseKeyOrder } from "../testing.ts";
import { structureRules } from "./structure.ts";

const box = { x: 0, y: 0, width: 120, height: 80 };
const create: Command = {
  type: "createProject",
  args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" },
};
const expandRoot: Command = {
  type: "expandProcess",
  args: { processId: "p0", diagramId: "d-l0", flowIds: {}, occurrenceIds: {} },
};

function store(id: string, name: string, diagramId: string): Command {
  return { type: "addDataStore", args: { id, occurrenceId: `o-${id}-${diagramId}`, diagramId, name, ...box } };
}

/** A project whose level 0 diagram shows this many processes, named "Step 1", "Step 2" and so on. */
function withProcesses(count: number, extra: Command[] = []): ProjectDocument {
  const processes = Array.from({ length: count }, (_, i): Command => ({
    type: "addProcess",
    args: { id: `p${i + 1}`, occurrenceId: `o-p${i + 1}`, diagramId: "d-l0", name: `Step ${i + 1}`, ...box },
  }));
  return buildDocument([create, expandRoot, ...processes, ...extra]);
}

function check(ruleId: string, doc: ProjectDocument): Finding[] {
  return getFindings(doc).filter((f) => f.ruleId === ruleId);
}

describe("the structure rules", () => {
  test("are listed in order with the severities of SPEC.md section 5.3", () => {
    expect(structureRules.map((r) => [r.id, r.defaultSeverity])).toEqual([
      ["DFD-10", "error"],
      ["DFD-11", "warning"],
      ["DFD-12", "warning"],
    ]);
  });
});

describe("DFD-10, a data store on the context diagram", () => {
  const doc = buildDocument([create, store("st-a", "Orders", "d-ctx")]);

  test("fires for a store on the context diagram, as the rule's table gives it", () => {
    const [finding, ...rest] = check("DFD-10", doc);
    expect(rest).toEqual([]);
    expect(finding).toEqual({
      ruleId: "DFD-10",
      severity: "error",
      elementIds: ["st-a"],
      diagramId: "d-ctx",
      values: { kind: "data store", name: "Orders" },
    });
    expect(describeFinding(finding as Finding).message).toBe('The context diagram shows the data store "Orders".');
  });

  test("gives one finding per store, not per occurrence", () => {
    const twice = buildDocument([
      create,
      store("st-a", "Orders", "d-ctx"),
      { type: "placeExisting", args: { occurrenceId: "o-again", elementId: "st-a", diagramId: "d-ctx", ...box } },
      store("st-b", "Returns", "d-ctx"),
    ]);
    expect(check("DFD-10", twice).map((f) => f.elementIds)).toEqual([["st-a"], ["st-b"]]);
  });

  test("an unnamed store reads as an unnamed data store", () => {
    const [finding] = check("DFD-10", buildDocument([create, store("st-a", "  ", "d-ctx")]));
    expect(describeFinding(finding as Finding).message).toBe("The context diagram shows an unnamed data store.");
  });

  test("puts the name in the values without the spaces around it", () => {
    const padded = buildDocument([create, store("st-a", "Orders", "d-ctx")]);
    const element = padded.elements["st-a"];
    if (element === undefined) throw new Error("no store");
    element.name = " Orders ";
    expect(check("DFD-10", padded)[0]?.values).toEqual({ kind: "data store", name: "Orders" });
  });

  test("stays quiet for a store on the level 0 diagram only", () => {
    expect(check("DFD-10", withProcesses(3, [store("st-a", "Orders", "d-l0")]))).toEqual([]);
  });

  test("stays quiet when the context diagram shows no store", () => {
    expect(check("DFD-10", buildDocument([create]))).toEqual([]);
  });

  test("stays quiet for an external entity on the context diagram", () => {
    const entity: Command = {
      type: "addExternalEntity",
      args: { id: "ee-a", occurrenceId: "o-ee-a", diagramId: "d-ctx", name: "Buyer", ...box },
    };
    expect(check("DFD-10", buildDocument([create, entity]))).toEqual([]);
  });

  test("gives the same findings when the maps are in the opposite key order", () => {
    expect(check("DFD-10", reverseKeyOrder(doc))).toEqual(check("DFD-10", doc));
  });
});

describe("DFD-11, fewer than three processes", () => {
  test("fires for a level 0 diagram with two, with the count in the finding", () => {
    const [finding, ...rest] = check("DFD-11", withProcesses(2));
    expect(rest).toEqual([]);
    expect(finding).toEqual({
      ruleId: "DFD-11",
      severity: "warning",
      elementIds: ["d-l0"],
      diagramId: "d-l0",
      values: { count: 2 },
    });
    expect(describeFinding(finding as Finding).message).toBe("This diagram has 2 processes. It should have at least three.");
  });

  test("reads '1 process' for a count of one", () => {
    const [finding] = check("DFD-11", withProcesses(1));
    expect(describeFinding(finding as Finding).message).toBe("This diagram has 1 process. It should have at least three.");
  });

  test("fires for a level 0 diagram with none", () => {
    expect(check("DFD-11", withProcesses(0)).map((f) => f.values)).toEqual([{ count: 0 }]);
  });

  test("stays quiet at exactly three", () => {
    expect(check("DFD-11", withProcesses(3))).toEqual([]);
  });

  test("stays quiet for the context diagram, which shows one process", () => {
    expect(check("DFD-11", buildDocument([create]))).toEqual([]);
  });

  test("checks a lower diagram as well", () => {
    const lower = withProcesses(3, [
      {
        type: "expandProcess",
        args: { processId: "p1", diagramId: "d-l1", flowIds: {}, occurrenceIds: {} },
      },
      { type: "addProcess", args: { id: "p11", occurrenceId: "o-p11", diagramId: "d-l1", name: "Part", ...box } },
    ]);
    expect(check("DFD-11", lower).map((f) => [f.diagramId, f.values])).toEqual([["d-l1", { count: 1 }]]);
  });

  test("does not count a process shown on another diagram", () => {
    const lower = withProcesses(3, [
      { type: "expandProcess", args: { processId: "p1", diagramId: "d-l1", flowIds: {}, occurrenceIds: {} } },
    ]);
    expect(check("DFD-11", lower).map((f) => [f.diagramId, f.values])).toEqual([["d-l1", { count: 0 }]]);
  });
});

describe("DFD-12, more than seven processes", () => {
  test("fires for eight, with the count in the finding", () => {
    const [finding, ...rest] = check("DFD-12", withProcesses(8));
    expect(rest).toEqual([]);
    expect(finding).toEqual({
      ruleId: "DFD-12",
      severity: "warning",
      elementIds: ["d-l0"],
      diagramId: "d-l0",
      values: { count: 8 },
    });
    expect(describeFinding(finding as Finding).message).toBe("This diagram has 8 processes. It should have no more than seven.");
  });

  test("stays quiet at exactly seven", () => {
    expect(check("DFD-12", withProcesses(7))).toEqual([]);
  });

  test("stays quiet for a diagram with a few processes", () => {
    expect(check("DFD-12", withProcesses(3))).toEqual([]);
  });

  test("stays quiet on the context diagram", () => {
    expect(check("DFD-12", buildDocument([create]))).toEqual([]);
  });

  test("gives the same findings when the maps are in the opposite key order", () => {
    const doc = withProcesses(8);
    expect(check("DFD-12", reverseKeyOrder(doc))).toEqual(check("DFD-12", doc));
  });
});

describe("the rules' texts", () => {
  test("carry no quote marks and end in full stops", () => {
    for (const rule of structureRules) {
      for (const text of [rule.message, rule.reason, rule.fix]) {
        expect(text).not.toMatch(/["']/);
        expect(text).toMatch(/\.$/);
      }
    }
  });
});
