// The diagram tree for the navigator and the breadcrumb (docs/mockups/BRIEFS.md 1.1):
// each diagram expands a process shown on the diagram above it.
import {
  childDiagram, diagrams, diagramShowing, elementById, processNumber,
  type Id, type Process, type ProjectDocument,
} from "@diagramble/model";

export type DiagramNode = { id: Id; title: string; children: DiagramNode[] };

export function isDiagram(doc: ProjectDocument, id: Id): boolean {
  return elementById(doc, id)?.kind === "diagram";
}

/** "Context diagram", "Level 0", or the decomposed process's number and current name. */
export function diagramTitle(doc: ProjectDocument, diagramId: Id): string {
  const diagram = elementById(doc, diagramId);
  if (diagram?.kind !== "diagram") return "";
  if (diagram.diagramKind === "context") return "Context diagram";
  const process = diagram.decomposesProcessId === null ? undefined : elementById(doc, diagram.decomposesProcessId);
  if (process?.kind !== "process") return diagram.name;
  if (process.parentProcessId === null) return "Level 0";
  return `${processNumber(doc, process.id)} ${process.name}`.trim();
}

/** The processes a diagram shows, in number order. */
function processesOn(doc: ProjectDocument, diagramId: Id): Process[] {
  const diagram = elementById(doc, diagramId);
  if (diagram?.kind !== "diagram") return [];
  const parent = diagram.diagramKind === "context" ? null : diagram.decomposesProcessId;
  return Object.values(doc.elements)
    .filter((e): e is Process => e.kind === "process" && e.parentProcessId === parent)
    .sort((a, b) => a.ordinal - b.ordinal);
}

export function diagramTree(doc: ProjectDocument): DiagramNode[] {
  const seen = new Set<Id>();
  const node = (id: Id): DiagramNode => {
    seen.add(id);
    const children = processesOn(doc, id)
      .map((p) => childDiagram(doc, p.id))
      .filter((child): child is Id => child !== null && !seen.has(child))
      .map(node);
    return { id, title: diagramTitle(doc, id), children };
  };
  return diagrams(doc).filter((d) => d.diagramKind === "context").map((d) => node(d.id));
}

/** The diagrams from the context diagram down to this one. */
export function diagramPath(doc: ProjectDocument, diagramId: Id): Id[] {
  const path: Id[] = [];
  const seen = new Set<Id>();
  let current: Id | null = diagramId;
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    path.unshift(current);
    const diagram = elementById(doc, current);
    const process = diagram?.kind === "diagram" && diagram.decomposesProcessId !== null
      ? elementById(doc, diagram.decomposesProcessId) : undefined;
    if (process?.kind !== "process") break;
    current = diagramShowing(doc, process.id);
  }
  return path;
}
