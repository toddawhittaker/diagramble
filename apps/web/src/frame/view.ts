import type { Id } from "@diagramble/model";

/** The two views of one diagram, each a path of its own so back and reload keep it. */
export type DiagramView = "canvas" | "outline";

export function diagramPathname(diagramId: Id, view: DiagramView): string {
  return view === "outline" ? `/diagrams/${diagramId}/outline` : `/diagrams/${diagramId}`;
}

/** Navigation state asking the new page to put focus on its heading, after Expand or Open diagram. */
export const FOCUS_HEADING = { focusHeading: true } as const;

export function wantsHeadingFocus(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { focusHeading?: unknown }).focusHeading === true;
}
