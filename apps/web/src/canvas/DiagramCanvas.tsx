// One diagram on a React Flow canvas (docs/SPEC.md sections 3.5 and 4.1). It draws what
// buildDiagram says and changes the model only through commands: a drag sends one
// moveOccurrence when it ends, and keyboard moves send one when the keys have been quiet
// or the symbol loses focus, so each move is one undo step.
import {
  MarkerType, ReactFlow,
  type OnNodeDrag, type OnNodesChange, type ReactFlowProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { occurrenceById, type Command, type ProjectDocument, type SessionResult } from "@diagramble/model";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { newId } from "../store/ids.ts";
import { buildDiagram } from "./diagram.ts";
import { expandCommand } from "./expand.ts";
import { edgeTypes, type FlowEdge } from "./FlowEdge.tsx";
import type { Point } from "./geometry.ts";
import { CanvasActionsContext, nodeTypes, type CanvasActions, type EndNode, type SymbolNode } from "./nodes.tsx";
import { createSettler } from "./settle.ts";
import { ZoomControl } from "./ZoomControl.tsx";
import "./canvas.css";

/** What the tool strip changes on React Flow: how clicks and drags on the canvas behave. */
export type CanvasFlowProps = Pick<
  ReactFlowProps<SymbolNode | EndNode, FlowEdge>,
  "className" | "nodesDraggable" | "nodesConnectable" | "connectionMode" | "isValidConnection" | "onConnect" | "onPaneClick" | "onNodeClick"
>;

type Props = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: (command: Command) => SessionResult;
  onOpenDiagram: (diagramId: string) => void;
  makeId?: () => string;
  /** Tools drawn over the canvas, inside React Flow, so they can use its hooks and panels. */
  children?: ReactNode;
  flowProps?: CanvasFlowProps;
  /** The status line's sentence, when the tools share it; otherwise the canvas keeps its own. */
  message?: string;
  onMessage?: (message: string) => void;
};

// When an id is already taken, the browser makes new ones and sends the command again
// (SPEC.md 3.2); a second clash in a row is all but impossible.
const ID_ATTEMPTS = 3;

const ARIA_LABELS = {
  "node.a11yDescription.default":
    "Press Enter or Space to select it, then use the arrow keys to move it. Hold Shift to move it further.",
  "edge.a11yDescription.default": "A flow line. Change its data and its ends in the outline.",
  "node.a11yDescription.ariaLiveMessage": ({ direction }: { direction: string }) => `Moved ${direction}.`,
};

export function DiagramCanvas({
  doc, diagramId, dispatch, onOpenDiagram, makeId = newId, children, flowProps, ...status
}: Props) {
  // Where each symbol being moved is drawn until its move is committed, by occurrence id.
  const moved = useRef(new Map<string, Point>());
  const dragging = useRef(new Set<string>());
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [ownMessage, setOwnMessage] = useState("");
  const message = status.message ?? ownMessage;
  const setMessage = status.onMessage ?? setOwnMessage;
  const latest = useRef({ doc, dispatch, onOpenDiagram, makeId, setMessage });
  useLayoutEffect(() => {
    latest.current = { doc, dispatch, onOpenDiagram, makeId, setMessage };
  });

  const commit = useCallback((ids: string[]) => {
    const { doc, dispatch } = latest.current;
    for (const id of ids) {
      const to = moved.current.get(id);
      moved.current.delete(id);
      const occurrence = occurrenceById(doc, id);
      if (to === undefined || occurrence === undefined) continue;
      if (to.x === occurrence.x && to.y === occurrence.y) continue;
      const result = dispatch({
        type: "moveOccurrence",
        args: { occurrenceId: id, x: to.x, y: to.y, width: occurrence.width, height: occurrence.height },
      });
      if (!result.ok) latest.current.setMessage(result.message);
    }
    redraw();
  }, []);

  const settler = useMemo(() => createSettler(commit), [commit]);
  // Leaving the diagram commits a keyboard move still waiting for the keys to be quiet.
  useEffect(() => () => settler.flush(), [settler]);

  const onNodesChange = useCallback<OnNodesChange<SymbolNode | EndNode>>(
    (changes) => {
      let changed = false;
      for (const change of changes.getByType("position")) {
        if (change.position === undefined) continue;
        moved.current.set(change.id, change.position);
        changed = true;
        // A drag commits when it ends; anything else that moves a symbol is the keyboard.
        if (change.dragging !== true && !dragging.current.has(change.id)) settler.touch(change.id);
      }
      const selections = changes.getByType("select");
      if (selections.length > 0) {
        setSelected((before) => {
          const after = new Set(before);
          for (const { id, selected: on } of selections) {
            if (on) after.add(id);
            else after.delete(id);
          }
          return after;
        });
      }
      if (changed) redraw();
    },
    [settler],
  );

  const onNodeDragStart = useCallback<OnNodeDrag<SymbolNode | EndNode>>((_event, _node, nodes) => {
    for (const node of nodes) dragging.current.add(node.id);
  }, []);

  const onNodeDragStop = useCallback<OnNodeDrag<SymbolNode | EndNode>>(
    (_event, _node, nodes) => {
      for (const node of nodes) {
        dragging.current.delete(node.id);
        moved.current.set(node.id, node.position);
      }
      commit(nodes.map((node) => node.id));
    },
    [commit],
  );

  const actions = useMemo<CanvasActions>(
    () => ({
      openDiagram: (id) => latest.current.onOpenDiagram(id),
      expand(processId) {
        for (let attempt = 0; attempt < ID_ATTEMPTS; attempt += 1) {
          const { doc, dispatch, onOpenDiagram, makeId } = latest.current;
          const command = expandCommand(doc, processId, makeId);
          const result = dispatch(command);
          if (result.ok) {
            onOpenDiagram(command.args.diagramId);
            return;
          }
          if (result.code !== "idInUse") {
            latest.current.setMessage(result.message);
            return;
          }
        }
      },
    }),
    [],
  );

  const view = buildDiagram(doc, diagramId, moved.current);
  const nodes: (SymbolNode | EndNode)[] = [
    ...view.symbols.map((symbol): SymbolNode => ({
      id: symbol.id,
      type: "symbol",
      position: { x: symbol.rect.x, y: symbol.rect.y },
      width: symbol.rect.width,
      height: symbol.rect.height,
      // The size is fixed, so React Flow need not measure it again on every render.
      measured: { width: symbol.rect.width, height: symbol.rect.height },
      data: { symbol },
      ariaLabel: symbol.label,
      selected: selected.has(symbol.id),
    })),
    ...view.ends.map((end): EndNode => ({
      id: end.id,
      type: "end",
      position: { x: end.rect.x, y: end.rect.y },
      width: end.rect.width,
      height: end.rect.height,
      measured: { width: end.rect.width, height: end.rect.height },
      data: { end },
      draggable: false,
      selectable: false,
      focusable: false,
      // The flow's accessible name already says where this end is.
      domAttributes: { "aria-hidden": true },
    })),
  ];
  const edges: FlowEdge[] = view.flows.map((flow) => ({
    id: flow.id,
    type: "flow",
    source: flow.sourceId,
    target: flow.targetId,
    data: { flow },
    ariaLabel: flow.label,
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "var(--canvas-ink)" },
  }));

  return (
    <CanvasActionsContext value={actions}>
      <section className="canvas" aria-label="Diagram canvas" onBlur={() => settler.flush()}>
        <ReactFlow<SymbolNode | EndNode, FlowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={onNodeDragStart}
          onNodeDragStop={onNodeDragStop}
          nodesConnectable={false}
          deleteKeyCode={null}
          ariaLabelConfig={ARIA_LABELS}
          minZoom={0.25}
          maxZoom={2}
          fitView
          {...flowProps}
        >
          <ZoomControl />
          {children}
        </ReactFlow>
        <p className="canvas-status" role="status">
          {message}
        </p>
      </section>
    </CanvasActionsContext>
  );
}
