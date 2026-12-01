import { findViolations, startSession, emptyDocument, diagrams, type Command } from "@diagramble/model";
import { describe, expect, test, vi } from "vitest";
import { createStore, newProjectSession } from "./store.ts";

function freshStore() {
  return createStore(newProjectSession());
}

function topDiagramId(store: ReturnType<typeof freshStore>): string {
  const id = store.getSession().doc.settings.topDiagramId;
  if (id === null) throw new Error("no top diagram");
  return id;
}

function addEntity(store: ReturnType<typeof freshStore>, id: string, name: string) {
  const command: Command = {
    type: "addExternalEntity",
    args: { id, occurrenceId: `${id}-o`, diagramId: topDiagramId(store), name, x: 300, y: 0, width: 120, height: 90 },
  };
  return store.dispatch(command);
}

describe("the starting project", () => {
  test("passes the model's invariant check", () => {
    expect(findViolations(newProjectSession().doc)).toEqual([]);
  });

  test("is named 'Untitled project', with one context diagram and process 0", () => {
    const { doc } = newProjectSession();
    expect(doc.settings.name).toBe("Untitled project");
    expect(diagrams(doc)).toHaveLength(1);
    expect(doc.settings.topDiagramId).toBe(diagrams(doc)[0]?.id);
  });

  test("makes its three identifiers with the given function", () => {
    let n = 0;
    const session = newProjectSession(() => `id${(n += 1)}`);
    expect(Object.keys(session.doc.elements).sort()).toEqual(["id1", "id2"]);
    expect(Object.keys(session.doc.views.occurrences)).toEqual(["id3"]);
  });

  test("starts with nothing to undo or redo", () => {
    const session = newProjectSession();
    expect(session.undo).toEqual([]);
    expect(session.redo).toEqual([]);
  });

  test("throws if the document is not empty, so a broken start is loud", () => {
    // Same identifier for all three: the model refuses it, and the start must not hide that.
    expect(() => newProjectSession(() => "same")).toThrow();
  });
});

describe("dispatch", () => {
  test("replaces the session when the command is accepted, and returns the result", () => {
    const store = freshStore();
    const before = store.getSession();
    const result = addEntity(store, "e1", "Client");
    expect(result.ok).toBe(true);
    expect(store.getSession()).not.toBe(before);
    expect(store.getSession().doc.elements["e1"]?.name).toBe("Client");
  });

  test("a refused command leaves the session unchanged and returns the refusal", () => {
    const store = freshStore();
    const before = store.getSession();
    const result = store.dispatch({ type: "addProcess", args: { id: "p1" } });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("invalid");
      expect(result.message.length).toBeGreaterThan(0);
    }
    expect(store.getSession()).toBe(before);
  });

  test("a refused command does not notify subscribers", () => {
    const store = freshStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dispatch({ type: "undo" });
    expect(listener).not.toHaveBeenCalled();
  });

  test("an accepted command notifies each subscriber once", () => {
    const store = freshStore();
    const a = vi.fn();
    const b = vi.fn();
    store.subscribe(a);
    store.subscribe(b);
    addEntity(store, "e1", "Client");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  test("an unsubscribed listener is not called", () => {
    const store = freshStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    addEntity(store, "e1", "Client");
    expect(listener).not.toHaveBeenCalled();
  });

  test("reports an identifier already in use with the clashing ids", () => {
    const store = freshStore();
    addEntity(store, "e1", "Client");
    const again = addEntity(store, "e1", "Other");
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.code).toBe("idInUse");
      expect(again.ids).toContain("e1");
    }
  });
});

describe("undo and redo", () => {
  test("are commands sent through dispatch", () => {
    const store = freshStore();
    addEntity(store, "e1", "Client");
    expect(store.dispatch({ type: "undo" }).ok).toBe(true);
    expect(store.dispatch({ type: "redo" }).ok).toBe(true);
  });

  test("undo then redo returns the same document", () => {
    const store = freshStore();
    const start = store.getSession().doc;
    addEntity(store, "e1", "Client");
    const edited = store.getSession().doc;
    store.dispatch({ type: "undo" });
    expect(store.getSession().doc).toEqual(start);
    store.dispatch({ type: "redo" });
    expect(store.getSession().doc).toEqual(edited);
  });

  test("with nothing to undo is refused in a sentence, and nothing changes", () => {
    const store = freshStore();
    const before = store.getSession();
    const result = store.dispatch({ type: "undo" });
    expect(result).toMatchObject({ ok: false, code: "refused" });
    expect(store.getSession()).toBe(before);
  });

  test("a new command clears what could be redone", () => {
    const store = freshStore();
    addEntity(store, "e1", "Client");
    store.dispatch({ type: "undo" });
    expect(store.getSession().redo).toHaveLength(1);
    addEntity(store, "e2", "Bank");
    expect(store.getSession().redo).toHaveLength(0);
  });
});

test("a store can start from any session", () => {
  const session = startSession(emptyDocument());
  expect(createStore(session).getSession()).toBe(session);
});

// SPEC.md section 3.9: every accepted command is saved, and a tab that cannot save
// refuses changes in a plain sentence rather than making ones it would lose.
describe("a store connected to a saver", () => {
  function connected(refusal: string | null = null) {
    const store = freshStore();
    const saver = { refusal: vi.fn(() => refusal), enqueue: vi.fn() };
    store.connect(saver);
    return { store, saver };
  }

  test("hands each accepted command to the saver, undo and redo among them, in order", () => {
    const { store, saver } = connected();
    addEntity(store, "e1", "Client");
    store.dispatch({ type: "undo" });
    store.dispatch({ type: "redo" });
    expect(saver.enqueue.mock.calls.map(([command]) => command.type)).toEqual(["addExternalEntity", "undo", "redo"]);
  });

  test("does not hand on a command the model refused", () => {
    const { store, saver } = connected();
    store.dispatch({ type: "undo" });
    expect(saver.enqueue).not.toHaveBeenCalled();
  });

  test("while the saver refuses, refuses with its sentence and changes nothing", () => {
    const { store, saver } = connected("This tab is read-only.");
    const before = store.getSession();
    const listener = vi.fn();
    store.subscribe(listener);
    expect(addEntity(store, "e1", "Client")).toEqual({ ok: false, code: "refused", message: "This tab is read-only." });
    expect(store.getSession()).toBe(before);
    expect(saver.enqueue).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("load", () => {
  test("shows the saved document with nothing to undo or redo, and notifies", () => {
    const store = freshStore();
    addEntity(store, "e1", "Client");
    store.dispatch({ type: "undo" });
    const saved = newProjectSession().doc;
    const listener = vi.fn();
    store.subscribe(listener);
    store.load(saved);
    expect(store.getSession()).toEqual({ doc: saved, undo: [], redo: [] });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("hands nothing to the saver", () => {
    const store = freshStore();
    const saver = { refusal: () => null, enqueue: vi.fn() };
    store.connect(saver);
    store.load(newProjectSession().doc);
    expect(saver.enqueue).not.toHaveBeenCalled();
  });
});

describe("followIds", () => {
  test("later edits and undo carry the new id, and subscribers hear of it", () => {
    const store = freshStore();
    addEntity(store, "e1", "Client");
    const listener = vi.fn();
    store.subscribe(listener);
    store.followIds({ e1: "n1" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSession().doc.elements["n1"]?.name).toBe("Client");
    expect(store.dispatch({ type: "rename", args: { elementId: "n1", name: "Patron" } }).ok).toBe(true);
    store.dispatch({ type: "undo" });
    store.dispatch({ type: "undo" });
    expect(store.getSession().doc.elements["n1"]).toBeUndefined();
  });
});
