// Dictionary rules DD-01 to DD-03 (docs/SPEC.md section 5.4).
import type { DataStructure, Id, ProjectDocument } from "@diagramble/model";
import type { Finding, RuleDefinition } from "../finding.ts";

type Found = Omit<Finding, "ruleId" | "severity">;

function structures(doc: ProjectDocument): DataStructure[] {
  return Object.values(doc.elements).filter((e): e is DataStructure => e.kind === "dataStructure");
}

/** True when the structure can be reached again by following its components; any cycle length. */
function isOnCycle(doc: ProjectDocument, start: DataStructure): boolean {
  const seen = new Set<Id>();
  const pending: Id[] = start.components.map((c) => c.dataId);
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (id === start.id) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const part = doc.elements[id];
    if (part?.kind === "dataStructure") pending.push(...part.components.map((c) => c.dataId));
  }
  return false;
}

/** The ids of every data definition that a data flow carries or a structure holds as a part. */
function usedDefinitions(doc: ProjectDocument): Set<Id> {
  const used = new Set<Id>();
  for (const element of Object.values(doc.elements)) {
    if (element.kind === "dataFlow") used.add(element.dataId);
    if (element.kind === "dataStructure") for (const part of element.components) used.add(part.dataId);
  }
  return used;
}

const dd01: RuleDefinition = {
  id: "DD-01",
  defaultSeverity: "warning",
  message: "{name} has no contents defined.",
  reason: "Without contents, the tool cannot tell whether two flows carry the same data.",
  fix: "List what it is made of, or change it to a single data element.",
  check: (doc): Found[] =>
    structures(doc)
      .filter((s) => s.components.length === 0)
      .map((s) => ({ elementIds: [s.id], diagramId: null, values: { kind: "data structure", name: s.name.trim() } })),
};

const dd02: RuleDefinition = {
  id: "DD-02",
  defaultSeverity: "error",
  message: "{name} is defined in terms of itself.",
  reason: "A definition must end in single data elements.",
  fix: "Remove the component that leads back.",
  check: (doc): Found[] =>
    structures(doc)
      .filter((s) => isOnCycle(doc, s))
      .map((s) => ({ elementIds: [s.id], diagramId: null, values: { kind: "data structure", name: s.name.trim() } })),
};

const dd03: RuleDefinition = {
  id: "DD-03",
  defaultSeverity: "warning",
  message: "{name} is defined but never used.",
  reason: "Unused definitions are usually leftovers or mistakes.",
  fix: "Use it or delete it.",
  check(doc): Found[] {
    const used = usedDefinitions(doc);
    return Object.values(doc.elements)
      .filter((e) => (e.kind === "dataStructure" || e.kind === "dataElement") && !used.has(e.id))
      .map((e) => ({
        elementIds: [e.id],
        diagramId: null,
        values: { kind: e.kind === "dataStructure" ? "data structure" : "data element", name: e.name.trim() },
      }));
  },
};

export const dictionaryRules: RuleDefinition[] = [dd01, dd02, dd03];
