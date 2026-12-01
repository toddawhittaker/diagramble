// The notice under the top bar when this tab may not edit (docs/SPEC.md section 3.9): a
// read-only tab says the project is open in another tab and offers to take over editing,
// after asking, since the other tab's unsaved changes are lost; a tab out of step with the
// saved project offers to reload it.
import { useId, useRef, useState } from "react";
import { Button } from "react-aria-components";
import { reloadProject, takeOver, useSaveStatus } from "../launch/hooks.ts";

type Outcome = Awaited<ReturnType<typeof takeOver>>;

const FAILED: Record<Exclude<Outcome, "ok">, string> = {
  notFound: "Editing was not taken over: this project was not found.",
  signedOut: "Editing was not taken over: you are signed out. Sign in again, then try once more.",
  retry: "Editing was not taken over: the server could not be reached. Try again in a moment.",
  unexpected: "Editing was not taken over: the server gave an answer the app did not expect. Reload the page and try again.",
};

export function EditingNotice() {
  const { state } = useSaveStatus();
  if (state === "readOnly") return <ReadOnlyNotice />;
  if (state === "outOfSync") {
    return (
      <div className="notice">
        <p className="notice-text">
          <strong>This tab is out of step with the saved project.</strong> Changes made here are no longer saved.
          Reload the project to go on from what was saved.
        </p>
        <Button className="btn" onPress={reloadProject}>
          Reload project
        </Button>
      </div>
    );
  }
  return null;
}

function ReadOnlyNotice() {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; count: number }>({ text: "", count: 0 });

  // The question starts on Cancel, since taking over loses the other tab's unsaved changes.
  function ask() {
    dialog.current?.showModal();
    cancel.current?.focus();
  }

  // The button keeps the focus while the takeover is on its way (WCAG 2.4.3). Once the tab
  // may edit, the notice goes, so the focus moves to the page's heading; after a failure it
  // goes back to the button, beside the sentence that says why.
  async function confirm() {
    dialog.current?.close();
    setBusy(true);
    const outcome = await takeOver();
    setBusy(false);
    if (outcome === "ok") {
      document.querySelector<HTMLElement>("h1")?.focus();
      return;
    }
    setFailure((before) => ({ text: FAILED[outcome], count: before.count + 1 }));
    button.current?.focus();
  }

  return (
    <div className="notice">
      <p className="notice-text">
        <strong>This project is open in another tab.</strong> Only that tab can make changes, and what you see
        here may be out of date.
      </p>
      <Button ref={button} className="btn" isPending={busy} onPress={ask}>
        {busy ? "Taking over…" : "Take over editing"}
      </Button>
      {failure.text !== "" && (
        // Made again for each failure, so the same sentence twice is announced twice.
        <p key={failure.count} className="notice-failure" role="alert">
          {failure.text}
        </p>
      )}
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby={titleId}>
        <h2 id={titleId} className="confirm-dialog-title">
          Take over editing?
        </h2>
        <p>
          The other tab becomes read-only. Any of its changes that have not been saved yet will be lost.
        </p>
        <div className="confirm-dialog-buttons">
          <Button className="btn btn-primary" onPress={() => void confirm()}>
            Take over editing
          </Button>
          <Button ref={cancel} className="btn" onPress={() => dialog.current?.close()}>
            Cancel
          </Button>
        </div>
      </dialog>
    </div>
  );
}
