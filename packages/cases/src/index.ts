// The test cases of docs/SPEC.md section 6 as command lists, with the findings each must give.
import { caseA } from "./caseA.ts";
import { caseB } from "./caseB.ts";
import { caseC } from "./caseC.ts";
import type { Case } from "./expected.ts";

export type { Case } from "./expected.ts";

/** Case A, the variants B1 to B5 of case B, and the unchanged model with variants C1 to C17 of case C. */
export const cases: Case[] = [caseA, ...caseB, ...caseC];
