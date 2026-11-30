// The project's name in the top bar, with a pencil that turns it into a text field
// (docs/SPEC.md sections 3.7 and 4.1, renameProject).
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "react-aria-components";
import { dispatch, useDocument } from "../store/hooks.ts";

export function ProjectName() {
  const name = useDocument().settings.name;
  const [editing, setEditing] = useState(false);
  // Set when the field closes, so the focus goes back to the pencil that opened it.
  const returnFocus = useRef(false);
  const pencil = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      pencil.current?.focus();
    }
  }, [editing]);
  const close = () => {
    returnFocus.current = true;
    setEditing(false);
  };
  if (editing) return <RenameField name={name} onClose={close} />;
  return (
    <div className="topbar-project">
      {name === "" ? (
        <span className="topbar-project-name topbar-project-empty">Untitled project</span>
      ) : (
        <span className="topbar-project-name">{name}</span>
      )}
      <Button ref={pencil} className="topbar-pencil" aria-label="Rename project" onPress={() => setEditing(true)}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.25">
          <path d="M2 14 L2.6 10.6 L11.4 1.8 L14.2 4.6 L5.4 13.4 Z" />
          <path d="M9.6 3.6 L12.4 6.4" />
        </svg>
      </Button>
    </div>
  );
}

function RenameField({ name, onClose }: { name: string; onClose: () => void }) {
  const [text, setText] = useState(name);
  // The sentence of the last refusal and how many have been shown, so the same sentence
  // twice is announced twice (the alert is made again).
  const [refusal, setRefusal] = useState({ message: "", count: 0 });
  const refusalId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    // The name it already has is not an edit, so Undo gets no empty step.
    if (trimmed !== "" && trimmed === name) return onClose();
    const result = dispatch({ type: "renameProject", args: { name: trimmed } });
    if (!result.ok) return setRefusal((before) => ({ message: result.message, count: before.count + 1 }));
    onClose();
  };
  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    onClose();
  };
  const shown = refusal.message !== "";
  return (
    <form className="topbar-project topbar-rename" aria-label="Rename project" onSubmit={submit} onKeyDown={cancelOnEscape}>
      <input
        className="topbar-rename-input"
        aria-label="Project name"
        aria-describedby={shown ? refusalId : undefined}
        aria-invalid={shown ? true : undefined}
        value={text}
        autoFocus
        autoComplete="off"
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" className="btn btn-primary topbar-rename-button">Save</Button>
      <Button className="btn topbar-rename-button" onPress={onClose}>Cancel</Button>
      {shown && (
        <p key={refusal.count} id={refusalId} className="topbar-rename-refusal" role="alert">{refusal.message}</p>
      )}
    </form>
  );
}
