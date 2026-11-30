// A flow line (docs/SPEC.md section 3.5, docs/mockups/BRIEFS.md section 1.3): solid for a
// data flow, dotted for a control flow, with one arrowhead at the end it points to. The
// line's points come from the diagram's geometry, not from React Flow's handles.
import { BaseEdge, type Edge, type EdgeProps } from "@xyflow/react";
import type { FlowView } from "./diagram.ts";
import { pathThrough } from "./geometry.ts";

export type FlowEdge = Edge<{ flow: FlowView }, "flow">;

export function FlowEdgeView({ data, markerEnd }: EdgeProps<FlowEdge>) {
  if (data === undefined) return null;
  const { flow } = data;
  return (
    <BaseEdge
      path={pathThrough(flow.points)}
      className={flow.kind === "controlFlow" ? "flow-line is-control" : "flow-line"}
      markerEnd={markerEnd}
      label={flow.text === "" ? undefined : flow.text}
      labelX={flow.labelAt.x}
      labelY={flow.labelAt.y}
      labelShowBg
      labelBgPadding={[4, 2]}
    />
  );
}

export const edgeTypes = { flow: FlowEdgeView };
