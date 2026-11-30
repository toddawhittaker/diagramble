// The test cases of docs/SPEC.md section 6 as command lists, with the findings each must give.
import { apply, emptyDocument, type ProjectDocument } from "@diagramble/model";
import { caseA } from "./caseA.ts";
import { caseB } from "./caseB.ts";
import { caseC } from "./caseC.ts";
import type { Case } from "./expected.ts";

export type { Case } from "./expected.ts";

/** Case A, the variants B1 to B5 of case B, and the unchanged model with variants C1 to C17 of case C. */
export const cases: Case[] = [caseA, ...caseB, ...caseC];

/** Builds a case's document as a student would, one command at a time; throws on a refusal. */
export function buildCase(testCase: Case): ProjectDocument {
  let doc = emptyDocument();
  for (const [index, command] of testCase.commands.entries()) {
    const result = apply(doc, command, "student");
    if (!result.ok) throw new Error(`Case ${testCase.id}, command ${index} (${command.type}) was refused: ${result.message}`);
    doc = result.doc;
  }
  return doc;
}
