// Runs the elkjs layout. The library is large, so it is fetched the first time a student
// asks for a tidy, not with the page.
import type { ElkNode } from "elkjs/lib/elk-api";

/** The layout library could not be fetched, so only a reload will bring it. */
export class LayoutUnavailable extends Error {}

export async function runLayout(graph: ElkNode): Promise<ElkNode> {
  const ELK = await import("elkjs/lib/elk.bundled.js").then(
    (module) => module.default,
    (cause: unknown) => {
      throw new LayoutUnavailable("The layout library could not be loaded.", { cause });
    },
  );
  return new ELK().layout(graph);
}
