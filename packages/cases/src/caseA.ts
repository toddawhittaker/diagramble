// Case A, library loans (docs/SPEC.md section 6.1): a correct two-level model with no findings.
import {
  attach, dataWithElement, entity, expand, flow, processNode, startProject, store, CONTEXT_DIAGRAM,
} from "./commands.ts";
import type { Case } from "./expected.ts";

export const caseACommands = [
  ...startProject("Library System"),
  ...entity("ee-member", "Member", CONTEXT_DIAGRAM),
  ...entity("ee-librarian", "Librarian", CONTEXT_DIAGRAM),
  ...dataWithElement("ds-loan-request", "Loan Request", "el-loan-request-number", "Loan Request Number"),
  ...dataWithElement("ds-loan-receipt", "Loan Receipt", "el-loan-receipt-number", "Loan Receipt Number"),
  ...dataWithElement("ds-book-details", "Book Details", "el-book-title", "Book Title"),
  ...dataWithElement("ds-overdue-report", "Overdue Report", "el-overdue-count", "Overdue Count"),
  ...dataWithElement("ds-book-record", "Book Record", "el-book-number", "Book Number"),
  ...dataWithElement("ds-loan-record", "Loan Record", "el-loan-date", "Loan Date"),
  flow("f-ctx-loan-request", CONTEXT_DIAGRAM, "ee-member", "p0", "ds-loan-request"),
  flow("f-ctx-loan-receipt", CONTEXT_DIAGRAM, "p0", "ee-member", "ds-loan-receipt"),
  flow("f-ctx-book-details", CONTEXT_DIAGRAM, "ee-librarian", "p0", "ds-book-details"),
  flow("f-ctx-overdue-report", CONTEXT_DIAGRAM, "p0", "ee-librarian", "ds-overdue-report"),

  expand(
    "p0",
    "d-l0",
    {
      "f-ctx-loan-request": "f-l0-loan-request",
      "f-ctx-loan-receipt": "f-l0-loan-receipt",
      "f-ctx-book-details": "f-l0-book-details",
      "f-ctx-overdue-report": "f-l0-overdue-report",
    },
    ["ee-member", "ee-librarian"],
  ),
  ...processNode("p1", "Lend Book", "d-l0"),
  ...processNode("p2", "Maintain Catalog", "d-l0"),
  ...processNode("p3", "Report Overdue Loans", "d-l0"),
  ...store("st-d1", "Books", "d-l0"),
  ...store("st-d2", "Loans", "d-l0"),
  attach("f-l0-loan-request", "target", "p1"),
  attach("f-l0-loan-receipt", "source", "p1"),
  attach("f-l0-book-details", "target", "p2"),
  attach("f-l0-overdue-report", "source", "p3"),
  flow("f-l0-d1-p1", "d-l0", "st-d1", "p1", "ds-book-record"),
  flow("f-l0-p1-d2", "d-l0", "p1", "st-d2", "ds-loan-record"),
  flow("f-l0-p2-d1", "d-l0", "p2", "st-d1", "ds-book-record"),
  flow("f-l0-d2-p3", "d-l0", "st-d2", "p3", "ds-loan-record"),
];

export const caseA: Case = {
  id: "A",
  title: "Library loans: a clean, balanced two-level model",
  commands: caseACommands,
  findings: [],
};
