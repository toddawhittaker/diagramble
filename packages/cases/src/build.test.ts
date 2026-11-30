// The cases of docs/SPEC.md section 6 build without refusal, match the spec's tables, and
// carry well-formed expected findings. The rules themselves are checked elsewhere.
import {
  elementById, findViolations, flowsTouching, isOffDiagramProcess, occurrencesOn, processNumber, storeLabel,
  type Element, type ProjectDocument,
} from "@diagramble/model";
import { describe, expect, test } from "vitest";
import { buildCase, cases, type Case } from "./index.ts";

const IDS = [
  "A", "B1", "B2", "B3", "B4", "B5", "C0",
  ...Array.from({ length: 17 }, (_, i) => `C${i + 1}`),
];
const caseById = (id: string): Case => {
  const found = cases.find((c) => c.id === id);
  if (found === undefined) throw new Error(`No case ${id}`);
  return found;
};
const built = new Map(cases.map((c) => [c.id, buildCase(c)]));
const docOf = (id: string): ProjectDocument => built.get(id) as ProjectDocument;

function label(doc: ProjectDocument, id: string | null): string {
  if (id === null) return "(open)";
  const element = elementById(doc, id) as Element;
  if (element.kind === "process") return processNumber(doc, id);
  if (element.kind === "dataStore") return storeLabel(doc, id);
  return element.name;
}

/** The data flows on a diagram as "from>to:data", the way the tables of section 6 read, sorted. */
function flowTable(doc: ProjectDocument, diagramId: string): string[] {
  return Object.values(doc.elements)
    .filter((e) => e.kind === "dataFlow" && e.diagramId === diagramId)
    .map((f) => {
      if (f.kind !== "dataFlow") throw new Error("unreachable");
      return `${label(doc, f.sourceId)}>${label(doc, f.targetId)}:${elementById(doc, f.dataId)?.name}`;
    })
    .sort();
}

/** The processes and stores a diagram shows, as "number name", and its entities by name. */
function shown(doc: ProjectDocument, diagramId: string): string[] {
  return occurrencesOn(doc, diagramId)
    .map((o) => `${label(doc, o.elementId)} ${elementById(doc, o.elementId)?.name}`)
    .sort();
}

const sorted = (rows: string[]) => [...rows].sort();

describe("the list of cases (SPEC.md section 6)", () => {
  test("holds case A, B1 to B5 and the unchanged case C with C1 to C17, once each", () => {
    expect(cases.map((c) => c.id)).toEqual(IDS);
  });

  test("every case builds from the empty document with no refusal and breaks no invariant", () => {
    for (const testCase of cases) {
      expect(findViolations(docOf(testCase.id)), testCase.id).toEqual([]);
    }
  });

  test("buildCase names the case and command when a command is refused", () => {
    const bad: Case = { id: "X", title: "bad", commands: [{ type: "addProcess", args: {} }], findings: [] };
    expect(() => buildCase(bad)).toThrow(/Case X, command 0 \(addProcess\) was refused/);
  });

  test("every variant is its base followed by the changes, so the base is never edited", () => {
    const b1 = caseById("B1").commands;
    for (const id of ["B2", "B3", "B4", "B5"]) expect(caseById(id).commands.slice(0, b1.length), id).toEqual(b1);
    const c0 = caseById("C0").commands;
    for (let n = 1; n <= 17; n++) expect(caseById(`C${n}`).commands.slice(0, c0.length), `C${n}`).toEqual(c0);
  });
});

describe("the models match the tables of SPEC.md 6.1 to 6.3", () => {
  test("case A, library loans", () => {
    const doc = docOf("A");
    expect(flowTable(doc, "d-ctx")).toEqual(sorted([
      "Member>0:Loan Request", "0>Member:Loan Receipt", "Librarian>0:Book Details", "0>Librarian:Overdue Report",
    ]));
    expect(shown(doc, "d-l0")).toEqual(sorted([
      "1 Lend Book", "2 Maintain Catalog", "3 Report Overdue Loans", "D1 Books", "D2 Loans", "Member Member", "Librarian Librarian",
    ]));
    expect(flowTable(doc, "d-l0")).toEqual(sorted([
      "Member>1:Loan Request", "1>Member:Loan Receipt", "D1>1:Book Record", "1>D2:Loan Record",
      "Librarian>2:Book Details", "2>D1:Book Record", "D2>3:Loan Record", "3>Librarian:Overdue Report",
    ]));
  });

  test("case B, clinic appointments: dictionary, three diagrams", () => {
    const doc = docOf("B1");
    const parts = (id: string) => (elementById(doc, id) as Extract<Element, { kind: "dataStructure" }>).components.map((c) => elementById(doc, c.dataId)?.name);
    expect(parts("ds-appointment-request")).toEqual(["Client Details", "Visit Details"]);
    expect(parts("ds-client-details")).toEqual(["Client Name", "Phone"]);
    expect(parts("ds-visit-details")).toEqual(["Pet Name", "Preferred Date", "Reason for Visit"]);
    expect(parts("ds-booking")).toEqual(["Booking Number"]);
    expect(flowTable(doc, "d-ctx")).toEqual(sorted([
      "Client>0:Appointment Request", "0>Client:Appointment Confirmation", "Veterinarian>0:Visit Notes",
      "0>Veterinarian:Visit Summary", "0>Veterinarian:Daily Schedule",
    ]));
    expect(shown(doc, "d-l0")).toEqual(sorted([
      "1 Schedule Appointment", "2 Record Visit", "3 Produce Daily Schedule", "D1 Appointments", "Client Client", "Veterinarian Veterinarian",
    ]));
    expect(flowTable(doc, "d-l0")).toEqual(sorted([
      "Client>1:Appointment Request", "1>Client:Appointment Confirmation", "1>D1:Appointment Record",
      "D1>2:Appointment Record", "Veterinarian>2:Visit Notes", "2>Veterinarian:Visit Summary",
      "D1>3:Appointment Record", "3>Veterinarian:Daily Schedule",
    ]));
    expect(shown(doc, "d-p1")).toEqual(sorted([
      "1.1 Check Availability", "1.2 Book Slot", "1.3 Send Confirmation", "D1 Appointments", "Client Client",
    ]));
    expect(flowTable(doc, "d-p1")).toEqual(sorted([
      "Client>1.1:Visit Details", "Client>1.2:Client Details", "1.1>1.2:Available Slot",
      "1.2>D1:Appointment Record", "1.2>1.3:Booking", "1.3>Client:Appointment Confirmation",
    ]));
  });

  test("case C, course registration", () => {
    const doc = docOf("C0");
    expect(flowTable(doc, "d-ctx")).toEqual(sorted([
      "Student>0:Enrollment Request", "0>Student:Enrollment Confirmation", "Registrar>0:Course Details", "0>Registrar:Class List",
    ]));
    expect(shown(doc, "d-l0")).toEqual(sorted([
      "1 Enroll Student", "2 Maintain Courses", "3 Produce Class List", "D1 Courses", "D2 Enrollments", "Student Student", "Registrar Registrar",
    ]));
    expect(flowTable(doc, "d-l0")).toEqual(sorted([
      "Student>1:Enrollment Request", "1>Student:Enrollment Confirmation", "D1>1:Course Record", "1>D2:Enrollment Record",
      "Registrar>2:Course Details", "2>D1:Course Record", "D2>3:Enrollment Record", "3>Registrar:Class List",
    ]));
  });

  test("every data structure that is not B's dictionary has one element of its own, named differently", () => {
    for (const id of ["A", "C0"]) {
      const doc = docOf(id);
      for (const e of Object.values(doc.elements)) {
        if (e.kind !== "dataStructure") continue;
        expect(e.components, `${id} ${e.name}`).toHaveLength(1);
        const part = elementById(doc, (e.components[0] as { dataId: string }).dataId);
        expect(part?.kind).toBe("dataElement");
        expect(part?.name).not.toBe(e.name);
      }
    }
  });
});

describe("each variant makes the change SPEC.md section 6 describes", () => {
  const dataFlows = (doc: ProjectDocument, diagramId: string) =>
    Object.values(doc.elements).flatMap((e) => (e.kind === "dataFlow" && e.diagramId === diagramId ? [e] : []));

  test("B2 has no flow carrying Visit Details; B3 carries Booking Info on the client flow; B4 relabels the parent flow; B5 empties Visit Details", () => {
    expect(dataFlows(docOf("B2"), "d-p1").some((f) => f.dataId === "ds-visit-details")).toBe(false);
    expect(dataFlows(docOf("B3"), "d-p1").find((f) => f.id === "f-p1-client-details")?.dataId).toBe("ds-booking-info");
    expect(elementById(docOf("B4"), "ds-appointment-request")?.name).toBe("Booking Request");
    expect(elementById(docOf("B5"), "ds-visit-details")).toMatchObject({ components: [] });
  });

  test("C1, C2 add a flow between two outside things; C3, C4, C15 take flows away; C15 adds a control flow", () => {
    expect(flowTable(docOf("C1"), "d-ctx")).toContain("Student>Registrar:Course Details");
    expect(flowTable(docOf("C2"), "d-l0")).toContain("D1>D2:Course Record");
    const into = (id: string, to: string) => flowsTouching(docOf(id), to).filter((f) => f.kind === "dataFlow" && f.targetId === to);
    const out = (id: string, from: string) => flowsTouching(docOf(id), from).filter((f) => f.kind === "dataFlow" && f.sourceId === from);
    expect(into("C3", "p3")).toHaveLength(0);
    expect(out("C4", "p2")).toHaveLength(0);
    expect(into("C15", "p3")).toHaveLength(0);
    expect(flowsTouching(docOf("C15"), "p3").filter((f) => f.targetId === "p3").map((f) => [f.kind, f.name])).toEqual([["controlFlow", "End of Term"]]);
  });

  test("C5 to C8, C12, C13 change one name, description or element", () => {
    expect(elementById(docOf("C5"), "p1")?.name).toBe("");
    expect(elementById(docOf("C6"), "st-d2")?.name).toBe("courses");
    expect(elementById(docOf("C7"), "p4")).toMatchObject({ name: "Archive Enrollments" });
    expect(flowsTouching(docOf("C7"), "p4")).toHaveLength(0);
    expect(flowsTouching(docOf("C8"), "ee-bursar")).toHaveLength(0);
    expect(shown(docOf("C8"), "d-l0")).toContain("Bursar Bursar");
    expect(elementById(docOf("C12"), "p2")?.description).toBe("");
    expect(elementById(docOf("C13"), "p3")?.name).toBe("Produce and Send Class List");
  });

  test("C9 shows D1 on the context diagram as well as level 0", () => {
    const where = Object.values(docOf("C9").views.occurrences).filter((o) => o.elementId === "st-d1").map((o) => o.diagramId);
    expect(where.sort()).toEqual(["d-ctx", "d-l0"]);
  });

  test("C10 expands process 1 with four unattached flows and one process with no flows", () => {
    const doc = docOf("C10");
    const flows = dataFlows(doc, "d-p1");
    expect(flows).toHaveLength(4);
    expect(flows.every((f) => f.sourceId === null || f.targetId === null)).toBe(true);
    expect(shown(doc, "d-p1").filter((row) => row.startsWith("1."))).toEqual(["1.1 Check Prerequisites"]);
    expect(flowsTouching(doc, "p11")).toHaveLength(0);
  });

  test("C11 makes Course Record and Course Section contain each other and keeps Course Record's own element", () => {
    const doc = docOf("C11");
    const names = (id: string) => (elementById(doc, id) as Extract<Element, { kind: "dataStructure" }>).components.map((c) => elementById(doc, c.dataId)?.name);
    expect(names("ds-course-record")).toEqual(["Course Code", "Course Section"]);
    expect(names("ds-course-section")).toEqual(["Course Record"]);
  });

  test("C14 makes process 2 send out the Course Details it receives", () => {
    const flows = flowsTouching(docOf("C14"), "p2").filter((f) => f.kind === "dataFlow");
    expect(flows.map((f) => (f.kind === "dataFlow" ? f.dataId : null)).sort()).toEqual(["ds-course-details", "ds-course-details"]);
  });

  test("C16 leaves five unattached flows on an empty child diagram, one with an off-diagram end", () => {
    const doc = docOf("C16");
    const flows = dataFlows(doc, "d-p1");
    expect(flows).toHaveLength(5);
    expect(flows.every((f) => f.sourceId === null || f.targetId === null)).toBe(true);
    const toProcess3 = flows.filter((f) => f.sourceId === "p3" || f.targetId === "p3");
    expect(toProcess3).toHaveLength(1);
    expect(isOffDiagramProcess(doc, "d-p1", "p3")).toBe(true);
    expect(occurrencesOn(doc, "d-p1").some((o) => o.elementId === "p3")).toBe(false);
    expect(shown(doc, "d-p1").filter((row) => row.startsWith("1."))).toEqual([]);
  });

  test("C17 shows process 3 as 5", () => {
    expect(processNumber(docOf("C17"), "p3")).toBe("5");
    expect(processNumber(docOf("C0"), "p3")).toBe("3");
  });
});

describe("every element has a description (SPEC.md section 6)", () => {
  test("no process, entity, store or data definition is left without one, except process 2 in C12", () => {
    for (const testCase of cases) {
      const empty = Object.values(docOf(testCase.id).elements)
        .filter((e) => ["process", "externalEntity", "dataStore", "dataStructure", "dataElement"].includes(e.kind))
        .filter((e) => e.description.trim() === "")
        .map((e) => e.id);
      expect(empty, testCase.id).toEqual(testCase.id === "C12" ? ["p2"] : []);
    }
  });
});

describe("the expected findings are well formed (SPEC.md section 5)", () => {
  const ORDER = [
    "DFD-01", "DFD-02", "DFD-03", "DFD-04", "DFD-05", "DFD-06", "DFD-07", "DFD-08", "DFD-09", "DFD-10", "DFD-11",
    "DFD-12", "DFD-13", "DFD-14", "DFD-15", "DD-01", "DD-02", "DD-03", "BAL-01", "BAL-02", "BAL-03", "BAL-04",
  ];
  const SEVERITY: Record<string, string> = {
    "DFD-01": "error", "DFD-02": "error", "DFD-03": "error", "DFD-04": "error", "DFD-05": "error", "DFD-06": "error",
    "DFD-07": "error", "DFD-08": "error", "DFD-09": "warning", "DFD-10": "error", "DFD-11": "warning", "DFD-12": "warning",
    "DFD-13": "warning", "DFD-14": "warning", "DFD-15": "warning", "DD-01": "warning", "DD-02": "error", "DD-03": "warning",
    "BAL-01": "error", "BAL-02": "error", "BAL-03": "warning", "BAL-04": "warning",
  };
  const FIRST_KIND: Record<string, string[]> = {
    "DFD-01": ["process"], "DFD-02": ["dataStore"], "DFD-03": ["process"], "DFD-04": ["process"], "DFD-05": ["dataFlow"],
    "DFD-07": ["process"], "DFD-08": ["externalEntity"], "DFD-09": ["dataStore"], "DFD-10": ["dataStore"], "DFD-11": ["diagram"],
    "DFD-13": ["process"], "DFD-14": ["process"], "DFD-15": ["process"], "DD-01": ["dataStructure"], "DD-02": ["dataStructure"],
    "DD-03": ["dataStructure", "dataElement"], "BAL-01": ["process"], "BAL-03": ["process"],
  };
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

  test("each finding names real elements, a real diagram, its rule's default severity and the right kind first", () => {
    for (const testCase of cases) {
      const doc = docOf(testCase.id);
      for (const finding of testCase.findings) {
        const where = `${testCase.id} ${finding.ruleId}`;
        expect(SEVERITY[finding.ruleId], where).toBe(finding.severity);
        expect(FIRST_KIND[finding.ruleId], where).toContain(elementById(doc, finding.elementIds[0] as string)?.kind);
        for (const id of finding.elementIds) expect(elementById(doc, id), `${where} ${id}`).toBeDefined();
        if (finding.diagramId !== null) expect(elementById(doc, finding.diagramId)?.kind, where).toBe("diagram");
      }
    }
  });

  test("the values repeat the names of the elements they describe", () => {
    for (const testCase of cases) {
      const doc = docOf(testCase.id);
      for (const finding of testCase.findings) {
        const where = `${testCase.id} ${finding.ruleId} ${finding.elementIds.join(",")}`;
        const name = (index: number) => elementById(doc, finding.elementIds[index] as string)?.name;
        const { values } = finding;
        if (finding.ruleId === "DFD-05") {
          const flow = elementById(doc, finding.elementIds[0] as string);
          expect(values.data, where).toBe(flow?.kind === "dataFlow" ? elementById(doc, flow.dataId)?.name : undefined);
        } else if (["BAL-01", "BAL-03"].includes(finding.ruleId)) {
          expect(values.process, where).toBe(name(0));
          expect(values.data, where).toBe(name(1));
          if (finding.ruleId === "BAL-01") {
            expect(values.missing, where).toBe(finding.elementIds.slice(2).map((id) => `"${elementById(doc, id)?.name}"`).join(", "));
          }
        } else if (finding.ruleId === "DFD-15") {
          expect(values.name, where).toBe(name(0));
          expect(values.data, where).toBe(name(1));
        } else if (!["DFD-01", "DFD-11"].includes(finding.ruleId)) {
          expect(values.name, where).toBe(name(0));
        }
        if (finding.ruleId === "DFD-01") expect(name(0), where).toBe("");
        if (finding.ruleId === "DFD-11") expect(typeof values.count, where).toBe("number");
      }
    }
  });

  test("findings are listed in the order the engine sorts them: rule, then diagram (none first), then element ids", () => {
    for (const testCase of cases) {
      const keys = testCase.findings.map((f) => ({
        rule: ORDER.indexOf(f.ruleId),
        diagram: f.diagramId ?? "",
        ids: f.elementIds.join("\u0000"),
        hasDiagram: f.diagramId === null ? 0 : 1,
      }));
      for (const key of keys) expect(key.rule, testCase.id).toBeGreaterThanOrEqual(0);
      for (let i = 1; i < keys.length; i++) {
        const a = keys[i - 1] as (typeof keys)[number];
        const b = keys[i] as (typeof keys)[number];
        const order = a.rule - b.rule || a.hasDiagram - b.hasDiagram || compare(a.diagram, b.diagram) || compare(a.ids, b.ids);
        expect(order, `${testCase.id} finding ${i}`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("the spec's counts: B has 2, 2, 0, 4 findings; C has one finding for most variants", () => {
    const counts = Object.fromEntries(cases.map((c) => [c.id, c.findings.length]));
    expect(counts).toEqual({
      A: 0, B1: 0, B2: 2, B3: 2, B4: 0, B5: 4,
      C0: 0, C1: 1, C2: 1, C3: 2, C4: 2, C5: 1, C6: 1, C7: 1, C8: 1, C9: 3, C10: 6, C11: 2, C12: 1, C13: 1, C14: 1, C15: 1, C16: 6, C17: 0,
    });
  });
});
