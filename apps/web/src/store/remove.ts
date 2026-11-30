// Taking an item off a diagram, the same from the outline and from the canvas (docs/SPEC.md
// sections 3.5 and 4.1). An external entity or data store loses its symbols on this diagram
// and stays in the project, unplaced; a process is deleted from the project, so the student
// confirms that first.
import {
  apply, occurrencesOn, type Command, type ProjectDocument, type SessionResult,
} from "@diagramble/model";

export type RemoveStep =
  | { type: "removed"; message: string }
  | { type: "refused"; message: string }
  /** A process: ask before deleting it, with the words of deleteProcessQuestion. */
  | { type: "confirm" };

const dataFlowsOn = (doc: ProjectDocument, diagramId: string) =>
  Object.values(doc.elements).filter((e) => e.kind === "dataFlow" && e.diagramId === diagramId).length;

/** The first step of removing an item, named by `label`, from this diagram. */
export function removeFromDiagram(
  doc: ProjectDocument,
  diagramId: string,
  elementId: string,
  label: string,
  dispatch: (command: Command) => SessionResult,
): RemoveStep {
  if (doc.elements[elementId]?.kind === "process") {
    const trial = apply(doc, { type: "deleteElement", args: { elementId } }, "student");
    return trial.ok ? { type: "confirm" } : { type: "refused", message: trial.message };
  }
  let after = doc;
  for (const occurrence of occurrencesOn(doc, diagramId).filter((o) => o.elementId === elementId)) {
    const result = dispatch({ type: "removeOccurrence", args: { occurrenceId: occurrence.id } });
    if (!result.ok) return { type: "refused", message: result.message };
    after = result.session.doc;
  }
  // SPEC.md 4.1: removeOccurrence takes the flows attached to it on this diagram too.
  const flowsGone = dataFlowsOn(doc, diagramId) - dataFlowsOn(after, diagramId);
  const withFlows = flowsGone === 0 ? "" : ` and its ${flowsGone === 1 ? "one flow" : `${flowsGone} flows`}`;
  return { type: "removed", message: `Removed ${label}${withFlows} from this diagram; ${label} is still in the project.` };
}

/** The confirmation a process's removal asks for. */
export function deleteProcessQuestion(label: string, hasChild: boolean): { heading: string; body: string; confirm: string } {
  return {
    heading: `Delete the process ${label}?`,
    body: hasChild
      ? "The process is deleted from the project with its child diagram and everything below it. Items shown only there stay in the project, unplaced."
      : "The process is deleted from the project, with the flows that touch it.",
    confirm: "Delete the process",
  };
}

/** Deletes a confirmed process; says what happened, or why the model refused. */
export function deleteProcess(
  elementId: string,
  label: string,
  hasChild: boolean,
  dispatch: (command: Command) => SessionResult,
): { ok: boolean; message: string } {
  const result = dispatch({ type: "deleteElement", args: { elementId } });
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, message: `Deleted the process ${label}${hasChild ? " and its child diagram" : ""}.` };
}
