// The outline's small forms (docs/mockups/BRIEFS.md section 4): add or rename an item, add
// or edit a data flow, add or rename a control flow. Each sends its commands through the
// dispatch it is given and reports the sentence to say, or the refusal, to the screen.
import {
  occurrencesOn, type Command, type ProjectDocument, type SessionResult,
} from "@diagramble/model";
import { createContext, useContext, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import {
  Button, ComboBox, FieldError, Input, Label, ListBox, ListBoxItem, Popover, Text,
} from "react-aria-components";
import { KIND_NAMES, type SymbolKind } from "../store/kinds.ts";
import { placeNew } from "./place.ts";
import {
  buildOutline, dataOptions, endOptions, itemLabel, NOT_ATTACHED, type FlowRow,
} from "./rows.ts";

export type Dispatch = (command: Command) => SessionResult;

type FormProps = {
  doc: ProjectDocument;
  diagramId: string;
  dispatch: Dispatch;
  makeId: () => string;
  /** The form's work is done: the row to focus, and the sentence for the live region. */
  onDone: (rowId: string, message: string) => void;
  onCancel: () => void;
  /** A sentence for the live region when the form cannot go on, such as a refusal. */
  onMessage: (message: string) => void;
};

const ADD_COMMAND: Record<SymbolKind, string> = {
  externalEntity: "addExternalEntity",
  process: "addProcess",
  dataStore: "addDataStore",
};

/** The kinds that can be added to a diagram: the context diagram shows only process 0. */
function addableKinds(doc: ProjectDocument, diagramId: string): SymbolKind[] {
  const diagram = doc.elements[diagramId];
  const context = diagram?.kind === "diagram" && diagram.diagramKind === "context";
  return context ? ["externalEntity", "dataStore"] : ["process", "externalEntity", "dataStore"];
}

/** The form's refusal sentence and its id while it shows one, so each field can point to it. */
const Refusal = createContext<{ id: string; text: string } | undefined>(undefined);

/** The ids that describe a field: its hint and the form's refusal, if either is showing. */
function describedBy(...ids: (string | undefined)[]): string | undefined {
  const shown = ids.filter((id) => id !== undefined);
  return shown.length === 0 ? undefined : shown.join(" ");
}

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId();
  const hintId = useId();
  const refusal = useContext(Refusal);
  return (
    <div className="outline-field">
      <label htmlFor={id}>{label}</label>
      {children(id, describedBy(hint === undefined ? undefined : hintId, refusal?.id))}
      {hint !== undefined && <span id={hintId} className="outline-hint">{hint}</span>}
    </div>
  );
}

/** A form's refusal: said in the live region and shown in the form, tied to its fields. */
function useRefusal(onMessage: (message: string) => void): [string, (message: string) => void] {
  const [refusal, setRefusal] = useState("");
  return [refusal, (message) => {
    setRefusal(message);
    onMessage(message);
  }];
}

function OutlineForm(props: {
  label: string; submit: string; refusal: string; onSubmit: () => void; onCancel: () => void; children: ReactNode;
}) {
  const refusalId = useId();
  const shown = props.refusal === "" ? undefined : refusalId;
  return (
    <form
      className="outline-form"
      aria-label={props.label}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        props.onSubmit();
      }}
      onKeyDown={(e: KeyboardEvent) => {
        // An open list inside the form takes Escape first and stops it there.
        if (e.key === "Escape") {
          e.preventDefault();
          props.onCancel();
        }
      }}
    >
      <Refusal value={shown === undefined ? undefined : { id: shown, text: props.refusal }}>{props.children}</Refusal>
      <div className="outline-form-buttons">
        <button type="submit">{props.submit}</button>
        <button type="button" onClick={props.onCancel}>Cancel</button>
      </div>
      {shown !== undefined && <p id={shown} className="outline-form-refusal">{props.refusal}</p>}
    </form>
  );
}

export function AddItemForm(props: FormProps) {
  const kinds = addableKinds(props.doc, props.diagramId);
  const [kind, setKind] = useState<SymbolKind>(kinds[0] ?? "externalEntity");
  const [name, setName] = useState("");
  const word = KIND_NAMES[kind].toLowerCase();
  const [refusal, refuse] = useRefusal(props.onMessage);
  const submit = () => {
    const id = props.makeId();
    const box = placeNew(props.doc, props.diagramId, kind);
    const result = props.dispatch({
      type: ADD_COMMAND[kind],
      args: { id, occurrenceId: props.makeId(), diagramId: props.diagramId, name: name.trim(), ...box },
    });
    if (!result.ok) return refuse(result.message);
    props.onDone(id, `Added the ${word} ${itemLabel(result.session.doc, id)}.`);
  };
  return (
    <OutlineForm label="Add an item" submit={`Add ${word}`} refusal={refusal} onSubmit={submit} onCancel={props.onCancel}>
      <Field label="Kind">
        {(id, described) => (
          <select id={id} aria-describedby={described} value={kind} onChange={(e) => setKind(e.target.value as SymbolKind)}>
            {kinds.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}
          </select>
        )}
      </Field>
      <Field label="Name">
        {(id, described) => (
          <input id={id} aria-describedby={described} value={name} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
    </OutlineForm>
  );
}

/** Renames an item or a control flow; a data flow's label is the name of its data. */
export function RenameForm(props: FormProps & { elementId: string; what: string }) {
  const [name, setName] = useState(props.doc.elements[props.elementId]?.name ?? "");
  const [refusal, refuse] = useRefusal(props.onMessage);
  const submit = () => {
    const trimmed = name.trim();
    if (trimmed === props.doc.elements[props.elementId]?.name) return props.onDone(props.elementId, "");
    const result = props.dispatch({ type: "rename", args: { elementId: props.elementId, name: trimmed } });
    if (!result.ok) return refuse(result.message);
    props.onDone(props.elementId, `Renamed to ${trimmed === "" ? "no name" : trimmed}.`);
  };
  return (
    <OutlineForm label={`Rename ${props.what}`} submit="Done" refusal={refusal} onSubmit={submit} onCancel={props.onCancel}>
      <Field label="Name">
        {(id, described) => (
          <input
            id={id} aria-describedby={described} value={name} autoFocus autoComplete="off"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
    </OutlineForm>
  );
}

type DataOption = ReturnType<typeof dataOptions>[number];

/** "Carries": an existing data definition or a new name (BRIEFS section 4). */
function CarriesBox({ doc, value, onChange }: { doc: ProjectDocument; value: string; onChange: (v: string) => void }) {
  const refusal = useContext(Refusal);
  return (
    <ComboBox
      className="outline-field"
      isInvalid={refusal !== undefined}
      // Shown and announced only; a native check would stop the form from being sent again.
      validationBehavior="aria"
      allowsCustomValue
      menuTrigger="input"
      inputValue={value}
      onInputChange={onChange}
      defaultItems={dataOptions(doc)}
    >
      <Label>Carries</Label>
      <div className="outline-combo">
        <Input autoFocus />
        <Button aria-label="Show the data in the dictionary">▾</Button>
      </div>
      <Text slot="description" className="outline-hint">Type to search the dictionary</Text>
      {/* The combo box ties its own error text to the input; the form shows the same sentence. */}
      <FieldError className="visually-hidden">{refusal?.text}</FieldError>
      <Popover>
        <ListBox<DataOption>>{(item) => <ListBoxItem id={item.id}>{item.name}</ListBoxItem>}</ListBox>
      </Popover>
    </ComboBox>
  );
}

function EndSelect(props: { label: string; value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <Field label={props.label}>
      {(id, described) => (
        <select id={id} aria-describedby={described} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
          <option value="" disabled={props.value !== ""}>
            {props.value === "" ? NOT_ATTACHED : "Choose"}
          </option>
          {props.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}

/** The occurrence to attach to when an element is shown more than once on the diagram. */
function occurrenceFor(doc: ProjectDocument, diagramId: string, elementId: string): string | undefined {
  const shown = occurrencesOn(doc, diagramId).filter((o) => o.elementId === elementId);
  return shown.length > 1 ? shown[0]?.id : undefined;
}

function findData(doc: ProjectDocument, name: string): string | undefined {
  const wanted = name.toLowerCase();
  return dataOptions(doc).find((d) => d.name.toLowerCase() === wanted)?.id;
}

/** Adds a data flow, or edits one: what it carries and where its ends attach. */
export function FlowForm(props: FormProps & { editing?: FlowRow }) {
  const { doc, diagramId, dispatch, makeId, editing } = props;
  const [carries, setCarries] = useState(editing?.dataName ?? "");
  const [from, setFrom] = useState(editing?.sourceId ?? "");
  const [to, setTo] = useState(editing?.targetId ?? "");
  const options = endOptions(doc, diagramId);
  const [refusal, refuse] = useRefusal(props.onMessage);

  const add = (name: string) => {
    if (from === "" || to === "") return refuse("Choose where the flow comes from and where it goes.");
    const existing = findData(doc, name);
    const id = makeId();
    const sourceOccurrenceId = occurrenceFor(doc, diagramId, from);
    const targetOccurrenceId = occurrenceFor(doc, diagramId, to);
    const result = dispatch({
      type: "addFlow",
      args: {
        id, routeId: makeId(), diagramId, sourceId: from, targetId: to,
        dataId: existing ?? makeId(),
        ...(existing === undefined ? { newDataName: name } : {}),
        ...(sourceOccurrenceId === undefined ? {} : { sourceOccurrenceId }),
        ...(targetOccurrenceId === undefined ? {} : { targetOccurrenceId }),
      },
    });
    if (!result.ok) return refuse(result.message);
    props.onDone(id, `Added the flow ${name}.`);
  };

  // Each change is its own command, so each is its own undo step.
  const edit = (flow: FlowRow, name: string) => {
    const commands: Command[] = [];
    // The dictionary's names ignore case, so a change of case alone names the same data.
    if (name.toLowerCase() !== flow.dataName.toLowerCase()) {
      let dataId = findData(doc, name);
      if (dataId === undefined) {
        dataId = makeId();
        commands.push({ type: "defineData", args: { id: dataId, dataKind: "structure", name } });
      }
      commands.push({ type: "setFlowData", args: { flowId: flow.id, dataId } });
    }
    for (const [end, chosen, before] of [["source", from, flow.sourceId], ["target", to, flow.targetId]] as const) {
      if (chosen === "" || chosen === before) continue;
      const occurrenceId = occurrenceFor(doc, diagramId, chosen);
      commands.push({
        type: "reconnectFlow",
        args: { flowId: flow.id, end, elementId: chosen, ...(occurrenceId === undefined ? {} : { occurrenceId }) },
      });
    }
    for (const command of commands) {
      const result = dispatch(command);
      if (!result.ok) return refuse(result.message);
    }
    props.onDone(flow.id, commands.length === 0 ? "" : `Changed the flow ${name}.`);
  };

  const submit = () => {
    const name = carries.trim();
    if (name === "") return refuse("Say which data this flow carries.");
    if (editing === undefined) add(name);
    else edit(editing, name);
  };

  return (
    <OutlineForm
      label={editing === undefined ? "Add a data flow" : `Edit the flow ${editing.dataName}`}
      submit={editing === undefined ? "Add flow" : "Done"}
      refusal={refusal}
      onSubmit={submit}
      onCancel={props.onCancel}
    >
      <CarriesBox doc={doc} value={carries} onChange={setCarries} />
      <EndSelect label="From" value={from} options={options} onChange={setFrom} />
      <EndSelect label="To" value={to} options={options} onChange={setTo} />
    </OutlineForm>
  );
}

/** Adds a control flow: the event that starts a process on this diagram. */
export function ControlFlowForm(props: FormProps) {
  const processes = buildOutline(props.doc, props.diagramId).items.filter((i) => i.kind === "process");
  const [name, setName] = useState("");
  const [to, setTo] = useState(processes[0]?.id ?? "");
  const [refusal, refuse] = useRefusal(props.onMessage);
  const submit = () => {
    if (to === "") return refuse("A control flow starts a process, and this diagram shows none yet.");
    const id = props.makeId();
    const result = props.dispatch({
      type: "addControlFlow",
      args: { id, routeId: props.makeId(), diagramId: props.diagramId, targetId: to, name: name.trim() },
    });
    if (!result.ok) return refuse(result.message);
    props.onDone(id, `Added the control flow ${name.trim()}.`);
  };
  return (
    <OutlineForm label="Add a control flow" submit="Add control flow" refusal={refusal} onSubmit={submit} onCancel={props.onCancel}>
      <Field label="Starting event" hint="Such as: End of day">
        {(id, described) => (
          <input id={id} aria-describedby={described} value={name} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="To">
        {(id, described) => (
          <select id={id} aria-describedby={described} value={to} onChange={(e) => setTo(e.target.value)}>
            {processes.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        )}
      </Field>
    </OutlineForm>
  );
}
