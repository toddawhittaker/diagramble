import { applyInSession, startSession, emptyDocument, occurrencesOn } from "@diagramble/model";
import { expect, test } from "vitest";
import { SYMBOL_SIZE } from "./sizes.ts";

test("a process is the size createProject gives process 0", () => {
  const started = applyInSession(
    startSession(emptyDocument()),
    { type: "createProject", args: { name: "P", contextDiagramId: "d", processId: "p", occurrenceId: "o" } },
    "student",
  );
  if (!started.ok) throw new Error(started.message);
  const [occurrence] = occurrencesOn(started.session.doc, "d");
  expect({ width: occurrence?.width, height: occurrence?.height }).toEqual(SYMBOL_SIZE.process);
});

test("every kind has a positive fixed size", () => {
  for (const size of Object.values(SYMBOL_SIZE)) {
    expect(size.width).toBeGreaterThan(0);
    expect(size.height).toBeGreaterThan(0);
  }
});
