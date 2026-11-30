import { emptyDocument, findQuery, type Command } from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { builtInProfile } from "./profile.ts";
import { findingQueries, getFindings, preview } from "./queries.ts";
import { buildDocument } from "./testing.ts";

const create: Command = { type: "createProject", args: { name: "Shop", contextDiagramId: "d-ctx", processId: "p0", occurrenceId: "o-p0" } };
const addEntity: Command = { type: "addExternalEntity", args: { id: "ee-a", occurrenceId: "o-a", diagramId: "d-ctx", name: "Buyer", x: 0, y: 0, width: 100, height: 60 } };

describe("getFindings (SPEC.md section 4.2)", () => {
  test("runs the built-in profile, and a profile when one is given", () => {
    const doc = buildDocument([create]);
    const allOff = Object.fromEntries(Object.keys(builtInProfile).map((id) => [id, { level: "off" as const, block: false }]));
    expect(getFindings(doc).length).toBeGreaterThan(0);
    expect(getFindings(doc, {})).toEqual(getFindings(doc));
    expect(getFindings(doc, allOff)).toEqual([]);
  });
});

describe("preview (SPEC.md section 4.2)", () => {
  test("applies the commands to a copy and gives the new document with its findings", () => {
    const doc = buildDocument([create]);
    const result = preview(doc, [addEntity]);
    const after = buildDocument([create, addEntity]);
    expect(result).toEqual({ ok: true, doc: after, findings: getFindings(after) });
    expect(Object.keys(doc.elements)).toEqual(["d-ctx", "p0"]);
  });

  test("an empty list gives the document as it is", () => {
    const doc = buildDocument([create]);
    expect(preview(doc, [])).toEqual({ ok: true, doc, findings: getFindings(doc) });
  });

  test("stops at the first refusal and gives its index, code and message and no document", () => {
    const doc = buildDocument([create]);
    const result = preview(doc, [addEntity, { type: "addProcess", args: {} }, addEntity]);
    expect(result).toMatchObject({ ok: false, index: 1, code: "invalid" });
    expect(result).not.toHaveProperty("doc");
    expect(result).not.toHaveProperty("ids");
  });

  test("a refusal by the model's rules is reported with its code", () => {
    const doc = buildDocument([create]);
    const result = preview(doc, [{ type: "addProcess", args: { id: "p1", occurrenceId: "o-1", diagramId: "d-ctx", name: "X", x: 0, y: 0, width: 10, height: 10 } }]);
    expect(result).toMatchObject({ ok: false, index: 0, code: "refused" });
  });

  test("an id already in use is reported with the ids", () => {
    const doc = buildDocument([create, addEntity]);
    expect(preview(doc, [addEntity])).toMatchObject({ ok: false, index: 0, code: "idInUse", ids: ["ee-a", "o-a"] });
  });

  test("undo and redo are session commands, so they are unknown here", () => {
    const doc = buildDocument([create]);
    expect(preview(doc, [{ type: "undo" }])).toMatchObject({ ok: false, index: 0, code: "invalid", message: 'There is no command called "undo".' });
    expect(preview(doc, [{ type: "redo" }])).toMatchObject({ ok: false, index: 0, code: "invalid" });
  });

  test("the commands are applied as the student's, not another origin", () => {
    const result = preview(emptyDocument(), [create]);
    expect(result.ok && result.doc.elements["p0"]?.origin).toBe("student");
  });
});

describe("findingQueries", () => {
  const [getFindingsQuery, previewQuery] = findingQueries;
  const doc = buildDocument([create]);

  test("lists getFindings and preview as queries", () => {
    expect(findingQueries.map((q) => [q.name, q.kind])).toEqual([["getFindings", "query"], ["preview", "query"]]);
    expect(findingQueries.every((q) => q.sentence.length > 0)).toBe(true);
  });

  test("getFindings takes no arguments and runs the built-in profile", () => {
    expect(getFindingsQuery?.args.safeParse({}).success).toBe(true);
    expect(getFindingsQuery?.args.safeParse({ profile: {} }).success).toBe(false);
    expect(getFindingsQuery?.run(doc, {})).toEqual(getFindings(doc));
  });

  test("preview takes a list of commands and runs it", () => {
    expect(previewQuery?.args.safeParse({ commands: [{ type: "undo" }] }).success).toBe(true);
    expect(previewQuery?.args.safeParse({ commands: [{ args: {} }] }).success).toBe(false);
    expect(previewQuery?.args.safeParse({}).success).toBe(false);
    expect(previewQuery?.run(doc, { commands: [addEntity] })).toEqual(preview(doc, [addEntity]));
  });

  test("the model's own registry does not list them", () => {
    expect(findQuery("getFindings")).toBeUndefined();
    expect(findQuery("preview")).toBeUndefined();
  });
});
