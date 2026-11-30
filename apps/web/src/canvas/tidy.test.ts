import type { ElkNode } from "elkjs/lib/elk-api";
import { describe, expect, test } from "vitest";
import { buildDiagram } from "./diagram.ts";
import { shop } from "./test-fixture.ts";
import { layoutGraph, refusalOf, tidyMoves } from "./tidy.ts";

function level0View() {
  const world = shop();
  return buildDiagram(world.store.getSession().doc, world.level0, new Map());
}

describe("layoutGraph", () => {
  test("has one node per symbol, at the symbol's size", () => {
    const view = level0View();
    const graph = layoutGraph(view);
    expect(graph.children).toEqual(view.symbols.map((s) => ({ id: s.id, width: s.rect.width, height: s.rect.height })));
    expect(graph.layoutOptions?.["elk.algorithm"]).toBe("layered");
  });

  test("has an edge only for a line between two symbols, so a control flow's start is left out", () => {
    const view = level0View();
    const graph = layoutGraph(view);
    const symbols = new Set(view.symbols.map((s) => s.id));
    expect(graph.edges?.length).toBeGreaterThan(0);
    for (const edge of graph.edges ?? []) {
      expect(symbols.has(edge.sources[0] ?? "")).toBe(true);
      expect(symbols.has(edge.targets[0] ?? "")).toBe(true);
    }
    const control = view.flows.find((f) => f.kind === "controlFlow");
    expect(graph.edges?.some((e) => e.id === control?.id)).toBe(false);
  });
});

// SPEC.md 4.1: one moveOccurrence per moved symbol; sizes kept.
describe("tidyMoves", () => {
  function laidOut(view: ReturnType<typeof level0View>, at: (index: number) => { x: number; y: number }): ElkNode {
    return { id: "diagram", children: view.symbols.map((s, i) => ({ id: s.id, ...at(i) })) };
  }

  test("sends one move per symbol that changes place, keeping its size", () => {
    const view = level0View();
    const moves = tidyMoves(view, laidOut(view, (i) => ({ x: i * 300, y: i * 10 })));
    expect(moves.length).toBeGreaterThan(0);
    for (const move of moves) {
      expect(move.type).toBe("moveOccurrence");
      const args = move.args as { occurrenceId: string; width: number; height: number };
      const symbol = view.symbols.find((s) => s.id === args.occurrenceId);
      expect({ width: args.width, height: args.height }).toEqual({ width: symbol?.rect.width, height: symbol?.rect.height });
    }
  });

  test("keeps the diagram's top-left corner where it was", () => {
    const view = level0View();
    const left = Math.min(...view.symbols.map((s) => s.rect.x));
    const top = Math.min(...view.symbols.map((s) => s.rect.y));
    const moves = tidyMoves(view, laidOut(view, (i) => ({ x: 12 + i * 300, y: 12 + i * 7 })));
    const placed = view.symbols.map((s) => {
      const move = moves.find((m) => (m.args as { occurrenceId: string }).occurrenceId === s.id);
      return (move?.args as { x: number; y: number } | undefined) ?? s.rect;
    });
    expect(Math.min(...placed.map((p) => p.x))).toBe(left);
    expect(Math.min(...placed.map((p) => p.y))).toBe(top);
  });

  test("sends nothing for a layout that matches the diagram", () => {
    const view = level0View();
    const same = laidOut(view, (i) => ({ x: (view.symbols[i]?.rect.x ?? 0) + 50, y: (view.symbols[i]?.rect.y ?? 0) + 50 }));
    expect(tidyMoves(view, same)).toEqual([]);
  });

  test("rounds to whole canvas units", () => {
    const view = level0View();
    const moves = tidyMoves(view, laidOut(view, (i) => ({ x: i * 133.33, y: i * 0.4 })));
    for (const move of moves) {
      const { x, y } = move.args as { x: number; y: number };
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
    }
  });

  test("sends nothing for an empty layout", () => {
    expect(tidyMoves(level0View(), { id: "diagram" })).toEqual([]);
  });
});

// Tidy sends every move or none (SPEC.md 3.5): the moves are tried in turn on a copy first.
describe("refusalOf", () => {
  const move = (occurrenceId: string, x: number) => ({
    type: "moveOccurrence",
    args: { occurrenceId, x, y: 0, width: 160, height: 120 },
  });

  test("is nothing when the model takes every move, and leaves the document alone", () => {
    const world = shop();
    const doc = world.store.getSession().doc;
    expect(refusalOf(doc, [move("book-o", 10), move("groom-o", 400)])).toBeUndefined();
    expect(doc.views.occurrences["book-o"]?.x).toBe(200);
  });

  test("is the model's reason when any move is refused, even the last", () => {
    const doc = shop().store.getSession().doc;
    expect(refusalOf(doc, [move("book-o", 10), move("gone", 0)])).toBe("That shape is not on any diagram.");
  });
});
