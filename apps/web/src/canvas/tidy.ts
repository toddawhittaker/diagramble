// "Tidy this diagram" (docs/SPEC.md sections 3.5 and 4.1): the graph handed to the elkjs
// layered layout, and the moves that turn its answer into commands. Symbols keep their
// size; only their places change, and routes are left alone.
import type { ElkNode } from "elkjs/lib/elk-api";
import { apply, type Command, type ProjectDocument } from "@diagramble/model";
import type { DiagramView } from "./diagram.ts";

const LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.spacing.nodeNode": "60",
  "elk.layered.spacing.nodeNodeBetweenLayers": "100",
};

/** One node per symbol, one edge per flow line between two symbols. */
export function layoutGraph(view: DiagramView): ElkNode {
  const symbols = new Set(view.symbols.map((s) => s.id));
  return {
    id: "diagram",
    layoutOptions: LAYOUT_OPTIONS,
    children: view.symbols.map((s) => ({ id: s.id, width: s.rect.width, height: s.rect.height })),
    edges: view.flows
      .filter((f) => symbols.has(f.sourceId) && symbols.has(f.targetId))
      .map((f) => ({ id: f.id, sources: [f.sourceId], targets: [f.targetId] })),
  };
}

function topLeft(points: { x: number; y: number }[]): { x: number; y: number } {
  return {
    x: Math.min(...points.map((p) => p.x)),
    y: Math.min(...points.map((p) => p.y)),
  };
}

/**
 * One moveOccurrence for each symbol the layout puts somewhere new. The layout is shifted
 * so the diagram's top-left corner stays where it was, and so the view does not jump.
 */
export function tidyMoves(view: DiagramView, laidOut: ElkNode): Command[] {
  const placed = new Map((laidOut.children ?? []).map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]));
  const symbols = view.symbols.filter((s) => placed.has(s.id));
  if (symbols.length === 0) return [];
  const from = topLeft(symbols.map((s) => s.rect));
  const to = topLeft([...placed.values()]);
  const moves: Command[] = [];
  for (const symbol of symbols) {
    const at = placed.get(symbol.id) ?? symbol.rect;
    const x = Math.round(at.x - to.x + from.x);
    const y = Math.round(at.y - to.y + from.y);
    if (x === symbol.rect.x && y === symbol.rect.y) continue;
    moves.push({
      type: "moveOccurrence",
      args: { occurrenceId: symbol.id, x, y, width: symbol.rect.width, height: symbol.rect.height },
    });
  }
  return moves;
}

/**
 * Why the model would refuse one of the moves, run one after another on a scratch copy,
 * or nothing when it takes them all. Tidy sends every move or none, never half a layout.
 */
export function refusalOf(doc: ProjectDocument, moves: readonly Command[]): string | undefined {
  let scratch = doc;
  for (const move of moves) {
    const result = apply(scratch, move, "student");
    if (!result.ok) return result.message;
    scratch = result.doc;
  }
  return undefined;
}
