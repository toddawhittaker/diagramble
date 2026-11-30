// The one store of the web app (docs/SPEC.md sections 3.6 and 4.1): the model's session,
// and nothing else. Commands go in through dispatch, undo and redo among them.
import {
  applyInSession, emptyDocument, startSession,
  type Command, type Session, type SessionResult,
} from "@diagramble/model";
import { newId } from "./ids.ts";

export type Store = {
  getSession: () => Session;
  subscribe: (listener: () => void) => () => void;
  /** Applies the command as the student; the session changes only when it is accepted. */
  dispatch: (command: Command) => SessionResult;
};

export function createStore(initial: Session): Store {
  let session = initial;
  const listeners = new Set<() => void>();
  return {
    getSession: () => session,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch(command) {
      const result = applyInSession(session, command, "student");
      if (result.ok) {
        session = result.session;
        for (const listener of [...listeners]) listener();
      }
      return result;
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
