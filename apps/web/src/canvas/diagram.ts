// What the canvas draws for one diagram (docs/SPEC.md sections 3.3 and 3.5): its symbols,
// the notes and dots that stand for flow ends with no symbol, and its flow lines, each
// with an accessible name. A pure function of the document and of the positions the
// student is moving symbols to but has not committed yet.
import {
  childDiagram, elementById, occurrencesOn, processNumber, storeLabel,
  type ProjectDocument,
} from "@diagramble/model";
import {
  boundingBox, center, contains, controlFlowStart, freeEndSpot, linePoints, nearestSide, NOTE_SIZE, offsetLine,
  PARALLEL_GAP, pointAlong, rectAround, UNATTACHED_SIZE, type FreeEnd, type LineEnd, type Point, type Rect,
} from "./geometry.ts";
import { KIND_NAMES, type SymbolKind } from "../store/kinds.ts";

export type SymbolView = {
  /** The occurrence's id, which is also the symbol's id on the canvas. */
  id: string;
  elementId: string;
  kind: SymbolKind;
  rect: Rect;
  /** The process number or the data store's label; empty for an external entity. */
  tag: string;
  name: string;
  /** The accessible name: kind, tag and name. */
  label: string;
  /** For a process: the diagram that decomposes it, or null if it has none yet. */
  childDiagramId: string | null;
};

export type EndView = {
  /** The route's id and which end it is, such as "r1/source". */
  id: string;
  kind: FreeEnd | "controlStart";
  rect: Rect;
  /** The note's words for an off-diagram end; empty for the others. */
  text: string;
};

export type FlowView = {
  /** The route's id, which is also the line's id on the canvas. */
  id: string;
  flowId: string;
  kind: "dataFlow" | "controlFlow";
  /** The canvas ids of the two things the line runs between: symbols or ends. */
  sourceId: string;
  targetId: string;
  points: Point[];
  labelAt: Point;
  /** The carried data's name, or the control flow's event. */
  text: string;
  label: string;
};

export type DiagramView = { symbols: SymbolView[]; ends: EndView[]; flows: FlowView[] };

function nameOrUnnamed(name: string): string {
  return name === "" ? "unnamed" : name;
}

function symbolLabel(kind: SymbolKind, tag: string, name: string): string {
  return [KIND_NAMES[kind], tag, nameOrUnnamed(name)].filter((part) => part !== "").join(" ");
}

/** The note on an off-diagram end (SPEC.md 3.3): "From Process 2" at a source, "To Process 2" at a target. */
function offDiagramText(doc: ProjectDocument, processId: string, end: "source" | "target"): string {
  return `${end === "source" ? "From" : "To"} Process ${processNumber(doc, processId)}`;
}

function symbolsOf(doc: ProjectDocument, diagramId: string, moved: ReadonlyMap<string, Point>): SymbolView[] {
  const symbols: SymbolView[] = [];
  for (const occurrence of occurrencesOn(doc, diagramId)) {
    const element = elementById(doc, occurrence.elementId);
    if (element === undefined) continue;
    if (element.kind !== "process" && element.kind !== "externalEntity" && element.kind !== "dataStore") continue;
    const at = moved.get(occurrence.id) ?? occurrence;
    const tag =
      element.kind === "process" ? processNumber(doc, element.id)
      : element.kind === "dataStore" ? storeLabel(doc, element.id)
      : "";
    symbols.push({
      id: occurrence.id,
      elementId: element.id,
      kind: element.kind,
      rect: { x: at.x, y: at.y, width: occurrence.width, height: occurrence.height },
      tag,
      name: element.name,
      label: symbolLabel(element.kind, tag, element.name),
      childDiagramId: element.kind === "process" ? childDiagram(doc, element.id) : null,
    });
  }
  return symbols;
}

type Side = "source" | "target";

// Where a label may go along its line, best first: the middle, then either side of it.
const LABEL_SPOTS = [0.5, 0.35, 0.65, 0.25, 0.75];

/** The first spot along the line, from `start`, whose label would not sit on a symbol. */
function labelSpot(points: Point[], symbols: SymbolView[], start = 0.5): Point {
  const spots = [start, ...LABEL_SPOTS.filter((f) => f !== start)];
  for (const fraction of spots) {
    const spot = pointAlong(points, fraction);
    if (!symbols.some((s) => contains(s.rect, spot))) return spot;
  }
  return pointAlong(points, start);
}

/** The two symbols' ids in a fixed order, so A to B and B to A share one key. */
function pairKey(a: string, b: string): string {
  return a < b ? `${a} ${b}` : `${b} ${a}`;
}

/**
 * Builds the view of one diagram. `moved` holds the positions of symbols the student is
 * dragging or moving with the keys, by occurrence id, before the move is committed.
 */
export function buildDiagram(
  doc: ProjectDocument,
  diagramId: string,
  moved: ReadonlyMap<string, Point> = new Map(),
): DiagramView {
  const symbols = symbolsOf(doc, diagramId, moved);
  const byId = new Map(symbols.map((s) => [s.id, s]));
  const box = boundingBox(symbols.map((s) => s.rect));
  const routes = Object.values(doc.views.routes)
    .filter((r) => r.diagramId === diagramId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const ends: EndView[] = [];
  const flows: FlowView[] = [];
  const stacks = new Map<string, number>();
  const controlCounts = new Map<string, number>();
  for (const route of routes) {
    const flow = elementById(doc, route.flowId);
    if (flow?.kind === "controlFlow" && route.targetOccurrenceId !== null) {
      const key = route.targetOccurrenceId;
      controlCounts.set(key, (controlCounts.get(key) ?? 0) + 1);
    }
  }
  const controlSeen = new Map<string, number>();
  // Straight data flows between the same two symbols are drawn side by side (SPEC.md 3.5).
  const pairCounts = new Map<string, number>();
  for (const route of routes) {
    const { sourceOccurrenceId: s, targetOccurrenceId: t } = route;
    if (s === null || t === null || s === t || route.points.length > 0) continue;
    if (!byId.has(s) || !byId.has(t) || elementById(doc, route.flowId)?.kind !== "dataFlow") continue;
    pairCounts.set(pairKey(s, t), (pairCounts.get(pairKey(s, t)) ?? 0) + 1);
  }
  const pairSeen = new Map<string, number>();

  for (const route of routes) {
    const flow = elementById(doc, route.flowId);
    if (flow?.kind === "controlFlow") {
      const target = route.targetOccurrenceId === null ? undefined : byId.get(route.targetOccurrenceId);
      if (target === undefined) continue;
      const index = controlSeen.get(target.id) ?? 0;
      controlSeen.set(target.id, index + 1);
      const start = controlFlowStart(target.rect, index, controlCounts.get(target.id) ?? 1);
      const startId = `${route.id}/source`;
      ends.push({ id: startId, kind: "controlStart", rect: rectAround(start, 1, 1), text: "" });
      const points = linePoints({ point: start }, { rect: target.rect }, route.points);
      flows.push({
        id: route.id, flowId: flow.id, kind: "controlFlow", sourceId: startId, targetId: target.id,
        points, labelAt: labelSpot(points, symbols), text: flow.name,
        label: `Control flow ${nameOrUnnamed(flow.name)}: into ${target.label}`,
      });
      continue;
    }
    if (flow?.kind !== "dataFlow") continue;

    const attached = (side: Side): SymbolView | undefined => {
      const occurrenceId = side === "source" ? route.sourceOccurrenceId : route.targetOccurrenceId;
      return occurrenceId === null ? undefined : byId.get(occurrenceId);
    };
    const source = attached("source");
    const target = attached("target");
    const bends = [...route.points];

    // A free end with a stored point is drawn there (SPEC.md 3.5); otherwise at a spot
    // worked out from the symbols' box, and nothing is written to the model.
    const freeEnd = (side: Side, other: SymbolView | undefined): { view: EndView; end: LineEnd; words: string } => {
      const elementId = side === "source" ? flow.sourceId : flow.targetId;
      const kind: FreeEnd = elementId === null ? "unattached" : "offDiagram";
      const text = elementId === null ? "" : offDiagramText(doc, elementId, side);
      const stored = side === "target" ? bends.pop() : bends.shift();
      const spot = stored ?? spotFor(kind, other);
      const rect = kind === "offDiagram"
        ? rectAround(spot, NOTE_SIZE.width, NOTE_SIZE.height)
        : rectAround(spot, UNATTACHED_SIZE, UNATTACHED_SIZE);
      const words = elementId === null
        ? "an unattached end"
        : `${symbolLabel("process", processNumber(doc, elementId), elementById(doc, elementId)?.name ?? "")} (off this diagram)`;
      return {
        view: { id: `${route.id}/${side}`, kind, rect, text },
        end: kind === "offDiagram" ? { rect } : { point: spot },
        words,
      };
    };
    const spotFor = (kind: FreeEnd, other: SymbolView | undefined): Point => {
      const reference = other === undefined ? center(box) : center(other.rect);
      const side = nearestSide(box, reference);
      const key = `${kind}:${side}:${Math.round(side === "left" || side === "right" ? reference.y : reference.x)}`;
      const index = stacks.get(key) ?? 0;
      stacks.set(key, index + 1);
      return freeEndSpot(box, side, reference, kind, index);
    };

    const from = source === undefined ? freeEnd("source", target) : undefined;
    const to = target === undefined ? freeEnd("target", source) : undefined;
    if (from !== undefined) ends.push(from.view);
    if (to !== undefined) ends.push(to.view);
    const key = source === undefined || target === undefined ? undefined : pairKey(source.id, target.id);
    const count = key === undefined ? 0 : pairCounts.get(key) ?? 0;
    let points: Point[];
    let labelStart = 0.5;
    if (source !== undefined && target !== undefined && key !== undefined && count > 1 && bends.length === 0) {
      const index = pairSeen.get(key) ?? 0;
      pairSeen.set(key, index + 1);
      const step = index - (count - 1) / 2;
      const [first, second] = source.id < target.id ? [source, target] : [target, source];
      points = offsetLine(source.rect, target.rect, first.rect, second.rect, step * PARALLEL_GAP);
      // The labels move apart along the lines too, so they never sit one on another.
      const along = Math.min(0.8, Math.max(0.2, 0.5 + step * 0.2));
      labelStart = source === first ? along : 1 - along;
    } else {
      points = linePoints(
        from?.end ?? { rect: (source as SymbolView).rect },
        to?.end ?? { rect: (target as SymbolView).rect },
        bends,
      );
    }
    const data = elementById(doc, flow.dataId);
    const text = data?.name ?? "";
    flows.push({
      id: route.id,
      flowId: flow.id,
      kind: "dataFlow",
      sourceId: from?.view.id ?? (source as SymbolView).id,
      targetId: to?.view.id ?? (target as SymbolView).id,
      points,
      labelAt: labelSpot(points, symbols, labelStart),
      text,
      label: `Data flow ${text === "" ? "unnamed" : text}: from ${from?.words ?? (source as SymbolView).label} to ${to?.words ?? (target as SymbolView).label}`,
    });
  }
  return { symbols, ends, flows };
}
