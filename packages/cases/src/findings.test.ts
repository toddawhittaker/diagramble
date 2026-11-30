// Every case of docs/SPEC.md section 6 gives exactly the findings it expects, in the same
// order, whatever order the document's maps list their keys in (section 5.1).
import { getFindings } from "@diagramble/rules";
import { buildDocument, reverseKeyOrder } from "@diagramble/rules/testing";
import { describe, expect, test } from "vitest";
import { cases } from "./index.ts";

describe.each(cases.map((c) => [c.id, c.title, c] as const))("case %s: %s", (_id, _title, testCase) => {
  const doc = buildDocument(testCase.commands);

  test("gives exactly the expected findings", () => {
    expect(getFindings(doc)).toEqual(testCase.findings);
  });

  test("gives the same findings when the document's keys are in reverse order", () => {
    expect(getFindings(reverseKeyOrder(doc))).toEqual(testCase.findings);
  });
});
