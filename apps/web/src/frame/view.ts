import type { Id } from "@diagramble/model";

/** The two views of one diagram, each a path of its own so back and reload keep it. */
export type DiagramView = "canvas" | "outline";

export function diagramPathname(diagramId: Id, view: DiagramView): string {
  return view === "outline" ? `/diagrams/${diagramId}/outline` : `/diagrams/${diagramId}`;
}
