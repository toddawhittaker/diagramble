// Runs the elkjs layout. The library is large, so it is fetched the first time a student
// asks for a tidy, not with the page.
import type { ElkNode } from "elkjs/lib/elk-api";

export async function runLayout(graph: ElkNode): Promise<ElkNode> {
  const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
  return new ELK().layout(graph);
}
