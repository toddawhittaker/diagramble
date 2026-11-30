// Structure rules DFD-10 to DFD-12 (docs/SPEC.md section 5.3). Each finding names the item
// it is about in elementIds, the diagram that shows it in diagramId, and the values the
// message needs (section 5.1).
import { diagramShowing, diagrams, elementById, type Id, type ProjectDocument } from "@diagramble/model";
import type { RuleDefinition } from "../finding.ts";

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Each data store shown on a context diagram, once however many times it is drawn. */
function storesOnContext(doc: ProjectDocument): { storeId: Id; diagramId: Id; name: string }[] {
  const found: { storeId: Id; diagramId: Id; name: string }[] = [];
  const seen = new Set<Id>();
  const contexts = new Set(diagrams(doc).filter((d) => d.diagramKind === "context").map((d) => d.id));
  const occurrences = Object.values(doc.views.occurrences).sort((a, b) => compareText(a.id, b.id));
  for (const occurrence of occurrences) {
    if (!contexts.has(occurrence.diagramId) || seen.has(occurrence.elementId)) continue;
    const element = elementById(doc, occurrence.elementId);
    if (element?.kind !== "dataStore") continue;
    seen.add(element.id);
    found.push({ storeId: element.id, diagramId: occurrence.diagramId, name: element.name });
  }
  return found;
}

/** How many processes each diagram shows, counting its diagram even when it shows none. */
function processCounts(doc: ProjectDocument): { diagramId: Id; kind: "context" | "dfd"; count: number }[] {
  const counts = new Map<Id, number>();
  for (const element of Object.values(doc.elements)) {
    if (element.kind !== "process") continue;
    const on = diagramShowing(doc, element.id);
    if (on !== null) counts.set(on, (counts.get(on) ?? 0) + 1);
  }
  return diagrams(doc)
    .sort((a, b) => compareText(a.id, b.id))
    .map((d) => ({ diagramId: d.id, kind: d.diagramKind, count: counts.get(d.id) ?? 0 }));
}

const dfd10: RuleDefinition = {
  id: "DFD-10",
  defaultSeverity: "error",
  message: "The context diagram shows the data store {name}.",
  reason: "The context diagram shows the system as one process and only what lies outside it.",
  fix: "Move the data store to the level 0 diagram. If another system keeps this data, show that system as an external entity instead.",
  check: (doc) =>
    storesOnContext(doc).map((s) => ({
      elementIds: [s.storeId],
      diagramId: s.diagramId,
      values: { kind: "data store", name: s.name },
    })),
};

const dfd11: RuleDefinition = {
  id: "DFD-11",
  defaultSeverity: "warning",
  message: "This diagram has {count} processes. It should have at least three.",
  reason: "With only one or two processes, the extra diagram adds little.",
  fix: "Add the processes that make it up, or remove this diagram and show the detail on its parent.",
  check: (doc) =>
    processCounts(doc)
      .filter((d) => d.kind === "dfd" && d.count < 3)
      .map((d) => ({ elementIds: [d.diagramId], diagramId: d.diagramId, values: { count: d.count } })),
};

const dfd12: RuleDefinition = {
  id: "DFD-12",
  defaultSeverity: "warning",
  message: "This diagram has {count} processes. It should have no more than seven.",
  reason: "A crowded diagram is hard to read.",
  fix: "Combine related processes into one and expand it.",
  check: (doc) =>
    processCounts(doc)
      .filter((d) => d.count > 7)
      .map((d) => ({ elementIds: [d.diagramId], diagramId: d.diagramId, values: { count: d.count } })),
};

export const structureRules: RuleDefinition[] = [dfd10, dfd11, dfd12];
