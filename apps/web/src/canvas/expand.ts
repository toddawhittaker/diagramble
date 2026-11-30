// The expandProcess command for a process (docs/SPEC.md section 4.1), with a fresh id for
// the child diagram and for each flow, route and occurrence the model will make. The
// model refuses the command unless the ids cover exactly what it carries down, so this
// picks the same flows and elements the command does.
import { diagramShowing, elementById, type ProjectDocument } from "@diagramble/model";

export type ExpandCommand = {
  type: "expandProcess";
  args: {
    processId: string;
    diagramId: string;
    flowIds: Record<string, { flowId: string; routeId: string }>;
    occurrenceIds: Record<string, string>;
  };
};

export function expandCommand(doc: ProjectDocument, processId: string, makeId: () => string): ExpandCommand {
  const parentId = diagramShowing(doc, processId);
  const flowIds: Record<string, { flowId: string; routeId: string }> = {};
  const occurrenceIds: Record<string, string> = {};
  for (const element of Object.values(doc.elements)) {
    if (element.kind !== "dataFlow" || element.diagramId !== parentId) continue;
    const processIsSource = element.sourceId === processId;
    if (!processIsSource && element.targetId !== processId) continue;
    const other = processIsSource ? element.targetId : element.sourceId;
    if (other === null || other === processId) continue;
    flowIds[element.id] = { flowId: makeId(), routeId: makeId() };
    const kind = elementById(doc, other)?.kind;
    if ((kind === "externalEntity" || kind === "dataStore") && !Object.hasOwn(occurrenceIds, other)) {
      occurrenceIds[other] = makeId();
    }
  }
  return { type: "expandProcess", args: { processId, diagramId: makeId(), flowIds, occurrenceIds } };
}
