import { describe, expect, test } from "vitest";
import { apply } from "../apply.ts";
import { emptyDocument, ProjectDocument } from "../document.ts";
import { findViolations } from "../invariants.ts";
import { applyInSession, startSession } from "../session.ts";
import { findCommand, toolDefinitions } from "../registry.ts";

const args = { name: "Bike Rental", contextDiagramId: "ctx", processId: "p0", occurrenceId: "o-p0" };

describe("createProject (SPEC.md section 4)", () => {
  test("makes a valid document with the context diagram, process 0 and its occurrence", () => {
    const result = apply(emptyDocument(), { type: "createProject", args }, "student");
    if (!result.ok) throw new Error(result.message);
    const doc = result.doc;
    expect(ProjectDocument.parse(doc)).toEqual(doc);
    expect(findViolations(doc)).toEqual([]);
    expect(doc.settings).toEqual({ name: "Bike Rental", topDiagramId: "ctx", showFindings: "always", caseText: "" });
    expect(doc.elements.ctx).toEqual({
      kind: "diagram", id: "ctx", name: "Context diagram", description: "", aliases: [], notes: "",
      origin: "student", diagramKind: "context", decomposesProcessId: null,
    });
    expect(doc.elements.p0).toEqual({
      kind: "process", id: "p0", name: "Bike Rental", description: "", aliases: [], notes: "",
      origin: "student", parentProcessId: null, ordinal: 0, processDescription: "",
    });
    expect(doc.views).toEqual({
      occurrences: { "o-p0": { id: "o-p0", diagramId: "ctx", elementId: "p0", x: 0, y: 0, width: 160, height: 120 } },
      routes: {},
    });
  });

  test("takes origin from the caller (SPEC.md section 3.2)", () => {
    const result = apply(emptyDocument(), { type: "createProject", args }, "starter");
    expect(result.ok && result.doc.elements.p0?.origin).toBe("starter");
  });

  test("is refused on a document that already has elements", () => {
    const first = apply(emptyDocument(), { type: "createProject", args }, "student");
    if (!first.ok) throw new Error(first.message);
    const other = { name: "Again", contextDiagramId: "ctx2", processId: "p0b", occurrenceId: "o2" };
    const second = apply(first.doc, { type: "createProject", args: other }, "student");
    expect(second).toEqual({ ok: false, code: "refused", message: expect.stringMatching(/^[A-Z].*\.$/) });
  });

  test("is refused by its own sentence on a document with only an occurrence (SPEC.md section 4)", () => {
    const doc: ProjectDocument = {
      ...emptyDocument(),
      views: {
        occurrences: { stray: { id: "stray", diagramId: "x", elementId: "y", x: 0, y: 0, width: 1, height: 1 } },
        routes: {},
      },
    };
    expect(apply(doc, { type: "createProject", args }, "student")).toEqual({
      ok: false, code: "refused", message: "A project can be created only in an empty document.",
    });
  });
});

describe("renameProject (SPEC.md sections 3.7 and 4.1)", () => {
  function started(): ProjectDocument {
    const result = apply(emptyDocument(), { type: "createProject", args }, "student");
    if (!result.ok) throw new Error(result.message);
    return result.doc;
  }

  test("sets the project's name, trimmed, and leaves process 0's name alone", () => {
    const result = apply(started(), { type: "renameProject", args: { name: "  Campus Bikes  " } }, "student");
    if (!result.ok) throw new Error(result.message);
    expect(result.doc.settings.name).toBe("Campus Bikes");
    expect(result.doc.elements.p0?.name).toBe("Bike Rental");
    expect(findViolations(result.doc)).toEqual([]);
  });

  test("names a project that starts with an empty name", () => {
    const doc: ProjectDocument = { ...started(), settings: { ...started().settings, name: "" } };
    const result = apply(doc, { type: "renameProject", args: { name: "Library" } }, "student");
    expect(result.ok && result.doc.settings.name).toBe("Library");
  });

  test.each(["", "   ", "\t\n"])("is refused for the empty name %j, in one plain sentence", (name) => {
    expect(apply(started(), { type: "renameProject", args: { name } }, "student")).toEqual({
      ok: false, code: "refused", message: "A project needs a name that is not empty.",
    });
  });

  test("accepts the name the project already has, as rename does", () => {
    const result = apply(started(), { type: "renameProject", args: { name: "Bike Rental" } }, "student");
    expect(result.ok && result.doc.settings.name).toBe("Bike Rental");
  });

  test("undo and redo restore the old and the new name", () => {
    const before = startSession(started());
    const done = applyInSession(before, { type: "renameProject", args: { name: "Campus Bikes" } }, "student");
    if (!done.ok) throw new Error(done.message);
    expect(done.session.doc.settings.name).toBe("Campus Bikes");
    const undone = applyInSession(done.session, { type: "undo" }, "student");
    if (!undone.ok) throw new Error(undone.message);
    expect(undone.session.doc.settings.name).toBe("Bike Rental");
    const redone = applyInSession(undone.session, { type: "redo" }, "student");
    expect(redone.ok && redone.session.doc.settings.name).toBe("Campus Bikes");
  });

  test("returns a change and its inverse that put the old name back", () => {
    const result = apply(started(), { type: "renameProject", args: { name: "Campus Bikes" } }, "student");
    if (!result.ok) throw new Error(result.message);
    expect(result.patch).toEqual([{ op: "replace", path: "/settings/name", value: "Campus Bikes" }]);
    expect(result.inverse).toEqual([{ op: "replace", path: "/settings/name", value: "Bike Rental" }]);
  });

  test("has a strict schema and is an AI tool with its sentence", () => {
    expect(findCommand("renameProject")?.sentence).toBe("Change the name of the project.");
    expect(apply(started(), { type: "renameProject", args: { name: "X", extra: 1 } } as never, "student")).toMatchObject({ ok: false, code: "invalid" });
    expect(apply(started(), { type: "renameProject", args: {} } as never, "student")).toMatchObject({ ok: false, code: "invalid" });
    const tool = toolDefinitions().find((t) => t.name === "renameProject");
    expect(tool?.inputSchema).toMatchObject({
      type: "object", additionalProperties: false, required: ["name"],
      properties: { name: { type: "string", description: expect.any(String) } },
    });
  });
});
