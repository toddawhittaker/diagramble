// Every case of docs/SPEC.md section 6 gives exactly the findings it expects, in the same
// order, whatever order the document's maps list their keys in (section 5.1).
import type { ProjectDocument } from "@diagramble/model";
import { getFindings } from "@diagramble/rules";
import { describe, expect, test } from "vitest";
import { buildCase, cases } from "./index.ts";

function reversed<T>(map: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(map).reverse());
}

/** The same document with every map's keys in the opposite order, as jsonb may store them. */
function reverseKeyOrder(doc: ProjectDocument): ProjectDocument {
  return {
    ...doc,
    elements: reversed(doc.elements),
    views: { occurrences: reversed(doc.views.occurrences), routes: reversed(doc.views.routes) },
  };
}

describe.each(cases.map((c) => [c.id, c.title, c] as const))("case %s: %s", (_id, _title, testCase) => {
  const doc = buildCase(testCase);

  test("gives exactly the expected findings", () => {
    expect(getFindings(doc)).toEqual(testCase.findings);
  });

  test("gives the same findings when the document's keys are in reverse order", () => {
    expect(getFindings(reverseKeyOrder(doc))).toEqual(testCase.findings);
  });
});
