// The expandProcess command with its fresh identifiers (docs/SPEC.md section 4.1). The model
// refuses it unless the ids cover exactly the flows it carries down and the elements it
// places, so this picks them the way the command does: each data flow on the process's
// diagram with the process at one end and something else at the other, and each external
// entity or data store at such an other end.
import { diagramShowing, elementById, type Command, type ProjectDocument } from "@diagramble/model";

export function expandCommand(doc: ProjectDocument, processId: string, makeId: () => string): Command {
  const parentId = diagramShowing(doc, processId);
  const flowIds: Record<string, { flowId: string; routeId: string }> = {};
  const occurrenceIds: Record<string, string> = {};
  for (const flow of Object.values(doc.elements)) {
    if (flow.kind !== "dataFlow" || flow.diagramId !== parentId) continue;
    const other = flow.sourceId === processId ? flow.targetId : flow.targetId === processId ? flow.sourceId : null;
    if (other === null || other === processId) continue;
    flowIds[flow.id] = { flowId: makeId(), routeId: makeId() };
    const kind = elementById(doc, other)?.kind;
    if ((kind === "externalEntity" || kind === "dataStore") && occurrenceIds[other] === undefined) {
      occurrenceIds[other] = makeId();
    }
  }
  return { type: "expandProcess", args: { processId, diagramId: makeId(), flowIds, occurrenceIds } };
}
