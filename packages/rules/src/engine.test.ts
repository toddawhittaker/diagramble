import { diagramShowing, type Command, type Id, type ProjectDocument } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { compareText, runRules } from "./engine.ts";
import type { Finding, RuleDefinition } from "./finding.ts";
import type { Profile } from "./profile.ts";
import { buildDocument, reverseKeyOrder } from "./testing.ts";

const box = { x: 0, y: 0, width: 120, height: 80 };

// Three diagrams: the context diagram, level 0 (p1, p2) and level 1 of p1 (p11). The
// outside party is shown on all three, and one flow comes down both levels.
const commands: Command[] = [
  { type: "createProject", args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } },
  { type: "addExternalEntity", args: { id: "ee-a", occurrenceId: "o-a-ctx", diagramId: "d-ctx", name: "Buyer", ...box } },
  { type: "defineData", args: { id: "ds-x", dataKind: "structure", name: "Order" } },
  { type: "addFlow", args: { id: "f-ctx", routeId: "r-ctx", diagramId: "d-ctx", sourceId: "ee-a", targetId: "p0", dataId: "ds-x" } },
  { type: "expandProcess", args: {
    processId: "p0", diagramId: "d-l0",
    flowIds: { "f-ctx": { flowId: "f-l0", routeId: "r-l0" } },
    occurrenceIds: { "ee-a": "o-a-l0" },
  } },
  { type: "addProcess", args: { id: "p1", occurrenceId: "o-p1", diagramId: "d-l0", name: "Take Order", ...box } },
  { type: "addProcess", args: { id: "p2", occurrenceId: "o-p2", diagramId: "d-l0", name: "Ship Order", ...box } },
  { type: "reconnectFlow", args: { flowId: "f-l0", end: "target", elementId: "p1" } },
  { type: "expandProcess", args: {
    processId: "p1", diagramId: "d-l1",
    flowIds: { "f-l0": { flowId: "f-l1", routeId: "r-l1" } },
    occurrenceIds: { "ee-a": "o-a-l1" },
  } },
  { type: "addProcess", args: { id: "p11", occurrenceId: "o-p11", diagramId: "d-l1", name: "Check Order", ...box } },
];

const sample = (): ProjectDocument => buildDocument(commands);

type Found = Omit<Finding, "ruleId" | "severity">;

function rule(id: string, defaultSeverity: "error" | "warning", check: (doc: ProjectDocument) => Found[]): RuleDefinition {
  return { id, defaultSeverity, message: "", reason: "", fix: "", check };
}

/** One finding per process, on the diagram that shows it. */
const perProcess = (id: string, severity: "error" | "warning" = "error") =>
  rule(id, severity, (doc) =>
    Object.values(doc.elements)
      .filter((e) => e.kind === "process")
      .map((e) => ({ elementIds: [e.id], diagramId: diagramShowing(doc, e.id), values: { name: e.name } })),
  );

const noDiagram = (elementIds: Id[]) => rule("T-9", "error", () => [{ elementIds, diagramId: null, values: {} }]);

const keys = (findings: Finding[]) => findings.map((f) => `${f.ruleId}:${f.elementIds.join("+")}`);

describe("runRules: the profile (SPEC.md section 5.1)", () => {
  test("a rule missing from the profile runs at its default severity", () => {
    const findings = runRules([perProcess("T-1", "warning")], sample(), {});
    expect(findings).toHaveLength(4);
    expect(findings.every((f) => f.ruleId === "T-1" && f.severity === "warning")).toBe(true);
  });

  test("a level in the profile replaces the default severity", () => {
    const profile: Profile = { "T-1": { level: "error", block: false }, "T-2": { level: "warning", block: false } };
    const findings = runRules([perProcess("T-1", "warning"), perProcess("T-2", "error")], sample(), profile);
    expect(findings.filter((f) => f.ruleId === "T-1").every((f) => f.severity === "error")).toBe(true);
    expect(findings.filter((f) => f.ruleId === "T-2").every((f) => f.severity === "warning")).toBe(true);
  });

  test("a rule set to off does not run", () => {
    let ran = false;
    const quiet = rule("T-1", "error", () => { ran = true; return [{ elementIds: ["p0"], diagramId: null, values: {} }]; });
    const findings = runRules([quiet, perProcess("T-2")], sample(), { "T-1": { level: "off", block: false } });
    expect(ran).toBe(false);
    expect(findings.every((f) => f.ruleId === "T-2")).toBe(true);
  });

  test("a profile entry for a name that is not a rule, such as toString, changes nothing", () => {
    const findings = runRules([perProcess("toString")], sample(), {});
    expect(findings).toHaveLength(4);
    expect(findings[0]?.severity).toBe("error");
  });

  test("a finding keeps what its rule gave, with the rule id and severity added", () => {
    const [first] = runRules([rule("T-1", "error", () => [{ elementIds: ["p2", "p1"], diagramId: "d-l0", values: { count: 3, name: "x" } }])], sample(), {});
    expect(first).toEqual({ ruleId: "T-1", severity: "error", elementIds: ["p2", "p1"], diagramId: "d-l0", values: { count: 3, name: "x" } });
  });
});

describe("runRules: order (SPEC.md section 5.1)", () => {
  test("findings follow the order of the rules, then diagram with none first, then element ids", () => {
    const first = rule("T-1", "error", () => [
      { elementIds: ["p2"], diagramId: "d-l1", values: {} },
      { elementIds: ["p2"], diagramId: "d-l0", values: {} },
      { elementIds: ["p9", "a"], diagramId: "d-l0", values: {} },
      { elementIds: ["p9"], diagramId: "d-l0", values: {} },
      { elementIds: ["p1"], diagramId: "d-l0", values: {} },
      { elementIds: ["p3"], diagramId: null, values: {} },
    ]);
    const second = rule("T-2", "error", () => [{ elementIds: ["p1"], diagramId: null, values: {} }]);
    const found = runRules([first, second], sample(), {}).map((f) => `${f.ruleId} ${f.diagramId ?? "-"} ${f.elementIds.join("+")}`);
    expect(found).toEqual([
      "T-1 - p3",
      "T-1 d-l0 p1",
      "T-1 d-l0 p2",
      "T-1 d-l0 p9",
      "T-1 d-l0 p9+a",
      "T-1 d-l1 p2",
      "T-2 - p1",
    ]);
  });

  test("ids are compared by code unit, so capitals come before lower case", () => {
    const r = rule("T-1", "error", () => [
      { elementIds: ["b"], diagramId: null, values: {} },
      { elementIds: ["B"], diagramId: null, values: {} },
    ]);
    expect(runRules([r], sample(), {}).map((f) => f.elementIds[0])).toEqual(["B", "b"]);
  });

  test("the same project with its map keys in the opposite order gives the same findings", () => {
    const rules = [perProcess("T-1"), noDiagram(["ee-a", "ds-x"]), perProcess("T-2", "warning")];
    const doc = sample();
    const findings = runRules(rules, doc, {});
    expect(findings.length).toBeGreaterThan(8);
    expect(runRules(rules, reverseKeyOrder(doc), {})).toEqual(findings);
  });
});

describe("runRules: findings above the top diagram (SPEC.md sections 3.7 and 5.1)", () => {
  const withTop = (topDiagramId: Id | null): ProjectDocument => {
    const doc = sample();
    doc.settings.topDiagramId = topDiagramId;
    return doc;
  };

  test("with the context diagram on top, nothing is dropped", () => {
    expect(keys(runRules([perProcess("T-1")], withTop("d-ctx"), {}))).toEqual(["T-1:p0", "T-1:p1", "T-1:p2", "T-1:p11"]);
  });

  test("with level 0 on top, a finding on the context diagram is dropped", () => {
    expect(keys(runRules([perProcess("T-1")], withTop("d-l0"), {}))).toEqual(["T-1:p1", "T-1:p2", "T-1:p11"]);
  });

  test("with level 1 on top, findings on the context diagram and level 0 are dropped", () => {
    expect(keys(runRules([perProcess("T-1")], withTop("d-l1"), {}))).toEqual(["T-1:p11"]);
  });

  test("a finding with no diagram is dropped when every element it names is shown only above the top", () => {
    const doc = withTop("d-l0");
    expect(runRules([noDiagram(["p0"])], doc, {})).toEqual([]);
    expect(runRules([noDiagram(["f-ctx"])], doc, {})).toEqual([]);
    expect(runRules([noDiagram(["p0", "f-ctx"])], doc, {})).toEqual([]);
  });

  test("a finding with no diagram stays when any element it names is shown at or below the top", () => {
    const doc = withTop("d-l0");
    expect(runRules([noDiagram(["ee-a"])], doc, {})).toHaveLength(1);
    expect(runRules([noDiagram(["p0", "p1"])], doc, {})).toHaveLength(1);
    expect(runRules([noDiagram(["p1"])], withTop("d-l1"), {})).toHaveLength(0);
  });

  test("a finding with no diagram stays when none of its elements is shown anywhere", () => {
    expect(runRules([noDiagram(["ds-x"]), noDiagram([])], withTop("d-l1"), {})).toHaveLength(2);
  });

  test("with no top diagram, or one that does not exist, nothing is dropped", () => {
    expect(runRules([perProcess("T-1")], withTop(null), {})).toHaveLength(4);
    expect(runRules([perProcess("T-1")], withTop("nowhere"), {})).toHaveLength(4);
    expect(runRules([perProcess("T-1")], withTop("p1"), {})).toHaveLength(4);
  });

  test("a document whose diagrams decompose each other in a loop still finishes", () => {
    const doc = withTop("d-l0");
    const l0 = doc.elements["d-l0"];
    if (l0?.kind === "diagram") l0.decomposesProcessId = "p1";
    expect(() => runRules([perProcess("T-1")], doc, {})).not.toThrow();
  });

  test("the rules themselves do not filter: they see the whole document", () => {
    let seen = 0;
    const counting = rule("T-1", "error", (doc) => { seen = Object.keys(doc.elements).length; return []; });
    const doc = withTop("d-l1");
    runRules([counting], doc, {});
    expect(seen).toBe(Object.keys(doc.elements).length);
  });
});

describe("compareText", () => {
  test("orders by code unit, so no locale or map key order enters", () => {
    expect(["b", "B", "a", "ab", ""].sort(compareText)).toEqual(["", "B", "a", "ab", "b"]);
    expect(compareText("a", "a")).toBe(0);
  });
});
