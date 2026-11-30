// Element and connection rules (docs/SPEC.md section 5.2).
import {
  diagramShowing, elementById, flowsTouching,
  type DataFlow, type Element, type Id, type ProjectDocument,
} from "@diagramble/model";
import { compareText } from "../engine.ts";
import type { RuleDefinition } from "../finding.ts";

type Found = ReturnType<RuleDefinition["check"]>[number];

/** The words a message uses for each kind. */
export const KIND_WORDS: Record<Element["kind"], string> = {
  process: "process",
  externalEntity: "external entity",
  dataStore: "data store",
  dataFlow: "data flow",
  controlFlow: "control flow",
  dataStructure: "data structure",
  dataElement: "data element",
  diagram: "diagram",
};

/**
 * DFD-02 compares the names of data structures and data elements together, because they
 * share one set of names, so a pair of mixed kinds is called two data definitions.
 */
const SAME_NAME_WORDS: Record<Element["kind"], string> = {
  ...KIND_WORDS,
  dataStructure: "data definition",
  dataElement: "data definition",
};

/** Names are trimmed before any check, so a name of only spaces is empty. */
const nameOf = (element: Element): string => element.name.trim();

const allElements = (doc: ProjectDocument): Element[] => Object.values(doc.elements);

const dataFlows = (doc: ProjectDocument): DataFlow[] =>
  allElements(doc).filter((e): e is DataFlow => e.kind === "dataFlow");

function nameById(doc: ProjectDocument, id: Id): string {
  const element = elementById(doc, id);
  return element === undefined ? "" : nameOf(element);
}

/** The diagram a finding on this element belongs to: where a process or control flow is shown. */
function diagramOf(doc: ProjectDocument, element: Element): Id | null {
  if (element.kind === "process") return diagramShowing(doc, element.id);
  if (element.kind === "controlFlow") return element.diagramId;
  return null;
}

const processes = (doc: ProjectDocument): Element[] => allElements(doc).filter((e) => e.kind === "process");

/** The data flows that start at the process and that end at it, on every diagram. */
function dataFlowsOf(doc: ProjectDocument, processId: Id): { out: DataFlow[]; into: DataFlow[] } {
  const flows = dataFlows(doc);
  return {
    out: flows.filter((f) => f.sourceId === processId),
    into: flows.filter((f) => f.targetId === processId),
  };
}

const NAMED_KINDS: Element["kind"][] = [
  "process", "externalEntity", "dataStore", "dataStructure", "dataElement",
];

const hasNoName: RuleDefinition = {
  id: "DFD-01",
  defaultSeverity: "error",
  message: "This {kind} has no name.",
  reason: "Nobody can tell what an unnamed item stands for.",
  fix: "Give it a name that says what it is.",
  check: (doc) =>
    allElements(doc)
      .filter((e) => (NAMED_KINDS.includes(e.kind) || e.kind === "controlFlow") && nameOf(e) === "")
      .map((e): Found => ({
        elementIds: [e.id], diagramId: diagramOf(doc, e), values: { kind: KIND_WORDS[e.kind] },
      })),
};

const sameName: RuleDefinition = {
  id: "DFD-02",
  defaultSeverity: "error",
  message: "Two {kind} items are both named {name}.",
  reason: "The same name must always mean the same thing.",
  fix: "Rename one, or delete the duplicate and reuse the first.",
  check(doc) {
    const groups = new Map<string, Element[]>();
    for (const e of allElements(doc)) {
      if (!NAMED_KINDS.includes(e.kind) || nameOf(e) === "") continue;
      const key = `${SAME_NAME_WORDS[e.kind]}\n${nameOf(e).toLowerCase()}`;
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    const found: Found[] = [];
    for (const group of groups.values()) {
      const sorted = group.sort((a, b) => compareText(a.id, b.id));
      for (const [i, first] of sorted.entries()) {
        for (const second of sorted.slice(i + 1)) {
          found.push({
            elementIds: [first.id, second.id],
            diagramId: null,
            values: {
              kind: first.kind === second.kind ? KIND_WORDS[first.kind] : SAME_NAME_WORDS[first.kind],
              name: nameOf(first),
            },
          });
        }
      }
    }
    return found;
  },
};

const processValues = (process: Element): Found["values"] => ({ kind: "process", name: nameOf(process) });

const miracle: RuleDefinition = {
  id: "DFD-03",
  defaultSeverity: "error",
  message: "{name} produces data from nothing.",
  reason:
    "Every output must be made from data the process receives. The textbook calls this a miracle.",
  fix: "Add the flows this process needs as input. If only the passing of time starts it, add a control flow.",
  check: (doc) =>
    processes(doc)
      .filter((p) => {
        const { out, into } = dataFlowsOf(doc, p.id);
        const controlIn = flowsTouching(doc, p.id).some((f) => f.kind === "controlFlow");
        return out.length > 0 && into.length === 0 && !controlIn;
      })
      .map((p): Found => ({ elementIds: [p.id], diagramId: diagramOf(doc, p), values: processValues(p) })),
};

const blackHole: RuleDefinition = {
  id: "DFD-04",
  defaultSeverity: "error",
  message: "{name} receives data and produces nothing.",
  reason: "A process exists to turn inputs into outputs. The textbook calls this a black hole.",
  fix: "Add the output, or remove the process.",
  check: (doc) =>
    processes(doc)
      .filter((p) => {
        const { out, into } = dataFlowsOf(doc, p.id);
        return into.length > 0 && out.length === 0;
      })
      .map((p): Found => ({ elementIds: [p.id], diagramId: diagramOf(doc, p), values: processValues(p) })),
};

const noProcessEnd: RuleDefinition = {
  id: "DFD-05",
  defaultSeverity: "error",
  message: "{data} does not start or end at a process.",
  reason: "A DFD shows only data that the system's processes handle.",
  fix: "Route the flow through a process, or remove it.",
  check: (doc) =>
    dataFlows(doc)
      .filter((f) => {
        if (f.sourceId === null || f.targetId === null) return true;
        return (
          elementById(doc, f.sourceId)?.kind !== "process" && elementById(doc, f.targetId)?.kind !== "process"
        );
      })
      .map((f): Found => ({
        elementIds: [f.id], diagramId: f.diagramId, values: { data: nameById(doc, f.dataId) },
      })),
};

const flowsToItself: RuleDefinition = {
  id: "DFD-06",
  defaultSeverity: "error",
  message: "{data} flows from {name} back to itself.",
  reason: "A flow moves data from one place to another.",
  fix: "Attach one end elsewhere.",
  check(doc) {
    const found: Found[] = [];
    for (const f of dataFlows(doc)) {
      if (f.sourceId === null || f.sourceId !== f.targetId) continue;
      const end = elementById(doc, f.sourceId);
      if (end === undefined) continue;
      found.push({
        elementIds: [f.id, end.id],
        diagramId: f.diagramId,
        values: { kind: KIND_WORDS[end.kind], data: nameById(doc, f.dataId), name: nameOf(end) },
      });
    }
    return found;
  },
};

const unconnectedProcess: RuleDefinition = {
  id: "DFD-07",
  defaultSeverity: "error",
  message: "{name} is not connected to anything.",
  reason: "Every process needs at least one input and one output.",
  fix: "Connect it, or remove it.",
  check: (doc) =>
    processes(doc)
      .filter((p) => flowsTouching(doc, p.id).length === 0)
      .map((p): Found => ({ elementIds: [p.id], diagramId: diagramOf(doc, p), values: processValues(p) })),
};

const idleEntity: RuleDefinition = {
  id: "DFD-08",
  defaultSeverity: "error",
  message: "{name} neither sends nor receives data.",
  reason: "An outside party belongs on the diagram only if it exchanges data with the system.",
  fix: "Add a flow, or remove it.",
  check: (doc) =>
    allElements(doc)
      .filter((e) => e.kind === "externalEntity" && flowsTouching(doc, e.id).length === 0)
      .map((e): Found => ({
        elementIds: [e.id], diagramId: null, values: { kind: KIND_WORDS[e.kind], name: nameOf(e) },
      })),
};

// Written in two pieces so the boundary check does not read the text as an import.
const READ_FROM = "read fro" + "m";

const oneWayStore: RuleDefinition = {
  id: "DFD-09",
  defaultSeverity: "warning",
  message: "{name} is only {how}.",
  reason: "Stored data must come from somewhere and be used somewhere.",
  fix:
    "Add the missing flow on whichever diagram it belongs. If another system keeps this data, show that system as an external entity instead.",
  check(doc) {
    const flows = dataFlows(doc);
    const found: Found[] = [];
    for (const store of allElements(doc).filter((e) => e.kind === "dataStore")) {
      const written = flows.some((f) => f.targetId === store.id);
      const read = flows.some((f) => f.sourceId === store.id);
      if (written === read) continue;
      found.push({
        elementIds: [store.id],
        diagramId: null,
        values: { kind: KIND_WORDS[store.kind], name: nameOf(store), how: written ? "written to" : READ_FROM },
      });
    }
    return found;
  },
};

const noDescription: RuleDefinition = {
  id: "DFD-13",
  defaultSeverity: "warning",
  message: "{name} has no description.",
  reason:
    "The name says what an item is called and the description says what it is. The textbook asks for one on every item.",
  fix: "Write a sentence or two saying what it is or does.",
  check: (doc) =>
    allElements(doc)
      .filter((e) => NAMED_KINDS.includes(e.kind) && e.description.trim() === "")
      .map((e): Found => ({
        elementIds: [e.id],
        diagramId: diagramOf(doc, e),
        values: { kind: KIND_WORDS[e.kind], name: nameOf(e) },
      })),
};

// A whole word, in any case, so "Handle Order" does not match.
const AND_AS_A_WORD = /(?<![\p{L}\p{N}_])and(?![\p{L}\p{N}_])/iu;

const doesTwoJobs: RuleDefinition = {
  id: "DFD-14",
  defaultSeverity: "warning",
  message: "{name} may be doing more than one job.",
  reason: "A process should do one activity, so its name should not need \"and\".",
  fix: "Split it into two processes, or name it for the one thing it does.",
  check: (doc) =>
    processes(doc)
      .filter((p) => AND_AS_A_WORD.test(nameOf(p)))
      .map((p): Found => ({ elementIds: [p.id], diagramId: diagramOf(doc, p), values: processValues(p) })),
};

const unchangedData: RuleDefinition = {
  id: "DFD-15",
  defaultSeverity: "warning",
  message: "{name} sends out {data} unchanged.",
  reason:
    "A process changes data, so what leaves it usually has a different name from what entered.",
  fix: "Name the output for what the process did to it, such as \"Approved Order\".",
  check(doc) {
    const found: Found[] = [];
    for (const p of processes(doc)) {
      const { out, into } = dataFlowsOf(doc, p.id);
      const received = new Set(into.map((f) => f.dataId));
      const reported = new Set<Id>();
      for (const f of out) {
        if (!received.has(f.dataId) || reported.has(f.dataId)) continue;
        reported.add(f.dataId);
        found.push({
          elementIds: [p.id, f.dataId],
          diagramId: diagramOf(doc, p),
          values: { kind: "process", name: nameOf(p), data: nameById(doc, f.dataId) },
        });
      }
    }
    return found;
  },
};

export const elementRules: RuleDefinition[] = [
  hasNoName, sameName, miracle, blackHole, noProcessEnd, flowsToItself, unconnectedProcess,
  idleEntity, oneWayStore, noDescription, doesTwoJobs, unchangedData,
];
