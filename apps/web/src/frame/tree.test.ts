import { applyInSession, emptyDocument, startSession, type Command, type ProjectDocument } from "@diagramble/model";
import { expect, test } from "vitest";
import { diagramPath, diagramTitle, diagramTree, isDiagram } from "./tree.ts";

// BRIEFS 1.1: the diagram rows form a tree, because each diagram expands a process on the
// one above; titles read "Context diagram", "Level 0", then the process number and name.

const box = { x: 0, y: 0, width: 160, height: 120 };

function build(...commands: Command[]): ProjectDocument {
  let session = startSession(emptyDocument());
  for (const command of commands) {
    const result = applyInSession(session, command, "student");
    if (!result.ok) throw new Error(result.message);
    session = result.session;
  }
  return session.doc;
}

const expand = (processId: string, diagramId: string): Command => ({
  type: "expandProcess", args: { processId, diagramId, flowIds: {}, occurrenceIds: {} },
});
const addProcess = (id: string, diagramId: string, name: string): Command => ({
  type: "addProcess", args: { id, occurrenceId: `o-${id}`, diagramId, name, ...box },
});

const project: Command = {
  type: "createProject", args: { name: "Bike shop", contextDiagramId: "ctx", processId: "p0", occurrenceId: "o-p0" },
};

// Level 0 holds processes 1 and 2, added in that order; both are expanded, 2 before 1.
const doc = build(
  project,
  expand("p0", "d0"),
  addProcess("p1", "d0", "Take Job"),
  addProcess("p2", "d0", "Schedule Repair Appointment"),
  expand("p2", "d2"),
  expand("p1", "d1"),
  addProcess("p11", "d1", "Log Job"),
  expand("p11", "d11"),
);

test("the tree starts at the context diagram and nests each child under its parent", () => {
  const shape = (nodes: ReturnType<typeof diagramTree>): unknown =>
    nodes.map((n) => ({ id: n.id, title: n.title, children: shape(n.children) }));
  expect(shape(diagramTree(doc))).toEqual([
    {
      id: "ctx", title: "Context diagram", children: [
        {
          id: "d0", title: "Level 0", children: [
            { id: "d1", title: "1 Take Job", children: [{ id: "d11", title: "1.1 Log Job", children: [] }] },
            { id: "d2", title: "2 Schedule Repair Appointment", children: [] },
          ],
        },
      ],
    },
  ]);
});

test("a new project has the context diagram alone", () => {
  const tree = diagramTree(build(project));
  expect(tree.map((n) => [n.id, n.children.length])).toEqual([["ctx", 0]]);
});

test("a title follows a rename of the process it decomposes", () => {
  const renamed = build(
    project, expand("p0", "d0"), addProcess("p1", "d0", "Take Job"), expand("p1", "d1"),
    { type: "rename", args: { elementId: "p1", name: "Accept Job" } },
  );
  expect(diagramTitle(renamed, "d1")).toBe("1 Accept Job");
});

test("the path runs from the context diagram down to the diagram", () => {
  expect(diagramPath(doc, "d11")).toEqual(["ctx", "d0", "d1", "d11"]);
  expect(diagramPath(doc, "ctx")).toEqual(["ctx"]);
});

test("only a diagram's id is a diagram", () => {
  expect(isDiagram(doc, "d1")).toBe(true);
  expect(isDiagram(doc, "p1")).toBe(false);
  expect(isDiagram(doc, "nope")).toBe(false);
  expect(isDiagram(doc, "toString")).toBe(false);
});
