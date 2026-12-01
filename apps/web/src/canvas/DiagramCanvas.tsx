// One diagram on a React Flow canvas (docs/SPEC.md sections 3.5 and 4.1). It draws what
// buildDiagram says and changes the model only through commands: a drag sends one
// moveOccurrence when it ends, and keyboard moves send one when the keys have been quiet
// or the symbol loses focus, so each move is one undo step. A symbol's connection dots
// hand a new data flow's two ends to the tools' onConnect, by drag or by two clicks. A
// right-click, a long press or the menu keys ask the tools for a menu on a symbol or on the
// empty canvas.
import {
  MarkerType, ReactFlow,
  type NodeMouseHandler, type OnNodeDrag, type OnNodesChange, type ReactFlowProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { occurrenceById, type Command, type ProjectDocument, type SessionResult } from "@diagramble/model";
import {
  useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState,
  type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type Ref,
} from "react";
import { expandCommand } from "../store/expand.ts";
import { newId } from "../store/ids.ts";
import { StatusLine, useStatusMessage, type StatusMessage } from "../status/StatusLine.tsx";
import { LINK_CANCELLED, pressDot } from "./connect.ts";
import { buildDiagram } from "./diagram.ts";
import { edgeTypes, type FlowEdge } from "./FlowEdge.tsx";
import type { Point } from "./geometry.ts";
import { CanvasActionsContext, nodeTypes, type CanvasActions, type EndNode, type SymbolNode } from "./nodes.tsx";
import { createSettler } from "./settle.ts";
import { ZoomControl } from "./ZoomControl.tsx";
import "./canvas.css";

/** What the tool strip changes on React Flow: how clicks and drags on the canvas behave. */
export type CanvasFlowProps = Pick<
  ReactFlowProps<SymbolNode | EndNode, FlowEdge>,
  | "className" | "elementsSelectable" | "nodesDraggable" | "nodesConnectable" | "connectionMode" | "isValidConnection"
  | "onConnect" | "onPaneClick" | "onNodeClick"
>;

/** What the tools can ask of the canvas itself. */
export type CanvasHandle = {
  /** Commits a keyboard move still waiting for the keys to be quiet. */
  settle: () => void;
  /** Starts a data flow from this symbol, as a press on one of its dots does. */
  pressDot: (occurrenceId: string) => void;
  /** Drops a data flow waiting for its second symbol, as choosing another tool does. */
  dropLink: () => void;
  /**
   * Expands a process into a child diagram and opens it, as its Expand button does; false
   * when the model refuses, and the status line says why.
   */
  expand: (processId: string) => boolean;
};

/** Where a menu was asked for: on a symbol, or on the empty canvas when occurrenceId is null. */
export type MenuRequest = {
  occurrenceId: string | null;
  /** The point on screen the menu opens at. */
  at: Point;
  /** Where the focus goes back to when the menu closes (WCAG 2.4.3). */
  returnTo: HTMLElement;
  /** The canvas itself, for the focus when returnTo has gone. */
  canvas: HTMLElement;
};

/** How long a touch is held before it opens a menu, and how far it may drift meanwhile. */
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10;
// The click a browser sends after a long press is lifted comes this soon, or not at all.
const CLICK_AFTER_LIFT_MS = 250;

type Props = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: (command: Command) => SessionResult;
  onOpenDiagram: (diagramId: string) => void;
  makeId?: () => string;
  /**
   * Tools drawn over the canvas, before the diagram in the page and so in the Tab order.
   * Their hooks need a ReactFlowProvider around the canvas.
   */
  children?: ReactNode;
  flowProps?: CanvasFlowProps;
  /** The status line's sentence, when the tools share it; otherwise the canvas keeps its own. */
  message?: StatusMessage;
  onMessage?: (message: string) => void;
  /** Asks for a menu; without it the browser's own menu is left alone. */
  onMenu?: (request: MenuRequest) => void;
  ref?: Ref<CanvasHandle>;
};

const SYMBOL_KEYS =
  "Press Enter or Space to select it, then use the arrow keys to move it. Hold Shift to move it further. Escape lets go of it.";

// React Flow reads the keyboardDisabled description while the keyboard is on and the
// default one while it is off, so both carry ours; its own speaks of a Delete that is off here.
const ARIA_LABELS = {
  "node.a11yDescription.default": SYMBOL_KEYS,
  "node.a11yDescription.keyboardDisabled": SYMBOL_KEYS,
  "edge.a11yDescription.default": "A flow line. Change its data and its ends in the outline.",
  "node.a11yDescription.ariaLiveMessage": ({ direction }: { direction: string }) => `Moved ${direction}.`,
};

/**
 * React Flow lets go of a selected symbol on Escape and blurs it too, which drops the focus
 * to the page's start; the focus goes straight back to the symbol (WCAG 2.4.3).
 */
function keepFocusOnEscape(event: KeyboardEvent) {
  const target = event.target;
  if (event.key !== "Escape" || !(target instanceof HTMLElement) || !target.classList.contains("react-flow__node")) return;
  const refocus = () => queueMicrotask(() => target.focus());
  target.addEventListener("blur", refocus, { once: true });
  // React Flow blurs on the next frame; a later blur is the student's own, and stands.
  requestAnimationFrame(() => requestAnimationFrame(() => target.removeEventListener("blur", refocus)));
}

export function DiagramCanvas({
  doc, diagramId, dispatch, onOpenDiagram, makeId = newId, children, flowProps, onMenu, ref, ...status
}: Props) {
  const section = useRef<HTMLElement>(null);
  // Where each symbol being moved is drawn until its move is committed, by occurrence id.
  const moved = useRef(new Map<string, Point>());
  const dragging = useRef(new Set<string>());
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [ownMessage, setOwnMessage] = useStatusMessage();
  const message = status.message ?? ownMessage;
  const setMessage = status.onMessage ?? setOwnMessage;
  // The accessible name of each symbol on show, to say which one was selected.
  const labels = useRef(new Map<string, string>());
  // The symbol a data flow waits to go from, after a press on one of its dots.
  const [linkingFrom, setLinkingFrom] = useState<string | null>(null);
  // While a line is dragged from a dot, every symbol takes the drop.
  const [drawingLine, setDrawingLine] = useState(false);
  const connect = flowProps?.onConnect;
  const latest = useRef({ doc, dispatch, onOpenDiagram, makeId, setMessage, connect });
  useLayoutEffect(() => {
    latest.current = { doc, dispatch, onOpenDiagram, makeId, setMessage, connect };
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
      const picked = selections.find((change) => change.selected)?.id;
      const label = picked === undefined ? undefined : labels.current.get(picked);
      if (label !== undefined) latest.current.setMessage(`Selected ${label}.`);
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
    // A keyboard move still waiting is its own undo step, not part of the drag.
    settler.flush();
    for (const node of nodes) dragging.current.add(node.id);
  }, [settler]);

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

  const linkTo = (target: string) => {
    if (linkingFrom === null) return;
    setLinkingFrom(null);
    connect?.({ source: linkingFrom, target, sourceHandle: null, targetHandle: null });
  };
  const cancelLink = useCallback(() => {
    setLinkingFrom(null);
    latest.current.setMessage(LINK_CANCELLED);
  }, []);

  useEffect(() => {
    if (linkingFrom === null) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") cancelLink();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [linkingFrom, cancelLink]);

  // While a flow waits, a click on a symbol ends it there and does nothing else, and a
  // click on the empty canvas cancels it.
  const onNodeClick: NodeMouseHandler<SymbolNode | EndNode> = (event, node) => {
    if (linkingFrom === null) return flowProps?.onNodeClick?.(event, node);
    if (node.type === "symbol") linkTo(node.id);
  };
  const onPaneClick = (event: MouseEvent) => {
    if (linkingFrom === null) return flowProps?.onPaneClick?.(event);
    cancelLink();
  };
  // Enter on a focused symbol ends a waiting flow there, so a keyboard user who pressed a
  // dot can finish too.
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target;
    // The menu keys: the Menu key, or Shift+F10, on a focused symbol or the focused canvas.
    if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      if (openWithoutPointer(target, null)) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (linkingFrom === null || event.key !== "Enter" || !(target instanceof HTMLElement)) return;
    const id = target.classList.contains("react-flow__node-symbol") ? target.dataset.id : undefined;
    if (id === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    linkTo(id);
  };

  const expand = useCallback((processId: string): boolean => {
    const { doc, dispatch, onOpenDiagram, makeId, setMessage } = latest.current;
    const command = expandCommand(doc, processId, makeId);
    const result = dispatch(command);
    if (result.ok) onOpenDiagram(command.args.diagramId);
    else setMessage(result.message);
    return result.ok;
  }, []);

  const actions = useMemo<CanvasActions>(
    () => ({
      openDiagram: (id) => latest.current.onOpenDiagram(id),
      expand,
      pressDot(occurrenceId) {
        const step = pressDot(linkingFrom, occurrenceId);
        setLinkingFrom(step.from);
        if (step.message !== undefined) latest.current.setMessage(step.message);
        if (step.connect !== undefined) latest.current.connect?.({ ...step.connect, sourceHandle: null, targetHandle: null });
      },
      linkingFrom,
    }),
    [linkingFrom, expand],
  );

  useImperativeHandle(ref, () => ({
    settle: settler.flush,
    pressDot: actions.pressDot,
    dropLink: () => setLinkingFrom(null),
    expand,
  }), [settler, actions, expand]);

  // A menu opened by a key or a long press may be followed by the browser's own contextmenu
  // event, which is the same request: the next one is swallowed, unless a press comes first.
  // A key press stops it too, so a later Menu key press elsewhere still gets the browser's
  // menu; the contextmenu that goes with the opening key comes before any later key press.
  const stopSwallowing = useRef<(() => void) | null>(null);
  const swallowNextContextMenu = () => {
    stopSwallowing.current?.();
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      stop();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!event.repeat) stop();
    };
    const stop = () => {
      document.removeEventListener("contextmenu", swallow, true);
      document.removeEventListener("pointerdown", stop, true);
      document.removeEventListener("keydown", onKey, true);
      stopSwallowing.current = null;
    };
    document.addEventListener("contextmenu", swallow, true);
    document.addEventListener("pointerdown", stop, true);
    document.addEventListener("keydown", onKey, true);
    stopSwallowing.current = stop;
  };
  useEffect(() => () => stopSwallowing.current?.(), []);

  // Only what is drawn in the canvas opens its menus: the dialogs it opens sit elsewhere in
  // the page, though their events reach it through React.
  const inCanvas = (target: EventTarget): target is Element =>
    target instanceof Element && section.current?.contains(target) === true;

  // Opening a menu drops a waiting data flow, or the next click on a symbol would end it.
  const openMenu = (target: EventTarget, at: Point | null): boolean => {
    const canvas = section.current;
    if (onMenu === undefined || canvas === null || !inCanvas(target)) return false;
    const symbol = target.closest<HTMLElement>(".react-flow__node-symbol");
    let request: MenuRequest;
    if (symbol !== null && symbol.dataset.id !== undefined) {
      const box = symbol.getBoundingClientRect();
      request = { occurrenceId: symbol.dataset.id, at: at ?? { x: box.left + 8, y: box.bottom }, returnTo: symbol, canvas };
    } else if (at !== null ? target.closest(".react-flow__panel") === null : target === canvas) {
      const box = canvas.getBoundingClientRect();
      request = { occurrenceId: null, at: at ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, returnTo: canvas, canvas };
    } else {
      return false;
    }
    if (linkingFrom !== null) cancelLink();
    onMenu(request);
    return true;
  };
  const openWithoutPointer = (target: EventTarget, at: Point | null): boolean => {
    const opened = openMenu(target, at);
    if (opened) swallowNextContextMenu();
    return opened;
  };

  const onContextMenu = (event: MouseEvent) => {
    if (onMenu === undefined) return;
    // A browser that opens its own menu on a long press says so before the press's timer.
    const held = press.current !== null;
    endPress();
    if (openMenu(event.target, { x: event.clientX, y: event.clientY })) {
      event.preventDefault();
      if (held) swallowNextClick();
    }
  };

  // A touch held still opens the menu where it is; the click that follows it does nothing.
  const press = useRef<{ start: Point; timer: number; target: EventTarget } | null>(null);
  const swallowClick = useRef(false);
  const endPress = () => {
    if (press.current !== null) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => endPress, []);
  // The finger may lift over the menu rather than the canvas, so the lift is heard on the
  // page; soon after it, nothing is swallowed, so no later click from the keyboard is lost.
  const stopWaitingForLift = useRef<(() => void) | null>(null);
  const swallowNextClick = () => {
    stopWaitingForLift.current?.();
    swallowClick.current = true;
    const stop = () => {
      document.removeEventListener("pointerup", lifted, true);
      document.removeEventListener("pointercancel", lifted, true);
      stopWaitingForLift.current = null;
    };
    const lifted = () => {
      stop();
      window.setTimeout(() => {
        swallowClick.current = false;
      }, CLICK_AFTER_LIFT_MS);
    };
    document.addEventListener("pointerup", lifted, true);
    document.addEventListener("pointercancel", lifted, true);
    stopWaitingForLift.current = stop;
  };
  useEffect(() => () => stopWaitingForLift.current?.(), []);
  const onPointerDown = (event: PointerEvent) => {
    if (!inCanvas(event.target)) return;
    endPress();
    swallowClick.current = false;
    if (event.pointerType !== "touch" || onMenu === undefined) return;
    const start = { x: event.clientX, y: event.clientY };
    const target = event.target;
    const timer = window.setTimeout(() => {
      press.current = null;
      if (openWithoutPointer(target, start)) swallowNextClick();
    }, LONG_PRESS_MS);
    press.current = { start, timer, target };
  };
  const onPointerMove = (event: PointerEvent) => {
    const held = press.current;
    if (held !== null && Math.hypot(event.clientX - held.start.x, event.clientY - held.start.y) > LONG_PRESS_SLOP) endPress();
  };
  const onClickCapture = (event: MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.stopPropagation();
    event.preventDefault();
  };

  const view = buildDiagram(doc, diagramId, moved.current);
  labels.current = new Map(view.symbols.map((symbol) => [symbol.id, symbol.label]));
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
      <section
        ref={section}
        className="canvas"
        aria-label="Diagram canvas"
        // With a menu, the canvas itself takes the focus, so the menu keys can open its menu.
        tabIndex={onMenu === undefined ? undefined : 0}
        aria-keyshortcuts={onMenu === undefined ? undefined : "Shift+F10"}
        onBlur={() => settler.flush()}
        onKeyDownCapture={keepFocusOnEscape}
        onKeyDown={onKeyDown}
        onContextMenu={onContextMenu}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPress}
        onPointerCancel={endPress}
        onClickCapture={onClickCapture}
      >
        {children}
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
          className={[flowProps?.className, drawingLine ? "is-connecting" : undefined].filter(Boolean).join(" ")}
          connectOnClick={false}
          onConnectStart={() => {
            // A line dragged from a dot replaces a flow waiting after a press on one.
            setLinkingFrom(null);
            setDrawingLine(true);
          }}
          onConnectEnd={() => setDrawingLine(false)}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
        >
          <ZoomControl />
        </ReactFlow>
        <StatusLine className="canvas-status" message={message} />
      </section>
    </CanvasActionsContext>
  );
}
