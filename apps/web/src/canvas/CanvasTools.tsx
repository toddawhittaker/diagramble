// The canvas with its tool strip and the Tidy button (docs/SPEC.md section 4.1,
// docs/mockups/BRIEFS.md section 3). A symbol tool places a symbol where the canvas is
// clicked; Data flow connects two symbols by drag; Control flow starts a clicked process.
// Move moves a clicked symbol to the next point clicked, the single-pointer way to move one
// (WCAG 2.5.7). Each sends one command; a refusal is said in the canvas's status line, or
// on the dialog's field while a dialog is open. The outline is the keyboard path to the
// same edits. A menu on a symbol or on the empty canvas offers the same actions where the
// pointer or the focus is.
import {
  ConnectionMode, Panel, ReactFlowProvider, useReactFlow,
  type IsValidConnection, type OnConnect, type NodeMouseHandler,
} from "@xyflow/react";
import { apply, occurrenceById, type Command, type ProjectDocument, type SessionResult } from "@diagramble/model";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Button, Dialog, Heading, Modal, ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { newId } from "../store/ids.ts";
import { itemLabel, KIND_NAMES } from "../store/kinds.ts";
import { deleteProcess, deleteProcessQuestion, removeFromDiagram } from "../store/remove.ts";
import { useStatusMessage } from "../status/StatusLine.tsx";
import { buildDiagram } from "./diagram.ts";
import { CanvasMenu, type MenuEntry } from "./CanvasMenu.tsx";
import { DiagramCanvas, type CanvasFlowProps, type CanvasHandle, type MenuRequest } from "./DiagramCanvas.tsx";
import { LayoutUnavailable, runLayout } from "./elk.ts";
import type { Point } from "./geometry.ts";
import { layoutGraph, refusalOf, tidyMoves } from "./tidy.ts";
import { CarriesField, NameField, ToolDialog } from "./ToolDialog.tsx";
import { ToolIcon } from "./ToolIcons.tsx";
import {
  addControlFlowCommand, addFlowCommand, addSymbolCommand, dataChoices, isSymbolTool, moveToCommand, TOOLS,
  type Tool,
} from "./tools.ts";
import type { SymbolKind } from "../store/kinds.ts";
import "./tools.css";

type Props = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: (command: Command) => SessionResult;
  onOpenDiagram: (diagramId: string) => void;
  makeId?: () => string;
};

type Asking =
  | { kind: "symbol"; tool: SymbolKind; at: Point }
  | { kind: "flow"; source: string; target: string }
  | { kind: "control"; target: string }
  | { kind: "rename"; elementId: string; what: string }
  | { kind: "confirmDelete"; elementId: string; label: string; hasChild: boolean };

const ADDABLE: readonly SymbolKind[] = ["process", "dataStore", "externalEntity"];

const kindWord = (tool: SymbolKind) => KIND_NAMES[tool].toLowerCase();
/** "a process", "an external entity". */
const withArticle = (word: string) => `${/^[aeiou]/.test(word) ? "an" : "a"} ${word}`;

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
  const canvas = useRef<CanvasHandle>(null);
  const strip = useRef<HTMLDivElement>(null);
  // Where the focus goes next (WCAG 2.4.3): once the symbol dialog has closed, the new
  // symbol or the tool still chosen; once a menu has closed, where it opened, or the canvas
  // when that symbol has gone.
  const focusNext = useRef<{ node: string } | "tool" | MenuRequest | null>(null);
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  // Where the focus goes when a dialog a menu opened closes with nowhere else to go.
  const dialogFrom = useRef<MenuRequest | null>(null);
  // The newest document: the props, or what a command sent from here has just made,
  // before React has drawn it.
  const latest = useRef(doc);
  useLayoutEffect(() => {
    latest.current = doc;
  }, [doc]);
  const dispatchNoting = useCallback((command: Command) => {
    const result = dispatch(command);
    if (result.ok) latest.current = result.session.doc;
    return result;
  }, [dispatch]);

  useEffect(() => {
    const from = dialogFrom.current;
    if (asking === null && from !== null) {
      dialogFrom.current = null;
      focusNext.current ??= from;
    }
    const next = focusNext.current;
    if (next === null) return;
    const find = () => next === "tool" ? strip.current?.querySelector<HTMLElement>('[aria-checked="true"]')
      : "node" in next ? strip.current?.closest(".canvas")?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(next.node)}"]`)
      : next.returnTo.isConnected ? next.returnTo : next.canvas;
    // A dialog or a menu hands the focus back on the next frame, and React Flow may draw a
    // new symbol a frame or two later; this goes after both.
    let frames = 0;
    let frame = 0;
    const attempt = () => {
      const target = find();
      if (target) target.focus();
      if (target || (frames += 1) >= 10) focusNext.current = null;
      else frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  });

  /** Why the model refuses this kind of symbol on this diagram, whatever its name or place. */
  const symbolRefusal = (kind: SymbolKind): string | undefined => {
    const probe = addSymbolCommand(kind, { id: makeId(), occurrenceId: makeId(), diagramId, name: "", at: { x: 0, y: 0 } });
    const result = apply(doc, probe, "student");
    return !result.ok && result.code === "refused" ? result.message : undefined;
  };

  const choose = (next: Tool) => {
    const refusal = isSymbolTool(next) ? symbolRefusal(next) : undefined;
    if (refusal !== undefined) return setMessage(refusal);
    canvas.current?.dropLink();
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

  // Each tool makes one thing, then hands back to Select. A refusal leaves the dialog
  // open, to show on its field.
  const send = (command: Command, done: string): string | undefined => {
    const result = dispatchNoting(command);
    if (!result.ok) return result.message;
    setAsking(null);
    setTool("select");
    setMessage(done);
    return undefined;
  };

  const isSymbol = (nodeId: string) => occurrenceById(doc, nodeId) !== undefined;
  // A flow from a symbol to itself is never what a drag that wobbled back meant.
  const isValidConnection: IsValidConnection = (c) => c.source !== c.target && isSymbol(c.source) && isSymbol(c.target);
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
    setTool("select");
    const result = dispatchNoting(moveToCommand(occurrence, at));
    setMessage(result.ok ? `Moved ${moving.label}.` : result.message);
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

  // Tidy lays out the diagram as it is now, a keyboard move still waiting included, and
  // sends every move or none (SPEC.md 3.5): a change while the layout runs, or a move the
  // model would refuse, leaves the diagram as it was.
  const tidy = async () => {
    canvas.current?.settle();
    const start = latest.current;
    setTidying(true);
    try {
      const view = buildDiagram(start, diagramId, new Map());
      const moves = tidyMoves(view, await runLayout(layoutGraph(view)));
      if (latest.current !== start) return setMessage("The diagram changed; press Tidy again.");
      const refusal = refusalOf(start, moves);
      if (refusal !== undefined) return setMessage(`Tidy moved nothing: ${refusal}`);
      for (const move of moves) dispatchNoting(move);
      const moved = moves.length;
      setMessage(moved === 0 ? "The diagram is already tidy." : `Tidied the diagram: moved ${moved} symbol${moved === 1 ? "" : "s"}.`);
      if (moved > 0) void flow.fitView();
    } catch (error) {
      setMessage(
        error instanceof LayoutUnavailable
          ? "Tidy could not load its layout. Reload the page and try again."
          : "The diagram could not be tidied. Try again.",
      );
    } finally {
      setTidying(false);
    }
  };

  /** The symbol a menu is on, as the canvas draws it. */
  const symbolOn = (occurrenceId: string) =>
    buildDiagram(doc, diagramId, new Map()).symbols.find((symbol) => symbol.id === occurrenceId);

  const menuEntries = (request: MenuRequest): { label: string; entries: MenuEntry[] } => {
    if (request.occurrenceId === null) {
      return {
        label: "Canvas actions",
        entries: [
          ...ADDABLE.map((kind) => ({ id: `add:${kind}`, label: `Add ${kindWord(kind)} here`, refusal: symbolRefusal(kind) })),
          { id: "tidy", label: "Tidy this diagram" },
        ],
      };
    }
    const symbol = symbolOn(request.occurrenceId);
    if (symbol === undefined) return { label: "Symbol actions", entries: [] };
    const process = symbol.kind === "process";
    return {
      label: `Actions for ${symbol.label}`,
      entries: [
        { id: "draw", label: "Draw a data flow from here" },
        ...(process ? [{ id: "control", label: "Add control flow" }] : []),
        { id: "rename", label: "Rename" },
        ...(process ? [{ id: "expand", label: symbol.childDiagramId === null ? "Expand" : "Open diagram" }] : []),
        { id: "move", label: "Move" },
        { id: "remove", label: "Remove from this diagram" },
      ],
    };
  };

  const onMenuAction = (id: string) => {
    const request = menu;
    if (request === null) return;
    setMenu(null);
    const refocus = () => {
      focusNext.current = request;
    };
    const openDialog = (next: Asking) => {
      dialogFrom.current = request;
      setAsking(next);
    };
    const refusal = menuEntries(request).entries.find((entry) => entry.id === id)?.refusal;
    if (refusal !== undefined) {
      setMessage(refusal);
      return refocus();
    }
    if (id.startsWith("add:")) {
      return openDialog({ kind: "symbol", tool: id.slice(4) as SymbolKind, at: flow.screenToFlowPosition(request.at) });
    }
    if (id === "tidy") {
      refocus();
      return void tidy();
    }
    const symbol = request.occurrenceId === null ? undefined : symbolOn(request.occurrenceId);
    if (symbol === undefined) return;
    const label = itemLabel(doc, symbol.elementId);
    switch (id) {
      case "draw":
        if (tool === "move") {
          setTool("select");
          setMoving(null);
        }
        canvas.current?.pressDot(symbol.id);
        return refocus();
      case "control":
        return openDialog({ kind: "control", target: symbol.id });
      case "rename":
        return openDialog({ kind: "rename", elementId: symbol.elementId, what: `${kindWord(symbol.kind)} ${label}` });
      case "expand":
        if (symbol.childDiagramId !== null) return onOpenDiagram(symbol.childDiagramId);
        if (canvas.current?.expand(symbol.elementId) === false) refocus();
        return;
      case "move":
        setTool("move");
        setMoving({ id: symbol.id, label: symbol.label });
        setMessage(`Click where ${kindWord(symbol.kind)} ${label} goes. To move it from the keyboard instead, press Escape, then Enter and the arrow keys.`);
        return refocus();
      case "remove": {
        const step = removeFromDiagram(latest.current, diagramId, symbol.elementId, [symbol.id], dispatchNoting);
        if (step.type === "confirm") {
          return openDialog({ kind: "confirmDelete", elementId: symbol.elementId, label, hasChild: symbol.childDiagramId !== null });
        }
        setMessage(step.message);
        return refocus();
      }
    }
  };

  const flowProps: CanvasFlowProps = {
    className: tool === "dataFlow" ? "is-connecting" : tool === "select" ? undefined : "is-placing",
    // Selecting would say "Selected …" over the other tools' prompts.
    elementsSelectable: tool === "select",
    nodesDraggable: tool === "select",
    // Every tool but Move shows a symbol's connection dots; Data flow also makes the
    // whole symbol a place to start a line.
    nodesConnectable: tool !== "move",
    connectionMode: ConnectionMode.Loose,
    isValidConnection,
    onConnect,
    onPaneClick,
    onNodeClick,
  };

  const shownMenu = menu === null ? null : menuEntries(menu);

  return (
    <>
      <DiagramCanvas
        doc={doc}
        diagramId={diagramId}
        dispatch={dispatchNoting}
        onOpenDiagram={onOpenDiagram}
        makeId={makeId}
        flowProps={flowProps}
        message={message}
        onMessage={setMessage}
        onMenu={setMenu}
        ref={canvas}
      >
        <Panel position="top-left" className="tool-strip">
          <ToggleButtonGroup
            ref={strip}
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
                <ToolIcon name={t.id} />
                {t.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Button className="tidy-button" isPending={tidying} onPress={() => void tidy()}>
            <ToolIcon name="tidy" />
            Tidy this diagram
          </Button>
        </Panel>
        {asking?.kind === "symbol" && (
          <ToolDialog
            title={`Add ${withArticle(kindWord(asking.tool))}`}
            submit={`Add ${kindWord(asking.tool)}`}
            onCancel={() => {
              // From a menu, the focus goes back where the menu opened instead.
              if (dialogFrom.current === null) focusNext.current = "tool";
              setAsking(null);
            }}
            onConfirm={(name) => {
              const occurrenceId = makeId();
              const refusal = send(
                addSymbolCommand(asking.tool, { id: makeId(), occurrenceId, diagramId, name, at: asking.at }),
                `Added the ${kindWord(asking.tool)} ${name.trim() === "" ? "with no name" : name.trim()}.`,
              );
              if (refusal === undefined) focusNext.current = { node: occurrenceId };
              return refusal;
            }}
            field={(text, setText, error) => <NameField label="Name" text={text} onChange={setText} error={error} />}
          />
        )}
        {asking?.kind === "flow" && (
          <ToolDialog
            title="Add a data flow"
            submit="Add flow"
            onCancel={() => setAsking(null)}
            onConfirm={(carries) => {
              if (carries.trim() === "") return "Say which data this flow carries.";
              return send(
                addFlowCommand(doc, { diagramId, sourceOccurrenceId: asking.source, targetOccurrenceId: asking.target, carries }, makeId),
                `Added the flow ${carries.trim()}.`,
              );
            }}
            field={(text, setText, error) => <CarriesField choices={dataChoices(doc)} text={text} onChange={setText} error={error} />}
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
            field={(text, setText, error) => (
              <NameField label="Starting event" hint="Such as: End of day" text={text} onChange={setText} error={error} />
            )}
          />
        )}
        {asking?.kind === "rename" && (
          <ToolDialog
            title={`Rename ${asking.what}`}
            submit="Rename"
            initial={doc.elements[asking.elementId]?.name ?? ""}
            onCancel={() => setAsking(null)}
            onConfirm={(name) => {
              const trimmed = name.trim();
              if (trimmed === doc.elements[asking.elementId]?.name) return void setAsking(null);
              return send(
                { type: "rename", args: { elementId: asking.elementId, name: trimmed } },
                `Renamed to ${trimmed === "" ? "no name" : trimmed}.`,
              );
            }}
            field={(text, setText, error) => <NameField label="Name" text={text} onChange={setText} error={error} />}
          />
        )}
        {asking?.kind === "confirmDelete" && (
          <ConfirmDelete
            label={asking.label}
            hasChild={asking.hasChild}
            onCancel={() => setAsking(null)}
            onConfirm={() => {
              const result = deleteProcess(asking.elementId, asking.label, asking.hasChild, dispatchNoting);
              setAsking(null);
              setMessage(result.message);
            }}
          />
        )}
      </DiagramCanvas>
      {menu !== null && shownMenu !== null && (
        <CanvasMenu
          label={shownMenu.label}
          at={menu.at}
          entries={shownMenu.entries}
          onAction={onMenuAction}
          onDismiss={() => {
            focusNext.current = menu;
            setMenu(null);
          }}
        />
      )}
    </>
  );
}

/** The question before a process is deleted from the project, as the outline asks it. */
function ConfirmDelete({ label, hasChild, onConfirm, onCancel }: {
  label: string; hasChild: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const question = deleteProcessQuestion(label, hasChild);
  return (
    <Modal className="tool-dialog-overlay" isOpen isDismissable onOpenChange={(open) => !open && onCancel()}>
      <Dialog role="alertdialog" className="tool-dialog">
        <Heading slot="title">{question.heading}</Heading>
        <p>{question.body}</p>
        <div className="tool-dialog-buttons">
          <Button onPress={onConfirm}>{question.confirm}</Button>
          <Button autoFocus onPress={onCancel}>Cancel</Button>
        </div>
      </Dialog>
    </Modal>
  );
}
