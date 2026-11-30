// The things a diagram draws as nodes: the Gane and Sarson symbols (docs/SPEC.md section
// 3.5, docs/mockups/BRIEFS.md section 1.3), and the notes, dots and starting points of
// flow ends that have no symbol.
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { createContext, useContext } from "react";
import { Button } from "react-aria-components";
import type { EndView, SymbolView } from "./diagram.ts";

export type SymbolNode = Node<{ symbol: SymbolView }, "symbol">;
export type EndNode = Node<{ end: EndView }, "end">;

/** What a process's action does: open its child diagram, or expand it into one. */
export type CanvasActions = {
  openDiagram: (diagramId: string) => void;
  expand: (processId: string) => void;
};

export const CanvasActionsContext = createContext<CanvasActions>({
  openDiagram: () => {},
  expand: () => {},
});

/**
 * React Flow draws a line only between nodes with handles. Lines here are worked out
 * from the symbols' boxes, so the handles are hidden. While the Data flow tool is on, the
 * source handle covers the whole symbol, so a drag can start and end anywhere on one.
 */
function Handles() {
  return (
    <>
      <Handle type="source" position={Position.Top} className="canvas-handle" aria-hidden />
      <Handle type="target" position={Position.Top} className="canvas-handle" isConnectable={false} aria-hidden />
    </>
  );
}

function Name({ name }: { name: string }) {
  return name === "" ? <span className="symbol-name is-missing">No name</span> : <span className="symbol-name">{name}</span>;
}

/**
 * Opens the child diagram, or expands the process when it has none. A button, so it is
 * reached with Tab; `nodrag` keeps a press on it from starting a drag of the symbol.
 */
function ProcessAction({ symbol }: { symbol: SymbolView }) {
  const actions = useContext(CanvasActionsContext);
  const child = symbol.childDiagramId;
  return child === null ? (
    <Button className="nodrag symbol-action" aria-label={`Expand process ${symbol.tag}`} onPress={() => actions.expand(symbol.elementId)}>
      Expand
    </Button>
  ) : (
    <Button className="nodrag symbol-action" aria-label={`Open diagram of process ${symbol.tag}`} onPress={() => actions.openDiagram(child)}>
      Open diagram
    </Button>
  );
}

export function SymbolNodeView({ data }: NodeProps<SymbolNode>) {
  const { symbol } = data;
  switch (symbol.kind) {
    case "process":
      return (
        <div className="symbol symbol-process">
          <div className="process-band">{symbol.tag}</div>
          <Name name={symbol.name} />
          <ProcessAction symbol={symbol} />
          <Handles />
        </div>
      );
    case "dataStore":
      return (
        <div className="symbol symbol-store">
          <span className="store-tag">{symbol.tag}</span>
          <Name name={symbol.name} />
          <Handles />
        </div>
      );
    case "externalEntity":
      return (
        <div className="symbol symbol-entity">
          <Name name={symbol.name} />
          <Handles />
        </div>
      );
  }
}

/** A note for an off-diagram end, a dot for an unattached end, nothing for a control flow's start. */
export function EndNodeView({ data }: NodeProps<EndNode>) {
  const { end } = data;
  const shape =
    end.kind === "offDiagram" ? <div className="end-note">{end.text}</div>
    : end.kind === "unattached" ? <div className="end-dot" />
    : null;
  return (
    <>
      {shape}
      <Handles />
    </>
  );
}

export const nodeTypes = { symbol: SymbolNodeView, end: EndNodeView };
