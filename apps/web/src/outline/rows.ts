// The outline's rows (docs/SPEC.md section 3.5; docs/mockups/BRIEFS.md section 4): every
// item shown on one diagram and every flow on it, each as one line of plain words.
import {
  childDiagram, elementById, isOffDiagramProcess, occurrencesOn, processNumber, storeLabel,
  type Element, type ProjectDocument,
} from "@diagramble/model";

export type ItemKind = "process" | "externalEntity" | "dataStore";

export const KIND_NAMES: Record<ItemKind, string> = {
  externalEntity: "External entity",
  process: "Process",
  dataStore: "Data store",
};

const KIND_ORDER: ItemKind[] = ["externalEntity", "process", "dataStore"];

export type ItemRow = {
  id: string;
  kind: ItemKind;
  name: string;
  label: string;
  /** This item's symbols on the diagram; usually one. */
  occurrenceIds: string[];
  flowsIn: number;
  flowsOut: number;
  /** For a process, the diagram that breaks it down, or null. */
  childDiagramId: string | null;
};

export type FlowRow = {
  id: string;
  dataId: string;
  dataName: string;
  sourceId: string | null;
  targetId: string | null;
  fromLabel: string;
  toLabel: string;
};

export type ControlRow = { id: string; name: string; targetId: string; toLabel: string };

export type Outline = { items: ItemRow[]; flows: FlowRow[]; controlFlows: ControlRow[] };

/** An element an end of a flow on this diagram can attach to. */
export type EndOption = { id: string; label: string };

export const NOT_ATTACHED = "Not attached";

const isItemKind = (kind: Element["kind"]): kind is ItemKind =>
  kind === "process" || kind === "externalEntity" || kind === "dataStore";

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** How a process, data store or external entity is named on a line: with its number or label. */
export function itemLabel(doc: ProjectDocument, id: string): string {
  const element = elementById(doc, id);
  if (element === undefined || !isItemKind(element.kind)) return "";
  const name = element.name === "" ? `Unnamed ${KIND_NAMES[element.kind].toLowerCase()}` : element.name;
  if (element.kind === "process") return `${processNumber(doc, id)} ${name}`;
  if (element.kind === "dataStore") return `${storeLabel(doc, id)} ${name}`;
  return name;
}

function endLabel(doc: ProjectDocument, diagramId: string, id: string | null): string {
  if (id === null) return NOT_ATTACHED;
  return isOffDiagramProcess(doc, diagramId, id) ? `${itemLabel(doc, id)} (outside this diagram)` : itemLabel(doc, id);
}

function dataName(doc: ProjectDocument, dataId: string): string {
  return elementById(doc, dataId)?.name ?? "";
}

/** Sorts processes by number part by part, so 1.10 comes after 1.9. */
function processOrder(doc: ProjectDocument, id: string): number[] {
  return processNumber(doc, id).split(".").map(Number);
}

function compareItems(doc: ProjectDocument, a: ItemRow, b: ItemRow): number {
  const byKind = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
  if (byKind !== 0) return byKind;
  if (a.kind === "process") {
    const pa = processOrder(doc, a.id);
    const pb = processOrder(doc, b.id);
    for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
      const d = (pa[i] ?? -1) - (pb[i] ?? -1);
      if (d !== 0) return d;
    }
    return 0;
  }
  return compare(a.label, b.label) || compare(a.id, b.id);
}

export function buildOutline(doc: ProjectDocument, diagramId: string): Outline {
  const byElement = new Map<string, string[]>();
  for (const o of occurrencesOn(doc, diagramId)) {
    byElement.set(o.elementId, [...(byElement.get(o.elementId) ?? []), o.id]);
  }

  const flows: FlowRow[] = [];
  const controlFlows: ControlRow[] = [];
  for (const e of Object.values(doc.elements)) {
    if (e.kind === "dataFlow" && e.diagramId === diagramId) {
      flows.push({
        id: e.id, dataId: e.dataId, dataName: dataName(doc, e.dataId),
        sourceId: e.sourceId, targetId: e.targetId,
        fromLabel: endLabel(doc, diagramId, e.sourceId), toLabel: endLabel(doc, diagramId, e.targetId),
      });
    } else if (e.kind === "controlFlow" && e.diagramId === diagramId) {
      controlFlows.push({ id: e.id, name: e.name, targetId: e.targetId, toLabel: itemLabel(doc, e.targetId) });
    }
  }

  const items: ItemRow[] = [];
  for (const [id, occurrenceIds] of byElement) {
    const element = elementById(doc, id);
    if (element === undefined || !isItemKind(element.kind)) continue;
    items.push({
      id, kind: element.kind, name: element.name, label: itemLabel(doc, id), occurrenceIds,
      flowsIn: flows.filter((f) => f.targetId === id).length,
      flowsOut: flows.filter((f) => f.sourceId === id).length,
      childDiagramId: element.kind === "process" ? childDiagram(doc, id) : null,
    });
  }

  items.sort((a, b) => compareItems(doc, a, b));
  flows.sort((a, b) => compare(a.dataName, b.dataName) || compare(a.id, b.id));
  controlFlows.sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));
  return { items, flows, controlFlows };
}

/**
 * The elements a flow on this diagram can start or end at: the items shown on it, then
 * the processes outside it that a flow may reach (SPEC.md section 3.4, invariant 2).
 */
export function endOptions(doc: ProjectDocument, diagramId: string): EndOption[] {
  const shown = buildOutline(doc, diagramId).items.map((i) => ({ id: i.id, label: i.label }));
  const outside = Object.values(doc.elements)
    .filter((e) => e.kind === "process" && isOffDiagramProcess(doc, diagramId, e.id))
    .map((e) => ({ id: e.id, label: endLabel(doc, diagramId, e.id) }))
    .sort((a, b) => compare(a.label, b.label));
  return [...shown, ...outside];
}

/** Every data structure and data element with a name, for "Carries". */
export function dataOptions(doc: ProjectDocument): { id: string; name: string }[] {
  return Object.values(doc.elements)
    .filter((e) => (e.kind === "dataStructure" || e.kind === "dataElement") && e.name !== "")
    .map((e) => ({ id: e.id, name: e.name }))
    .sort((a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()) || compare(a.id, b.id));
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One row as a sentence, for a screen reader. */
export function itemSentence(row: ItemRow): string {
  return `${KIND_NAMES[row.kind]} ${row.label}, ${plural(row.flowsIn, "flow")} in, ${plural(row.flowsOut, "flow")} out`;
}

export function flowSentence(row: FlowRow): string {
  return `Data flow ${row.dataName || "carrying unnamed data"}, from ${row.fromLabel} to ${row.toLabel}`;
}

export function controlSentence(row: ControlRow): string {
  return `Control flow ${row.name || "with no event named"}, to ${row.toLabel}`;
}
