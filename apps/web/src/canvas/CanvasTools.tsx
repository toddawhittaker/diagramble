// The canvas with its tool strip and the Tidy button (docs/SPEC.md section 4.1,
// docs/mockups/BRIEFS.md section 3). A symbol tool places a symbol where the canvas is
// clicked; Data flow connects two symbols by drag; Control flow starts a clicked process.
// Move moves a clicked symbol to the next point clicked, the single-pointer way to move one
// (WCAG 2.5.7). Each sends one command; every refusal is said in the canvas's status line.
// The outline is the keyboard path to the same edits.
import {
  ConnectionMode, Panel, ReactFlowProvider, useReactFlow,
  type IsValidConnection, type OnConnect, type NodeMouseHandler,
} from "@xyflow/react";
import { occurrenceById, type Command, type ProjectDocument, type SessionResult } from "@diagramble/model";
import { useEffect, useState, type MouseEvent } from "react";
import { Button, ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { newId } from "../store/ids.ts";
import { KIND_NAMES } from "../store/kinds.ts";
import { useStatusMessage } from "../status/StatusLine.tsx";
import { buildDiagram } from "./diagram.ts";
import { DiagramCanvas, type CanvasFlowProps } from "./DiagramCanvas.tsx";
import { runLayout } from "./elk.ts";
import type { Point } from "./geometry.ts";
import { layoutGraph, tidyMoves } from "./tidy.ts";
import { CarriesField, NameField, ToolDialog } from "./ToolDialog.tsx";
import {
  addControlFlowCommand, addFlowCommand, addSymbolCommand, dataChoices, isSymbolTool, moveToCommand, TOOLS,
  type SymbolTool, type Tool,
} from "./tools.ts";
import "./tools.css";

type Props = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: (command: Command) => SessionResult;
  onOpenDiagram: (diagramId: string) => void;
  makeId?: () => string;
};

type Asking =
  | { kind: "symbol"; tool: SymbolTool; at: Point }
  | { kind: "flow"; source: string; target: string }
  | { kind: "control"; target: string };

const kindWord = (tool: SymbolTool) => KIND_NAMES[tool].toLowerCase();

export function CanvasTools(props: Props) {
  return (
    <ReactFlowProvider>
      <ToolsOnCanvas {...props} />
    </ReactFlowProvider>
  );
}

function ToolsOnCanvas({ doc, diagramId, dispatch, onOpenDiagram, makeId = newId }: Props) {
  const flow = useReactFlow();
  const [tool, setTool] = useState<Tool>("select");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useStatusMessage();
  const [tidying, setTidying] = useState(false);
  // The symbol the Move tool has picked up, by occurrence id, with its accessible name.
  const [moving, setMoving] = useState<{ id: string; label: string } | null>(null);

  const choose = (next: Tool) => {
    setTool(next);
    setMoving(null);
    setMessage(TOOLS.find((t) => t.id === next)?.hint ?? "");
  };

  // Escape puts down the Move tool, and whatever it picked up, without moving anything.
  useEffect(() => {
    if (tool !== "move") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setTool("select");
      setMoving(null);
      setMessage("Move cancelled; nothing moved.");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tool, setMessage]);

  // Each tool makes one thing, then hands back to Select.
  const send = (command: Command, done: string) => {
    setAsking(null);
    setTool("select");
    const result = dispatch(command);
    setMessage(result.ok ? done : result.message);
  };

  const isSymbol = (nodeId: string) => occurrenceById(doc, nodeId) !== undefined;
  const isValidConnection: IsValidConnection = (c) => isSymbol(c.source) && isSymbol(c.target);
  const onConnect: OnConnect = (c) => setAsking({ kind: "flow", source: c.source, target: c.target });

  const onPaneClick = (event: MouseEvent) => {
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    if (tool === "move") return moveTo(at);
    if (!isSymbolTool(tool)) return;
    setAsking({ kind: "symbol", tool, at });
  };

  const moveTo = (at: Point) => {
    const occurrence = moving === null ? undefined : occurrenceById(doc, moving.id);
    if (moving === null || occurrence === undefined) return setMessage("Click the symbol to move first.");
    setMoving(null);
    send(moveToCommand(occurrence, at), `Moved ${moving.label}.`);
  };

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    if (tool === "move") {
      if (node.type !== "symbol") return;
      const label = node.ariaLabel ?? "the symbol";
      setMoving({ id: node.id, label });
      setMessage(`Click where ${label} goes. Escape cancels.`);
      return;
    }
    if (tool !== "controlFlow") return;
    const occurrence = occurrenceById(doc, node.id);
    if (occurrence === undefined || doc.elements[occurrence.elementId]?.kind !== "process") {
      setMessage("A control flow starts a process. Click a process.");
      return;
    }
    setAsking({ kind: "control", target: node.id });
  };

  const tidy = async () => {
    setTidying(true);
    try {
      const view = buildDiagram(doc, diagramId, new Map());
      const moves = tidyMoves(view, await runLayout(layoutGraph(view)));
      let moved = 0;
      for (const move of moves) {
        const result = dispatch(move);
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        moved += 1;
      }
      setMessage(moved === 0 ? "The diagram is already tidy." : `Tidied the diagram: moved ${moved} symbol${moved === 1 ? "" : "s"}.`);
      if (moved > 0) void flow.fitView();
    } catch {
      setMessage("The diagram could not be tidied. Try again.");
    } finally {
      setTidying(false);
    }
  };

  const flowProps: CanvasFlowProps = {
    className: tool === "dataFlow" ? "is-connecting" : tool === "select" ? undefined : "is-placing",
    nodesDraggable: tool === "select",
    nodesConnectable: tool === "dataFlow",
    connectionMode: ConnectionMode.Loose,
    isValidConnection,
    onConnect,
    onPaneClick,
    onNodeClick,
  };

  return (
    <DiagramCanvas
      doc={doc}
      diagramId={diagramId}
      dispatch={dispatch}
      onOpenDiagram={onOpenDiagram}
      makeId={makeId}
      flowProps={flowProps}
      message={message}
      onMessage={setMessage}
    >
      <Panel position="top-left" className="tool-strip">
        <ToggleButtonGroup
          aria-label="Tools"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[tool]}
          onSelectionChange={(keys) => {
            const [next] = [...keys];
            if (next !== undefined) choose(next as Tool);
          }}
        >
          {TOOLS.map((t) => (
            <ToggleButton key={t.id} id={t.id}>
              {t.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Button className="tidy-button" isPending={tidying} onPress={() => void tidy()}>
          Tidy this diagram
        </Button>
      </Panel>
      {asking?.kind === "symbol" && (
        <ToolDialog
          title={`Add a ${kindWord(asking.tool)}`}
          submit={`Add ${kindWord(asking.tool)}`}
          onCancel={() => setAsking(null)}
          onConfirm={(name) =>
            send(
              addSymbolCommand(asking.tool, { id: makeId(), occurrenceId: makeId(), diagramId, name, at: asking.at }),
              `Added the ${kindWord(asking.tool)} ${name.trim() === "" ? "with no name" : name.trim()}.`,
            )
          }
          field={(text, setText) => <NameField label="Name" text={text} onChange={setText} />}
        />
      )}
      {asking?.kind === "flow" && (
        <ToolDialog
          title="Add a data flow"
          submit="Add flow"
          onCancel={() => setAsking(null)}
          onConfirm={(carries) => {
            if (carries.trim() === "") return setMessage("Say which data this flow carries.");
            send(
              addFlowCommand(doc, { diagramId, sourceOccurrenceId: asking.source, targetOccurrenceId: asking.target, carries }, makeId),
              `Added the flow ${carries.trim()}.`,
            );
          }}
          field={(text, setText) => <CarriesField choices={dataChoices(doc)} text={text} onChange={setText} />}
        />
      )}
      {asking?.kind === "control" && (
        <ToolDialog
          title="Add a control flow"
          submit="Add control flow"
          onCancel={() => setAsking(null)}
          onConfirm={(event) =>
            send(
              addControlFlowCommand(doc, { diagramId, targetOccurrenceId: asking.target, event }, makeId),
              `Added the control flow ${event.trim()}.`,
            )
          }
          field={(text, setText) => <NameField label="Starting event" hint="Such as: End of day" text={text} onChange={setText} />}
        />
      )}
    </DiagramCanvas>
  );
}
