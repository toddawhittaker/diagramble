// The save status at the right of the top bar (docs/mockups/BRIEFS.md 1.1, docs/SPEC.md
// section 3.9): "Saved 9:32 pm" while all is well, and a plain sentence for each state in
// which a change is not saved, with Retry where only the student can start it again.
import { useState } from "react";
import { Button } from "react-aria-components";
import { courseId, retry, useSaveStatus, type SaveState, type SaveStatus as Status } from "../launch/hooks.ts";

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** "9:32 pm": the brief's lower-case form of the local time. */
function clockTime(iso: string): string {
  return TIME.format(new Date(iso)).toLowerCase();
}

function changes(n: number): string {
  return n === 1 ? "1 change" : `${n} changes`;
}

// What the status region says aloud. Saving and saving again say nothing, so a student
// typing hears only the states that need them, and "saved" once after one of those.
const SPOKEN: Record<SaveState, string | null> = {
  saved: null,
  saving: null,
  offline: "Not saved: offline. Your changes are kept in this tab.",
  signedOut: "Not saved: signed out. Your changes are kept in this tab until you sign in again.",
  readOnly: "Read-only: this project is open in another tab.",
  outOfSync: "Not saved: this tab is out of step with the saved project.",
  notFound: "Not saved: this project was not found.",
  tooLarge: "Not saved: the project has reached its size limit.",
};

// A project that never opened has no changes to keep, so these say what did not happen.
const SPOKEN_UNOPENED: Partial<Record<SaveState, string>> = {
  offline: "Not opened: offline. The project could not be reached.",
  signedOut: "Not opened: signed out. The project opens once you sign in again.",
};

const BACK_TO_SAVED = "All changes saved.";

/** "2 changes made in this tab were not saved." */
function droppedSentence(n: number): string {
  return `${changes(n)} made in this tab ${n === 1 ? "was" : "were"} not saved.`;
}

/** A launch that never opened the project has no saved time. */
function opened(status: Status): boolean {
  return status.savedAt !== "";
}

type Spoken = { state: SaveState; opened: boolean; dropped: number; text: string };

function nextSpoken(before: Spoken, status: Status): Spoken {
  const { state, dropped } = status;
  const next = { state, opened: opened(status), dropped };
  const said = (next.opened ? undefined : SPOKEN_UNOPENED[state]) ?? SPOKEN[state];
  // Changes lost to another tab's takeover are said once, as their count goes up.
  const lost = dropped > before.dropped ? droppedSentence(dropped) : null;
  const text = [said, lost].filter((part) => part !== null).join(" ");
  if (text !== "") return { ...next, text };
  // Back to saved after a problem says so once; saving in between keeps the last sentence.
  if (state === "saved" && before.text !== "") return { ...next, text: BACK_TO_SAVED };
  return { ...next, text: before.text };
}

export function SaveStatus() {
  const status = useSaveStatus();
  // Derived during render from the status before, so only a change is announced.
  const [spoken, setSpoken] = useState<Spoken>(() =>
    nextSpoken({ state: status.state, opened: opened(status), dropped: 0, text: "" }, status),
  );
  if (spoken.state !== status.state || spoken.opened !== opened(status) || spoken.dropped !== status.dropped) {
    setSpoken(nextSpoken(spoken, status));
  }
  return (
    <div className="save-status">
      <Shown status={status} />
      {status.dropped > 0 && <p className="save-status-dropped">{droppedSentence(status.dropped)}</p>}
      {/* A live paragraph rather than a status role, so the page's one status line stays the outline's. */}
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {spoken.text}
      </p>
    </div>
  );
}

// The states in which nothing more can be sent, each with the reason after the dash.
const STOPPED: Partial<Record<SaveState, string>> = {
  outOfSync: "out of step with the saved project",
  notFound: "this project was not found",
  tooLarge: "the project has reached its size limit",
};

function Shown({ status }: { status: Status }) {
  const { state, pending, savedAt } = status;
  const stopped = STOPPED[state];
  if (stopped !== undefined) {
    return (
      <p>
        <strong>Not saved</strong> — {stopped}
      </p>
    );
  }
  switch (state) {
    case "saved":
      // A launch that never opened has no time to show, and says why elsewhere.
      return savedAt === "" ? null : (
        <p className="save-status-quiet">
          Saved <time dateTime={savedAt}>{clockTime(savedAt)}</time>
        </p>
      );
    case "saving":
      return <p className="save-status-quiet">Saving…</p>;
    case "offline":
      // An open project's queue sends again by itself; Retry is for a project that never
      // opened, which nothing else tries again.
      return savedAt === "" ? (
        <>
          <p>
            <strong>Not opened — offline.</strong> The project could not be reached.
          </p>
          <RetryButton />
        </>
      ) : (
        <p>
          <strong>Not saved — offline.</strong> {changes(pending)} waiting, sent again once the connection is back.
        </p>
      );
    case "signedOut":
      return (
        <>
          <p>
            {savedAt === "" ? (
              <>
                <strong>Not opened — signed out.</strong> The project opens once you{" "}
              </>
            ) : (
              <>
                <strong>Not saved — signed out.</strong> Your changes are kept in this tab until you{" "}
              </>
            )}
            {courseId() === null ? (
              <a href="/sign-in" target="_blank" rel="noopener">
                sign in again (opens in a new tab)
              </a>
            ) : (
              "launch Diagramble again from Canvas"
            )}
            , then choose Retry.
          </p>
          <RetryButton />
        </>
      );
    case "readOnly":
      return <p>Read-only in this tab</p>;
    default:
      return null;
  }
}

function RetryButton() {
  return (
    <Button className="btn save-status-retry" onPress={() => void retry()}>
      Retry
    </Button>
  );
}
