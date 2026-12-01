// Taking an item off a diagram, the same from the outline and from the canvas (docs/SPEC.md
// sections 3.5 and 4.1). An external entity or data store loses its symbols on this diagram
// and stays in the project, unplaced; a process is deleted from the project, so the student
// confirms that first.
import {
  apply, occurrencesOn, type Command, type ProjectDocument, type SessionResult,
} from "@diagramble/model";
import { itemLabel } from "./kinds.ts";

export type RemoveStep =
  | { type: "removed"; message: string }
  | { type: "refused"; message: string }
  /** A process: ask before deleting it, with the words of deleteProcessQuestion. */
  | { type: "confirm" };

const dataFlowsOn = (doc: ProjectDocument, diagramId: string) =>
  Object.values(doc.elements).filter((e) => e.kind === "dataFlow" && e.diagramId === diagramId).length;

/**
 * The first step of taking an item's symbols, by occurrence id, off this diagram: the
 * outline passes every one of the item's symbols here, the canvas the one it was asked on.
 */
export function removeFromDiagram(
  doc: ProjectDocument,
  diagramId: string,
  elementId: string,
  occurrenceIds: readonly string[],
  dispatch: (command: Command) => SessionResult,
): RemoveStep {
  if (doc.elements[elementId]?.kind === "process") {
    const trial = apply(doc, { type: "deleteElement", args: { elementId } }, "student");
    return trial.ok ? { type: "confirm" } : { type: "refused", message: trial.message };
  }
  let after = doc;
  for (const occurrenceId of occurrenceIds) {
    const result = dispatch({ type: "removeOccurrence", args: { occurrenceId } });
    if (!result.ok) return { type: "refused", message: result.message };
    after = result.session.doc;
  }
  const label = itemLabel(doc, elementId);
  // SPEC.md 4.1: removeOccurrence takes the flows attached to it on this diagram too.
  const flowsGone = dataFlowsOn(doc, diagramId) - dataFlowsOn(after, diagramId);
  const withFlows = flowsGone === 0 ? "" : ` and its ${flowsGone === 1 ? "one flow" : `${flowsGone} flows`}`;
  const stillHere = occurrencesOn(after, diagramId).some((o) => o.elementId === elementId);
  return {
    type: "removed",
    message: stillHere
      ? `Removed one symbol of ${label}${withFlows}; ${label} is still on this diagram.`
      : `Removed ${label}${withFlows} from this diagram; ${label} is still in the project.`,
  };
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
