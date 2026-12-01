// The one store of the web app (docs/SPEC.md sections 3.6, 3.9 and 4.1): the model's
// session, and nothing else. Commands go in through dispatch, undo and redo among them.
// Once connected to a saver, every command the store accepts is handed on to be saved.
import {
  applyInSession, emptyDocument, startSession,
  type Command, type ProjectDocument, type Session, type SessionResult,
} from "@diagramble/model";
import { followIds } from "./follow-ids.ts";
import { newId } from "./ids.ts";

/** Where accepted commands go to be saved (SPEC.md section 3.9). */
export type Saver = {
  /** A plain sentence saying why no change can be made now, or null when changes are taken. */
  refusal(): string | null;
  enqueue(command: Command): void;
};

export type Store = {
  getSession: () => Session;
  subscribe: (listener: () => void) => () => void;
  /** Applies the command as the student; the session changes only when it is accepted. */
  dispatch: (command: Command) => SessionResult;
  /** Shows a saved project, with nothing to undo or redo (SPEC.md section 3.9). */
  load: (doc: ProjectDocument) => void;
  /** Replaces each old id with its new one in the document and in undo and redo. */
  followIds: (map: Readonly<Record<string, string>>) => void;
  /** Sends every accepted command to the saver, and refuses commands while it refuses. */
  connect: (saver: Saver) => void;
};

export function createStore(initial: Session): Store {
  let session = initial;
  let saver: Saver | null = null;
  const listeners = new Set<() => void>();

  function change(next: Session): void {
    session = next;
    for (const listener of [...listeners]) listener();
  }

  return {
    getSession: () => session,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch(command) {
      const refusal = saver?.refusal() ?? null;
      if (refusal !== null) return { ok: false, code: "refused", message: refusal };
      const result = applyInSession(session, command, "student");
      if (result.ok) {
        change(result.session);
        saver?.enqueue(command);
      }
      return result;
    },
    load(doc) {
      change(startSession(doc));
    },
    followIds(map) {
      change(followIds(session, map));
    },
    connect(next) {
      saver = next;
    },
  };
}

/** A new project: the context diagram and process 0, named "Untitled project". */
export function newProjectSession(makeId: () => string = newId): Session {
  const started = applyInSession(
    startSession(emptyDocument()),
    {
      type: "createProject",
      args: {
        name: "Untitled project",
        contextDiagramId: makeId(),
        processId: makeId(),
        occurrenceId: makeId(),
      },
    },
    "student",
  );
  if (!started.ok) throw new Error(`The starting project was refused: ${started.message}`);
  // Creating the project is not an edit the student made, so Undo has nothing to take back.
  return startSession(started.session.doc);
}

export const store = createStore(newProjectSession());
export const dispatch = store.dispatch;
