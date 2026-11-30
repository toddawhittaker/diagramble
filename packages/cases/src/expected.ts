// Builders for the findings a case expects (docs/SPEC.md sections 5 and 6). One builder per
// rule fixes that rule's severity, `elementIds`, `diagramId` and `values`, so a case lists
// only what is particular to it. `kind` is present exactly when the rule's message names an
// item through `{name}`.
import type { Command } from "@diagramble/model";
import type { Finding } from "@diagramble/rules";
import { quoteName } from "@diagramble/rules/testing";

/** One case or variant of SPEC.md section 6: commands that build it and the findings it must give. */
export type Case = { id: string; title: string; commands: Command[]; findings: Finding[] };

const found = (
  ruleId: string,
  severity: Finding["severity"],
  elementIds: string[],
  diagramId: string | null,
  values: Finding["values"],
): Finding => ({ ruleId, severity, elementIds, diagramId, values });

/** DFD-01 on a process with no name. */
export const unnamedProcess = (processId: string, diagramId: string): Finding =>
  found("DFD-01", "error", [processId], diagramId, { kind: "process" });

/** DFD-02 on two data stores that share a name; `firstId` sorts before `secondId`. */
export const sameNamedStores = (firstId: string, secondId: string, firstName: string): Finding =>
  found("DFD-02", "error", [firstId, secondId], null, { kind: "data store", name: firstName });

/** DFD-03, DFD-04, DFD-07 or DFD-14 on a process. */
export const processFault = (
  ruleId: "DFD-03" | "DFD-04" | "DFD-07" | "DFD-14",
  processId: string,
  name: string,
  diagramId: string,
): Finding => found(ruleId, ruleId === "DFD-14" ? "warning" : "error", [processId], diagramId, { kind: "process", name });

/** DFD-05 on a data flow that does not start or end at a process. */
export const flowAvoidsProcess = (flowId: string, diagramId: string, data: string): Finding =>
  found("DFD-05", "error", [flowId], diagramId, { data });

/** DFD-08 on an external entity with no flows. */
export const entityWithoutFlows = (entityId: string, name: string): Finding =>
  found("DFD-08", "error", [entityId], null, { kind: "external entity", name });

// "read from" is spelled with an escape because scripts/check-boundaries.mjs reads a quoted
// word ending in "from" as the start of an import.
const ONE_WAY = { written: "written to", read: "read fro\u006d" };

/** DFD-09 on a data store that is only written to or only read from. */
export const storeOneWay = (storeId: string, name: string, how: keyof typeof ONE_WAY): Finding =>
  found("DFD-09", "warning", [storeId], null, { kind: "data store", name, how: ONE_WAY[how] });

/** DFD-10 on a data store shown on the context diagram. */
export const storeOnContext = (storeId: string, name: string, contextId: string): Finding =>
  found("DFD-10", "error", [storeId], contextId, { kind: "data store", name });

/** DFD-11 on a diagram with fewer than three processes. */
export const fewProcesses = (diagramId: string, count: number): Finding =>
  found("DFD-11", "warning", [diagramId], diagramId, { count });

/** DFD-13 on a process with no description. */
export const processWithoutDescription = (processId: string, name: string, diagramId: string): Finding =>
  found("DFD-13", "warning", [processId], diagramId, { kind: "process", name });

/** DFD-15 on a process that sends out a data definition it also receives. */
export const sendsOutUnchanged = (
  processId: string,
  dataId: string,
  name: string,
  data: string,
  diagramId: string,
): Finding => found("DFD-15", "warning", [processId, dataId], diagramId, { kind: "process", name, data });

/** DD-01 on a data structure with no parts. */
export const structureWithoutParts = (structureId: string, name: string): Finding =>
  found("DD-01", "warning", [structureId], null, { kind: "data structure", name });

/** DD-02 on a data structure on a cycle. */
export const structureInCycle = (structureId: string, name: string): Finding =>
  found("DD-02", "error", [structureId], null, { kind: "data structure", name });

/** DD-03 on a data definition nothing carries or contains; `kind` is the definition's own kind. */
export const definitionUnused = (definitionId: string, name: string, kind: "data element" | "data structure"): Finding =>
  found("DD-03", "warning", [definitionId], null, { kind, name });

/** BAL-01 on a parent input whose parts are missing on the child diagram. */
export const inputMissing = (
  processId: string,
  dataId: string,
  data: string,
  process: string,
  missingIds: string[],
  missingNames: string[],
  childId: string,
): Finding =>
  found("BAL-01", "error", [processId, dataId, ...missingIds], childId, {
    data,
    process,
    missing: missingNames.map((name) => quoteName(name, "data definition")).join(", "),
  });

/** BAL-03 on data that crosses the child diagram's edge but not the process's on the parent. */
export const crossesOnlyOnChild = (
  processId: string,
  dataId: string,
  data: string,
  process: string,
  childId: string,
  how: "enters" | "leaves",
): Finding => found("BAL-03", "warning", [processId, dataId], childId, { data, process, how });
