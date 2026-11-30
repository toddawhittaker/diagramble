// The outline view (docs/SPEC.md section 2 item 5; docs/mockups/BRIEFS.md section 4): the
// same diagram as the canvas, as lists a student can edit with the keyboard alone, the
// non-drag alternative of WCAG 2.5.7 (VISION.md section 5, "Accessibility and keyboard
// modeling").
import { apply, type ProjectDocument } from "@diagramble/model";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Button, Dialog, GridList, GridListItem, Heading, Modal, ModalOverlay,
} from "react-aria-components";
import { expandCommand } from "../store/expand.ts";
import { KIND_NAMES } from "../store/kinds.ts";
import { StatusLine, useStatusMessage } from "../status/StatusLine.tsx";
import {
  AddItemForm, ControlFlowForm, FlowForm, RenameForm, type Dispatch,
} from "./forms.tsx";
import {
  buildOutline, controlSentence, flowSentence, itemSentence,
  type ControlRow, type FlowRow, type ItemRow,
} from "./rows.ts";

type Mode =
  | null
  | { type: "addItem" }
  | { type: "addFlow" }
  | { type: "addControl" }
  | { type: "rename"; id: string; what: string }
  | { type: "editFlow"; row: FlowRow }
  | { type: "confirmDelete"; row: ItemRow };

type Props = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: Dispatch;
  makeId: () => string;
  /** Opens another diagram's outline, after Expand or Open diagram. */
  onOpenDiagram: (diagramId: string) => void;
};

/** The keys, for the key bar and the full list (WCAG 2.1.4: single keys work only in a list). */
const KEY_BAR: [string, string][] = [
  ["↑ ↓", "Move"],
  ["Enter", "Edit"],
  ["N", "Add item"],
  ["F", "Add flow"],
  ["Delete", "Remove"],
];
const ALL_KEYS: [string, string][] = [
  ["↑ ↓", "Move between the rows of a list"],
  ["Tab", "Move to the next list or button"],
  ["→", "Move to a row's buttons, such as Expand"],
  ["Enter", "Rename the item, or edit the flow"],
  ["N", "Add an item"],
  ["F", "Add a data flow"],
  ["C", "Add a control flow"],
  ["Delete", "Remove the row"],
  ["Escape", "Close a form without saving"],
  ["?", "Show or hide this list"],
];

/** Whether the key event came from a place a student types, where no single key is a shortcut. */
function fromTextField(target: EventTarget): boolean {
  return target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]") !== null;
}

export function Outline({ doc, diagramId, dispatch, makeId, onOpenDiagram }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [status, say] = useStatusMessage();
  const [showKeys, setShowKeys] = useState(false);
  // The row (or list) to focus once the next render has put it on the page.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const outline = buildOutline(doc, diagramId);

  useEffect(() => {
    if (focusTarget === null) return;
    // The list builds its rows a frame after the document changes, so a new row may not be
    // on the page yet; look again on the next few frames before giving up.
    let frame = 0;
    let tries = 0;
    const attempt = () => {
      const root = rootRef.current;
      const target = root?.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusTarget)}"]`) ??
        root?.querySelector<HTMLElement>(`[data-list="${CSS.escape(focusTarget)}"] [role="grid"]`);
      if (target !== null && target !== undefined) {
        target.focus();
        setFocusTarget(null);
      } else if ((tries += 1) < 10) {
        frame = requestAnimationFrame(attempt);
      } else {
        setFocusTarget(null);
      }
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [focusTarget]);

  const close = (rowId: string, message: string) => {
    setMode(null);
    if (message !== "") say(message);
    setFocusTarget(rowId);
  };
  // Cancel goes back where the student was: the row being edited, or the list.
  const cancelTo = (rowId: string) => () => close(rowId, "");

  const removeItem = (row: ItemRow) => {
    if (row.kind === "process") {
      const command = { type: "deleteElement", args: { elementId: row.id } };
      const trial = apply(doc, command, "student");
      if (!trial.ok) return say(trial.message);
      return setMode({ type: "confirmDelete", row });
    }
    let after = doc;
    for (const occurrenceId of row.occurrenceIds) {
      const result = dispatch({ type: "removeOccurrence", args: { occurrenceId } });
      if (!result.ok) return say(result.message);
      after = result.session.doc;
    }
    // SPEC.md 4.1: removeOccurrence takes the flows attached to it on this diagram too.
    const flowsGone = outline.flows.length - buildOutline(after, diagramId).flows.length;
    const withFlows = flowsGone === 0 ? "" : ` and its ${flowsGone === 1 ? "one flow" : `${flowsGone} flows`}`;
    say(`Removed ${row.label}${withFlows} from this diagram; ${row.label} is still in the project.`);
    setFocusTarget(nextRow(outline.items, row.id) ?? "items");
  };

  const deleteProcess = (row: ItemRow) => {
    const result = dispatch({ type: "deleteElement", args: { elementId: row.id } });
    setMode(null);
    if (!result.ok) return say(result.message);
    say(`Deleted the process ${row.label}${row.childDiagramId === null ? "" : " and its child diagram"}.`);
    setFocusTarget(nextRow(outline.items, row.id) ?? "items");
  };

  const deleteFlow = (id: string, words: string, rows: { id: string }[], list: string) => {
    const result = dispatch({ type: "deleteElement", args: { elementId: id } });
    if (!result.ok) return say(result.message);
    say(`Deleted the ${words}.`);
    setFocusTarget(nextRow(rows, id) ?? list);
  };

  const expand = (row: ItemRow) => {
    if (row.childDiagramId !== null) return onOpenDiagram(row.childDiagramId);
    const command = expandCommand(doc, row.id, makeId);
    const result = dispatch(command);
    if (!result.ok) return say(result.message);
    onOpenDiagram(command.args.diagramId);
  };

  const openForm = (next: Mode) => {
    if (next?.type === "addControl" && !outline.items.some((i) => i.kind === "process")) {
      return say("A control flow starts a process, and this diagram shows none yet.");
    }
    setMode(next);
  };

  /** The single-key shortcuts, only while a list has focus and never in a text field. */
  const onListKey = (e: KeyboardEvent, remove: (rowId: string) => void) => {
    if (e.ctrlKey || e.metaKey || e.altKey || fromTextField(e.target)) return;
    const rowId = (e.target as HTMLElement).closest("[data-key]")?.getAttribute("data-key") ?? null;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const actions: Record<string, () => void> = {
      n: () => openForm({ type: "addItem" }),
      f: () => openForm({ type: "addFlow" }),
      c: () => openForm({ type: "addControl" }),
      "?": () => setShowKeys((shown) => !shown),
      Delete: () => {
        if (rowId !== null) remove(rowId);
      },
    };
    // A Mac keyboard's Delete key sends Backspace.
    actions["Backspace"] = actions["Delete"] as () => void;
    const action = actions[key];
    if (action === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  };

  const formProps = { doc, diagramId, dispatch, makeId, onMessage: say };
  const itemById = (id: string) => outline.items.find((i) => i.id === id);
  const editing = mode !== null && "id" in mode ? mode.id : mode?.type === "editFlow" ? mode.row.id : null;

  return (
    <div className="outline" ref={rootRef}>
      <StatusLine className="outline-status" message={status} />

      <OutlineList
        name="items"
        title="Items"
        count={outline.items.length}
        add={<button type="button" aria-keyshortcuts="N" onClick={() => openForm({ type: "addItem" })}>Add item</button>}
        columns={["Kind", "Name", "Flows"]}
        empty="No items yet. Press N to add one."
        onKeyDown={(e) => onListKey(e, (id) => {
          const row = itemById(id);
          if (row !== undefined) removeItem(row);
        })}
        items={outline.items}
        textValue={itemSentence}
        editing={editing}
        onAction={(row) => setMode({ type: "rename", id: row.id, what: `${KIND_NAMES[row.kind].toLowerCase()} ${row.label}` })}
        cells={(row) => (
          <>
            <span className="outline-muted">{KIND_NAMES[row.kind]}</span>
            <span>{row.label}</span>
            <span className="outline-muted">{row.flowsIn} in · {row.flowsOut} out</span>
            {row.kind === "process" && (
              <Button onPress={() => expand(row)}>{row.childDiagramId === null ? "Expand" : "Open diagram"}</Button>
            )}
          </>
        )}
      />
      {mode?.type === "addItem" && <AddItemForm {...formProps} onDone={close} onCancel={cancelTo("items")} />}
      {mode?.type === "rename" && itemById(mode.id) !== undefined && (
        <RenameForm {...formProps} elementId={mode.id} what={mode.what} onDone={close} onCancel={cancelTo(mode.id)} />
      )}

      <OutlineList
        name="flows"
        title="Flows"
        count={outline.flows.length}
        add={<button type="button" aria-keyshortcuts="F" onClick={() => openForm({ type: "addFlow" })}>Add flow</button>}
        columns={["Data", "From", "To"]}
        empty="No flows yet. Press F to add one."
        onKeyDown={(e) => onListKey(e, (id) => {
          const row = outline.flows.find((f) => f.id === id);
          if (row !== undefined) deleteFlow(id, `flow ${row.dataName}`, outline.flows, "flows");
        })}
        items={outline.flows}
        textValue={flowSentence}
        editing={editing}
        onAction={(row) => setMode({ type: "editFlow", row })}
        cells={(row) => (
          <>
            <span>{row.dataName}</span>
            <span>{row.fromLabel}</span>
            <span>{row.toLabel}</span>
          </>
        )}
      />
      {mode?.type === "addFlow" && <FlowForm {...formProps} onDone={close} onCancel={cancelTo("flows")} />}
      {mode?.type === "editFlow" && (
        <FlowForm {...formProps} key={mode.row.id} editing={mode.row} onDone={close} onCancel={cancelTo(mode.row.id)} />
      )}

      <OutlineList
        name="controls"
        title="Control flows"
        count={outline.controlFlows.length}
        add={<button type="button" aria-keyshortcuts="C" onClick={() => openForm({ type: "addControl" })}>Add control flow</button>}
        columns={["Starting event", "To"]}
        empty="No control flows. Press C to add one."
        onKeyDown={(e) => onListKey(e, (id) => {
          const row = outline.controlFlows.find((f) => f.id === id);
          if (row !== undefined) deleteFlow(id, `control flow ${row.name}`, outline.controlFlows, "controls");
        })}
        items={outline.controlFlows}
        textValue={controlSentence}
        editing={editing}
        onAction={(row: ControlRow) => setMode({ type: "rename", id: row.id, what: `the control flow ${row.name}` })}
        cells={(row) => (
          <>
            <span>{row.name}</span>
            <span>{row.toLabel}</span>
          </>
        )}
      />
      {mode?.type === "addControl" && <ControlFlowForm {...formProps} onDone={close} onCancel={cancelTo("controls")} />}
      {mode?.type === "rename" && outline.controlFlows.some((c) => c.id === mode.id) && (
        <RenameForm {...formProps} elementId={mode.id} what={mode.what} onDone={close} onCancel={cancelTo(mode.id)} />
      )}

      <footer className="outline-keys">
        <ul aria-label="Keys in a list">
          {KEY_BAR.map(([key, does]) => (
            <li key={key}><kbd>{key}</kbd> {does}</li>
          ))}
        </ul>
        <button type="button" aria-expanded={showKeys} aria-keyshortcuts="?" onClick={() => setShowKeys((s) => !s)}>
          <kbd aria-hidden="true">?</kbd> <span>All keys</span>
        </button>
        {showKeys && (
          <dl className="outline-all-keys" aria-label="All keys">
            {ALL_KEYS.map(([key, does]) => (
              <div key={key}><dt><kbd>{key}</kbd></dt><dd>{does}</dd></div>
            ))}
          </dl>
        )}
      </footer>

      <ModalOverlay
        className="outline-confirm-overlay"
        isDismissable
        isOpen={mode?.type === "confirmDelete"}
        onOpenChange={(open) => {
          if (!open && mode?.type === "confirmDelete") close(mode.row.id, "");
        }}
      >
        <Modal className="outline-confirm-modal">
          <Dialog role="alertdialog" className="outline-confirm">
            {mode?.type === "confirmDelete" && (
              <>
                <Heading slot="title">Delete the process {mode.row.label}?</Heading>
                <p>
                  {mode.row.childDiagramId === null
                    ? "The process is deleted from the project, with the flows that touch it."
                    : "The process is deleted from the project with its child diagram and everything below it. Items shown only there stay in the project, unplaced."}
                </p>
                <Button onPress={() => deleteProcess(mode.row)}>Delete the process</Button>
                <Button autoFocus onPress={() => close(mode.row.id, "")}>Cancel</Button>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </div>
  );
}

/** The row after this one, or else the one before; null when the list empties. */
function nextRow(rows: { id: string }[], id: string): string | null {
  const at = rows.findIndex((r) => r.id === id);
  return rows[at + 1]?.id ?? rows[at - 1]?.id ?? null;
}

type ListProps<Row extends { id: string }> = {
  name: string;
  title: string;
  count: number;
  add: ReactNode;
  columns: string[];
  empty: string;
  items: Row[];
  textValue: (row: Row) => string;
  editing: string | null;
  onAction: (row: Row) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  cells: (row: Row) => ReactNode;
};

function OutlineList<Row extends { id: string }>(props: ListProps<Row>) {
  const headingId = `outline-${props.name}`;
  return (
    <section className="outline-section" data-list={props.name} aria-labelledby={headingId}>
      <div className="outline-head">
        <h2 id={headingId}>
          {props.title} <span className="outline-count">{props.count}</span>
        </h2>
        {props.add}
      </div>
      <div className="outline-columns" aria-hidden="true">
        {props.columns.map((c) => <span key={c}>{c}</span>)}
      </div>
      {/* The keys are caught around the list, so they work on a row and on a row's buttons. */}
      <div onKeyDown={props.onKeyDown}>
        <GridList
          aria-labelledby={headingId}
          items={props.items}
          disallowTypeAhead
          onAction={(key) => {
            const row = props.items.find((r) => r.id === key);
            if (row !== undefined) props.onAction(row);
          }}
          renderEmptyState={() => <span className="outline-muted">{props.empty}</span>}
        >
          {(row) => (
            <GridListItem
              id={row.id}
              textValue={props.textValue(row)}
              aria-label={props.textValue(row)}
              className="outline-row"
              data-editing={props.editing === row.id || undefined}
            >
              {props.cells(row)}
            </GridListItem>
          )}
        </GridList>
      </div>
    </section>
  );
}
