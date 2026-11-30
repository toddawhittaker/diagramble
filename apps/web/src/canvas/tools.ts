// The canvas's tool strip (docs/SPEC.md section 4.1, docs/mockups/BRIEFS.md section 3): the
// seven tools, and the one command each sends once the student has named what it makes or
// picked where it goes.
import type { Command, ProjectDocument } from "@diagramble/model";
import type { SymbolKind } from "../store/kinds.ts";
import { SYMBOL_SIZE } from "../store/sizes.ts";
import type { Point } from "./geometry.ts";

export type SymbolTool = SymbolKind;
export type Tool = "select" | "move" | SymbolTool | "dataFlow" | "controlFlow";

export const TOOLS: readonly { id: Tool; label: string; hint: string }[] = [
  { id: "select", label: "Select", hint: "" },
  { id: "move", label: "Move", hint: "Click the symbol to move, then click where it goes. Escape cancels." },
  { id: "process", label: "Process", hint: "Click the canvas where the process goes." },
  { id: "dataStore", label: "Data store", hint: "Click the canvas where the data store goes." },
  { id: "externalEntity", label: "External entity", hint: "Click the canvas where the external entity goes." },
  { id: "dataFlow", label: "Data flow", hint: "Drag from one symbol to another to connect them." },
  { id: "controlFlow", label: "Control flow", hint: "Click the process the event starts." },
];

const ADD_COMMAND = {
  process: "addProcess",
  dataStore: "addDataStore",
  externalEntity: "addExternalEntity",
} as const satisfies Record<SymbolTool, Command["type"]>;

export function isSymbolTool(tool: Tool): tool is SymbolTool {
  return Object.hasOwn(SYMBOL_SIZE, tool);
}

/** Adds a symbol of the tool's kind at its fixed size, centred on the clicked point. */
export function addSymbolCommand(
  tool: SymbolTool,
  args: { id: string; occurrenceId: string; diagramId: string; name: string; at: Point },
): Command {
  const { width, height } = SYMBOL_SIZE[tool];
  return {
    type: ADD_COMMAND[tool],
    args: {
      id: args.id,
      occurrenceId: args.occurrenceId,
      diagramId: args.diagramId,
      name: args.name.trim(),
      x: Math.round(args.at.x - width / 2),
      y: Math.round(args.at.y - height / 2),
      width,
      height,
    },
  };
}

/** The data a flow can carry: every named data structure and data element, by name. */
export function dataChoices(doc: ProjectDocument): { id: string; name: string }[] {
  return Object.values(doc.elements)
    .filter((e) => (e.kind === "dataStructure" || e.kind === "dataElement") && e.name !== "")
    .map((e) => ({ id: e.id, name: e.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Adds a data flow between the two symbols dragged between. It carries the data of that
 * name when the dictionary has it (ignoring case), and otherwise a new data structure.
 */
export function addFlowCommand(
  doc: ProjectDocument,
  args: { diagramId: string; sourceOccurrenceId: string; targetOccurrenceId: string; carries: string },
  makeId: () => string,
): Command {
  const source = doc.views.occurrences[args.sourceOccurrenceId];
  const target = doc.views.occurrences[args.targetOccurrenceId];
  const name = args.carries.trim();
  const existing = dataChoices(doc).find((d) => d.name.toLowerCase() === name.toLowerCase());
  return {
    type: "addFlow",
    args: {
      id: makeId(),
      routeId: makeId(),
      diagramId: args.diagramId,
      sourceId: source?.elementId ?? "",
      targetId: target?.elementId ?? "",
      sourceOccurrenceId: args.sourceOccurrenceId,
      targetOccurrenceId: args.targetOccurrenceId,
      dataId: existing?.id ?? makeId(),
      ...(existing === undefined ? { newDataName: name } : {}),
    },
  };
}

/** Adds a control flow into the clicked process, named for the event that starts it. */
export function addControlFlowCommand(
  doc: ProjectDocument,
  args: { diagramId: string; targetOccurrenceId: string; event: string },
  makeId: () => string,
): Command {
  return {
    type: "addControlFlow",
    args: {
      id: makeId(),
      routeId: makeId(),
      diagramId: args.diagramId,
      targetId: doc.views.occurrences[args.targetOccurrenceId]?.elementId ?? "",
      targetOccurrenceId: args.targetOccurrenceId,
      name: args.event.trim(),
    },
  };
}

/** Moves a symbol, keeping its size, so that it is centred on the clicked point. */
export function moveToCommand(occurrence: { id: string; width: number; height: number }, at: Point): Command {
  return {
    type: "moveOccurrence",
    args: {
      occurrenceId: occurrence.id,
      x: Math.round(at.x - occurrence.width / 2),
      y: Math.round(at.y - occurrence.height / 2),
      width: occurrence.width,
      height: occurrence.height,
    },
  };
}
