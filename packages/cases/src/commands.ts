// Builders for the commands a case is made of (docs/SPEC.md section 6). Each returns plain
// model commands, so a case stays a list of commands a student could have sent. Every
// element gets a description, as section 6 requires.
import type { Command } from "@diagramble/model";

export const CONTEXT_DIAGRAM = "d-ctx";
export const PROCESS_ZERO = "p0";

const box = { x: 0, y: 0, width: 120, height: 80 };

/** The description every case element gets. */
export function describeAs(elementId: string, name: string): Command {
  return { type: "describe", args: { elementId, description: `${name}, as this case uses it.` } };
}

/** The context diagram and process 0, which is named for the system. */
export function startProject(name: string): Command[] {
  return [
    {
      type: "createProject",
      args: { name, contextDiagramId: CONTEXT_DIAGRAM, processId: PROCESS_ZERO, occurrenceId: "o-p0" },
    },
    describeAs(PROCESS_ZERO, name),
  ];
}

function node(
  type: "addExternalEntity" | "addDataStore" | "addProcess",
  id: string,
  name: string,
  diagramId: string,
): Command[] {
  return [
    { type, args: { id, occurrenceId: `o-${id}`, diagramId, name, ...box } },
    describeAs(id, name),
  ];
}

export const entity = (id: string, name: string, diagramId: string): Command[] =>
  node("addExternalEntity", id, name, diagramId);

export const store = (id: string, name: string, diagramId: string): Command[] =>
  node("addDataStore", id, name, diagramId);

export const processNode = (id: string, name: string, diagramId: string): Command[] =>
  node("addProcess", id, name, diagramId);

/** A data structure whose only part is a data element of its own, with a different name. */
export function dataWithElement(
  structureId: string,
  structureName: string,
  elementId: string,
  elementName: string,
): Command[] {
  return [
    { type: "defineData", args: { id: structureId, dataKind: "structure", name: structureName } },
    { type: "defineData", args: { id: elementId, dataKind: "element", name: elementName } },
    { type: "setComposition", args: { structureId, components: [{ dataId: elementId, occurs: "once", limit: null }] } },
    describeAs(structureId, structureName),
    describeAs(elementId, elementName),
  ];
}

/** A data structure made of the given definitions, each occurring once. */
export function structureOf(id: string, name: string, partIds: string[]): Command[] {
  return [
    { type: "defineData", args: { id, dataKind: "structure", name } },
    { type: "setComposition", args: { structureId: id, components: partIds.map((dataId) => ({ dataId, occurs: "once", limit: null })) } },
    describeAs(id, name),
  ];
}

/** A data element on its own. */
export function element(id: string, name: string): Command[] {
  return [{ type: "defineData", args: { id, dataKind: "element", name } }, describeAs(id, name)];
}

/** A data flow between two elements shown on the diagram; its route is `r-` and the flow's id. */
export function flow(id: string, diagramId: string, sourceId: string, targetId: string, dataId: string): Command {
  return { type: "addFlow", args: { id, routeId: `r-${id}`, diagramId, sourceId, targetId, dataId } };
}

/**
 * Creates the child diagram of a process. `carried` maps each parent flow that touches the
 * process to the id of its new flow, and `placed` lists the entities and stores those flows
 * meet, which the command shows on the child diagram.
 */
export function expand(
  processId: string,
  diagramId: string,
  carried: Record<string, string>,
  placed: string[],
): Command {
  return {
    type: "expandProcess",
    args: {
      processId,
      diagramId,
      flowIds: Object.fromEntries(Object.entries(carried).map(([parent, child]) => [parent, { flowId: child, routeId: `r-${child}` }])),
      occurrenceIds: Object.fromEntries(placed.map((id) => [id, `o-${id}-${diagramId}`])),
    },
  };
}

/** Attaches the open end of an inherited flow to an element, as a student would. */
export function attach(flowId: string, end: "source" | "target", elementId: string): Command {
  return { type: "reconnectFlow", args: { flowId, end, elementId } };
}
