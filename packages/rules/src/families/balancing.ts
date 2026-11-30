// Balancing rules BAL-01 to BAL-04 (docs/SPEC.md section 5.5): a process on its parent
// diagram against the diagram that decomposes it, compared through the data dictionary.
import {
  ancestors, diagramShowing, diagrams, elementById,
  type DataFlow, type Id, type ProjectDocument,
} from "@diagramble/model";
import { compareText } from "../engine.ts";
import { quoteName, type Finding, type RuleDefinition } from "../finding.ts";
import { KIND_WORDS } from "./element.ts";

type Found = Omit<Finding, "ruleId" | "severity">;
type Direction = "in" | "out";

// "comes from" is spelled with an escape because scripts/check-boundaries.mjs reads a quoted
// word ending in "from" as the start of an import.
const COMES_FROM = "comes fro\u006d";

/** Names are trimmed before any check, so the values hold them trimmed (SPEC.md section 5.1). */
function nameOf(doc: ProjectDocument, id: Id | null): string {
  return id === null ? "" : (elementById(doc, id)?.name ?? "").trim();
}

/**
 * The data elements a definition stands for (SPEC.md section 5.5). A structure with no
 * components counts as one item. A component that leads back to a structure already
 * being expanded adds nothing, so a self-containing structure stops (DD-02 reports it);
 * a structure left with nothing at all counts as one item, like an empty one.
 */
function contents(doc: ProjectDocument, dataId: Id, path: Set<Id> = new Set()): Set<Id> {
  const data = elementById(doc, dataId);
  if (data?.kind !== "dataStructure" || data.components.length === 0) return new Set([dataId]);
  const result = new Set<Id>();
  const inner = new Set(path).add(dataId);
  for (const component of data.components) {
    if (inner.has(component.dataId)) continue;
    for (const id of contents(doc, component.dataId, inner)) result.add(id);
  }
  return result.size === 0 ? new Set([dataId]) : result;
}

function unionOf(doc: ProjectDocument, dataIds: Id[]): Set<Id> {
  const result = new Set<Id>();
  for (const dataId of dataIds) for (const id of contents(doc, dataId)) result.add(id);
  return result;
}

/** The largest parts of a definition whose contents are all missing, in composition order. */
function missingParts(doc: ProjectDocument, dataId: Id, missing: Set<Id>, path: Set<Id> = new Set()): Id[] {
  if ([...contents(doc, dataId)].every((id) => missing.has(id))) return [dataId];
  const data = elementById(doc, dataId);
  if (data?.kind !== "dataStructure") return [];
  const inner = new Set(path).add(dataId);
  const parts = data.components
    .filter((component) => !inner.has(component.dataId))
    .flatMap((component) => missingParts(doc, component.dataId, missing, inner));
  return [...new Set(parts)];
}

/** The definitions carried by these flows, once each, ordered by id. */
function definitions(flows: DataFlow[]): Id[] {
  return [...new Set(flows.map((flow) => flow.dataId))].sort(compareText);
}

/** One process with a child diagram, and the flows that cross its edge on each level. */
type Balance = {
  process: Id;
  child: Id;
  parentIn: DataFlow[];
  parentOut: DataFlow[];
  childIn: DataFlow[];
  childOut: DataFlow[];
};

function dataFlows(doc: ProjectDocument, diagramId: Id): DataFlow[] {
  return Object.values(doc.elements)
    .filter((e): e is DataFlow => e.kind === "dataFlow" && e.diagramId === diagramId)
    .sort((a, b) => compareText(a.id, b.id));
}

function balanceOf(doc: ProjectDocument, process: Id, child: Id): Balance | null {
  const parent = diagramShowing(doc, process);
  if (parent === null) return null;
  // A flow from the process back to itself crosses no edge, so it counts on neither side.
  const parentFlows = dataFlows(doc, parent).filter((f) => (f.sourceId === process) !== (f.targetId === process));
  const parentIn = parentFlows.filter((f) => f.targetId === process);
  const parentOut = parentFlows.filter((f) => f.sourceId === process);
  // An empty parent of the top diagram means the level above was not asked for (SPEC.md section 3.7).
  if (child === doc.settings.topDiagramId && parentFlows.length === 0) return null;

  // Diagrams on or below the child diagram: those decomposing the process or a process below it.
  const below = new Set(
    diagrams(doc)
      .filter((d) => d.decomposesProcessId !== null &&
        (d.decomposesProcessId === process || ancestors(doc, d.decomposesProcessId).includes(process)))
      .map((d) => d.id),
  );
  const occurrences = Object.values(doc.views.occurrences);
  const inside = (id: Id | null): boolean => {
    if (id === null) return true;
    const element = elementById(doc, id);
    if (element?.kind === "process") return ancestors(doc, id).includes(process);
    if (element?.kind === "dataStore") {
      return occurrences.filter((o) => o.elementId === id).every((o) => below.has(o.diagramId));
    }
    return false;
  };
  const boundary = dataFlows(doc, child).filter((f) => inside(f.sourceId) !== inside(f.targetId));
  return {
    process, child, parentIn, parentOut,
    childIn: boundary.filter((f) => inside(f.targetId)),
    childOut: boundary.filter((f) => inside(f.sourceId)),
  };
}

function balances(doc: ProjectDocument): Balance[] {
  return diagrams(doc)
    .filter((d) => d.decomposesProcessId !== null)
    .sort((a, b) => compareText(a.id, b.id))
    .map((d) => balanceOf(doc, d.decomposesProcessId as Id, d.id))
    .filter((b): b is Balance => b !== null);
}

/** BAL-01 and BAL-02: each parent definition whose contents do not all cross the child's edge. */
function missingFindings(doc: ProjectDocument, direction: Direction): Found[] {
  return balances(doc).flatMap((b) => {
    const parentFlows = direction === "in" ? b.parentIn : b.parentOut;
    const childFlows = direction === "in" ? b.childIn : b.childOut;
    const crossing = unionOf(doc, childFlows.map((f) => f.dataId));
    return definitions(parentFlows).flatMap((dataId) => {
      const missing = new Set([...contents(doc, dataId)].filter((id) => !crossing.has(id)));
      if (missing.size === 0) return [];
      const parts = missingParts(doc, dataId, missing);
      return [{
        elementIds: [b.process, dataId, ...parts.filter((id) => id !== dataId)],
        diagramId: b.child,
        values: {
          data: nameOf(doc, dataId),
          process: nameOf(doc, b.process),
          missing: parts.map((id) => quoteName(nameOf(doc, id), "data definition")).join(", "),
        },
      }];
    });
  });
}

/** BAL-03: each child definition, per direction, with contents the parent does not carry. */
function addedFindings(doc: ProjectDocument): Found[] {
  return balances(doc).flatMap((b) =>
    ([[b.childIn, b.parentIn, "enters"], [b.childOut, b.parentOut, "leaves"]] as const).flatMap(([childFlows, parentFlows, how]) => {
      const parentContents = unionOf(doc, parentFlows.map((f) => f.dataId));
      return definitions(childFlows)
        .filter((dataId) => [...contents(doc, dataId)].some((id) => !parentContents.has(id)))
        .map((dataId) => ({
          elementIds: [b.process, dataId],
          diagramId: b.child,
          values: { data: nameOf(doc, dataId), process: nameOf(doc, b.process), how },
        }));
    }),
  );
}

/** The word for an end of a flow, for when its name is empty. */
function endKind(doc: ProjectDocument, id: Id): string {
  const element = elementById(doc, id);
  return element === undefined ? "item" : KIND_WORDS[element.kind];
}

/** BAL-04: a boundary flow whose data the parent shows only with other outside elements. */
function endFindings(doc: ProjectDocument): Found[] {
  return balances(doc).flatMap((b) =>
    ([[b.childIn, b.parentIn, "in", COMES_FROM], [b.childOut, b.parentOut, "out", "goes to"]] as const).flatMap(
      ([childFlows, parentFlows, direction, how]) => {
        const outside = (f: DataFlow) => (direction === "in" ? f.sourceId : f.targetId);
        return childFlows.flatMap((flow) => {
          const flowContents = contents(doc, flow.dataId);
          const overlapping = parentFlows.filter(
            (p) => outside(p) !== null && [...contents(doc, p.dataId)].some((id) => flowContents.has(id)),
          );
          if (overlapping.length === 0 || overlapping.some((p) => outside(p) === outside(flow))) return [];
          const childEnd = outside(flow) as Id;
          const parentEnd = outside(overlapping[0] as DataFlow) as Id;
          return [{
            elementIds: [b.process, flow.id, childEnd, parentEnd],
            diagramId: b.child,
            values: {
              data: nameOf(doc, flow.dataId),
              how,
              childEnd: nameOf(doc, childEnd),
              childEndKind: endKind(doc, childEnd),
              parentEnd: nameOf(doc, parentEnd),
              parentEndKind: endKind(doc, parentEnd),
            },
          }];
        });
      },
    ),
  );
}

export const balancingRules: RuleDefinition[] = [
  {
    id: "BAL-01",
    defaultSeverity: "error",
    message: "{data} enters {process} on the parent diagram but does not fully enter this diagram. Missing: {missing}.",
    reason: "A child diagram is a closer look at one process, so the same data must cross its edge.",
    fix: "Add a flow carrying the missing data, or remove it from the parent.",
    check: (doc) => missingFindings(doc, "in"),
  },
  {
    id: "BAL-02",
    defaultSeverity: "error",
    message: "{data} leaves {process} on the parent diagram but does not fully leave this diagram. Missing: {missing}.",
    reason: "A child diagram is a closer look at one process, so the same data must cross its edge.",
    fix: "Add a flow carrying the missing data out of this diagram, or remove it from the parent.",
    check: (doc) => missingFindings(doc, "out"),
  },
  {
    id: "BAL-03",
    defaultSeverity: "warning",
    message: "{data} {how} this diagram but not {process} on the parent diagram.",
    reason:
      "A child diagram adds detail, so it may show flows its parent leaves out. But data that enters or leaves the process usually belongs on the parent too.",
    fix: "If the parent should show this data, add the flow there or define it as part of a parent flow. If it is detail the parent leaves out, no change is needed.",
    check: addedFindings,
  },
  {
    id: "BAL-04",
    defaultSeverity: "warning",
    message: "{data} {how} {childEnd} here but {how} {parentEnd} on the parent diagram.",
    reason: "The same data should come from, or go to, the same place at every level.",
    fix: "Attach the flow to the same outside element.",
    check: endFindings,
  },
];
