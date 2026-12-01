import { applyInSession, emptyDocument, findViolations, startSession, type Command, type Session } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { followIds } from "./follow-ids.ts";

// Designed from SPEC.md sections 3.2 and 3.9: after `idInUse` the queue reports
// `{ old: new }`, and the browser's copy follows at once, so later edits and undo and
// redo carry the new ids.

function run(session: Session, command: Command): Session {
  const result = applyInSession(session, command, "student");
  if (!result.ok) throw new Error(result.message);
  return result.session;
}

const created = run(startSession(emptyDocument()), {
  type: "createProject",
  args: { name: "Bike shop", contextDiagramId: "ctx", processId: "p0", occurrenceId: "o-p0" },
});
const start = startSession(created.doc);

function withCustomer(): Session {
  return run(start, {
    type: "addExternalEntity",
    args: { id: "e1", occurrenceId: "o-e1", diagramId: "ctx", name: "Customer", x: 300, y: 0, width: 120, height: 90 },
  });
}

describe("followIds", () => {
  test("renames document keys and string values, and the document stays valid", () => {
    const followed = followIds(withCustomer(), { e1: "n1", "o-e1": "n-o1" });
    expect(Object.keys(followed.doc.elements)).toContain("n1");
    expect(Object.keys(followed.doc.elements)).not.toContain("e1");
    expect(followed.doc.elements.n1?.id).toBe("n1");
    expect(followed.doc.views.occurrences["n-o1"]?.elementId).toBe("n1");
    expect(findViolations(followed.doc)).toEqual([]);
  });

  test("undo takes back the renamed element, and redo brings it back under its new id", () => {
    const followed = followIds(withCustomer(), { e1: "n1", "o-e1": "n-o1" });
    const undone = run(followed, { type: "undo" });
    expect(undone.doc.elements.n1).toBeUndefined();
    expect(undone.doc).toEqual(start.doc);
    const redone = run(undone, { type: "redo" });
    expect(redone.doc).toEqual(followed.doc);
  });

  test("a redo waiting when the ids change brings the element back under its new id", () => {
    const undone = run(withCustomer(), { type: "undo" });
    const followed = followIds(undone, { e1: "n1", "o-e1": "n-o1" });
    const redone = run(followed, { type: "redo" });
    expect(redone.doc.elements.n1?.name).toBe("Customer");
    expect(redone.doc.elements.e1).toBeUndefined();
  });

  test("a later edit names the new id and is accepted", () => {
    const followed = followIds(withCustomer(), { e1: "n1", "o-e1": "n-o1" });
    const renamed = run(followed, { type: "rename", args: { elementId: "n1", name: "Client" } });
    expect(renamed.doc.elements.n1?.name).toBe("Client");
  });

  test("never looks inside a longer string, and leaves ids not in the map alone", () => {
    const named = run(withCustomer(), { type: "rename", args: { elementId: "e1", name: "e1 and more" } });
    const followed = followIds(named, { e1: "n1" });
    expect(followed.doc.elements.n1?.name).toBe("e1 and more");
    expect(followed.doc.elements.p0?.id).toBe("p0");
  });

  test("decodes and encodes each patch path segment as a JSON Pointer token", () => {
    const session: Session = {
      doc: start.doc,
      undo: [
        {
          command: { type: "addExternalEntity", args: { id: "a/b~c" } },
          origin: "student",
          patch: [{ op: "add", path: "/elements/a~1b~0c", value: { id: "a/b~c" } }],
          inverse: [{ op: "remove", path: "/elements/a~1b~0c" }],
        },
      ],
      redo: [],
    };
    const [entry] = followIds(session, { "a/b~c": "x/y" }).undo;
    expect(entry?.command).toEqual({ type: "addExternalEntity", args: { id: "x/y" } });
    expect(entry?.patch).toEqual([{ op: "add", path: "/elements/x~1y", value: { id: "x/y" } }]);
    expect(entry?.inverse).toEqual([{ op: "remove", path: "/elements/x~1y" }]);
    expect(entry?.origin).toBe("student");
  });

  test("renames ids used as keys inside an undo command, as expandProcess does", () => {
    const session: Session = {
      doc: start.doc,
      undo: [
        {
          command: {
            type: "expandProcess",
            args: { processId: "p0", diagramId: "d0", flowIds: { f1: { flowId: "k1", routeId: "kr1" } }, occurrenceIds: { f1: "o1" } },
          },
          origin: "student",
          patch: [],
          inverse: [],
        },
      ],
      redo: [],
    };
    const [entry] = followIds(session, { f1: "n1" }).undo;
    expect(entry?.command).toEqual({
      type: "expandProcess",
      args: { processId: "p0", diagramId: "d0", flowIds: { n1: { flowId: "k1", routeId: "kr1" } }, occurrenceIds: { n1: "o1" } },
    });
  });

  test("does not change the session it is given", () => {
    const before = withCustomer();
    const copy = structuredClone(before);
    followIds(before, { e1: "n1" });
    expect(before).toEqual(copy);
  });
});
