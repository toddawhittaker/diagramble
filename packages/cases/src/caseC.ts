// Case C, course registration (docs/SPEC.md section 6.3): a correct two-level model, and
// seventeen variants that each add one seeded error.
import type { Command } from "@diagramble/model";
import {
  attach, dataWithElement, entity, expand, flow, processNode, startProject, store, structureOf,
  CONTEXT_DIAGRAM,
} from "./commands.ts";
import {
  entityWithoutFlows, flowAvoidsProcess, fewProcesses, processFault, processWithoutDescription,
  sameNamedStores, sendsOutUnchanged, storeOneWay, storeOnContext, structureInCycle, unnamedProcess,
  crossesOnlyOnChild, type Case,
} from "./expected.ts";

const caseCBase: Command[] = [
  ...startProject("Registration System"),
  ...entity("ee-student", "Student", CONTEXT_DIAGRAM),
  ...entity("ee-registrar", "Registrar", CONTEXT_DIAGRAM),
  ...dataWithElement("ds-enrollment-request", "Enrollment Request", "el-requested-term", "Requested Term"),
  ...dataWithElement("ds-enrollment-confirmation", "Enrollment Confirmation", "el-confirmation-number", "Confirmation Number"),
  ...dataWithElement("ds-course-details", "Course Details", "el-course-title", "Course Title"),
  ...dataWithElement("ds-class-list", "Class List", "el-roster-date", "Roster Date"),
  ...dataWithElement("ds-course-record", "Course Record", "el-course-code", "Course Code"),
  ...dataWithElement("ds-enrollment-record", "Enrollment Record", "el-enrollment-date", "Enrollment Date"),
  flow("f-ctx-enrollment-request", CONTEXT_DIAGRAM, "ee-student", "p0", "ds-enrollment-request"),
  flow("f-ctx-enrollment-confirmation", CONTEXT_DIAGRAM, "p0", "ee-student", "ds-enrollment-confirmation"),
  flow("f-ctx-course-details", CONTEXT_DIAGRAM, "ee-registrar", "p0", "ds-course-details"),
  flow("f-ctx-class-list", CONTEXT_DIAGRAM, "p0", "ee-registrar", "ds-class-list"),

  expand(
    "p0",
    "d-l0",
    {
      "f-ctx-enrollment-request": "f-l0-enrollment-request",
      "f-ctx-enrollment-confirmation": "f-l0-enrollment-confirmation",
      "f-ctx-course-details": "f-l0-course-details",
      "f-ctx-class-list": "f-l0-class-list",
    },
    ["ee-student", "ee-registrar"],
  ),
  ...processNode("p1", "Enroll Student", "d-l0"),
  ...processNode("p2", "Maintain Courses", "d-l0"),
  ...processNode("p3", "Produce Class List", "d-l0"),
  ...store("st-d1", "Courses", "d-l0"),
  ...store("st-d2", "Enrollments", "d-l0"),
  attach("f-l0-enrollment-request", "target", "p1"),
  attach("f-l0-enrollment-confirmation", "source", "p1"),
  attach("f-l0-course-details", "target", "p2"),
  attach("f-l0-class-list", "source", "p3"),
  flow("f-l0-d1-p1", "d-l0", "st-d1", "p1", "ds-course-record"),
  flow("f-l0-p1-d2", "d-l0", "p1", "st-d2", "ds-enrollment-record"),
  flow("f-l0-p2-d1", "d-l0", "p2", "st-d1", "ds-course-record"),
  flow("f-l0-d2-p3", "d-l0", "st-d2", "p3", "ds-enrollment-record"),
];

const deleteFlow = (elementId: string): Command => ({ type: "deleteElement", args: { elementId } });
const rename = (elementId: string, name: string): Command => ({ type: "rename", args: { elementId, name } });

// The four flows that touch process 1 on level 0, and the new flow on its child diagram for each.
const process1Flows: Record<string, string> = {
  "f-l0-enrollment-request": "f-p1-enrollment-request",
  "f-l0-enrollment-confirmation": "f-p1-enrollment-confirmation",
  "f-l0-d1-p1": "f-p1-course-record",
  "f-l0-p1-d2": "f-p1-enrollment-record",
};
const process1Placed = ["ee-student", "st-d1", "st-d2"];

const variant = (id: string, title: string, extra: Command[], findings: Case["findings"]): Case => ({
  id, title, commands: [...caseCBase, ...extra], findings,
});

const COURSES = "Courses";
const COURSE_DETAILS = "Course Details";

export const caseC: Case[] = [
  variant("C0", "The unchanged model", [], []),
  variant(
    "C1",
    "A flow from Student to Registrar on the context diagram, carrying Course Details",
    [flow("f-ctx-student-registrar", CONTEXT_DIAGRAM, "ee-student", "ee-registrar", "ds-course-details")],
    [flowAvoidsProcess("f-ctx-student-registrar", CONTEXT_DIAGRAM, COURSE_DETAILS)],
  ),
  variant(
    "C2",
    "A flow from D1 to D2 on level 0, carrying Course Record",
    [flow("f-l0-d1-d2", "d-l0", "st-d1", "st-d2", "ds-course-record")],
    [flowAvoidsProcess("f-l0-d1-d2", "d-l0", "Course Record")],
  ),
  variant(
    "C3",
    "Every flow into process 3 removed",
    [deleteFlow("f-l0-d2-p3")],
    [
      processFault("DFD-03", "p3", "Produce Class List", "d-l0"),
      storeOneWay("st-d2", "Enrollments", "written"),
    ],
  ),
  variant(
    "C4",
    "Every flow out of process 2 removed",
    [deleteFlow("f-l0-p2-d1")],
    [
      processFault("DFD-04", "p2", "Maintain Courses", "d-l0"),
      storeOneWay("st-d1", COURSES, "read"),
    ],
  ),
  variant("C5", "The name of process 1 cleared", [rename("p1", "")], [unnamedProcess("p1", "d-l0")]),
  variant(
    "C6",
    "D2 renamed to courses",
    [rename("st-d2", "courses")],
    [sameNamedStores("st-d1", "st-d2", COURSES)],
  ),
  variant(
    "C7",
    "A process named Archive Enrollments with no flows",
    processNode("p4", "Archive Enrollments", "d-l0"),
    [processFault("DFD-07", "p4", "Archive Enrollments", "d-l0")],
  ),
  variant(
    "C8",
    "An external entity Bursar on level 0 with no flows",
    entity("ee-bursar", "Bursar", "d-l0"),
    [entityWithoutFlows("ee-bursar", "Bursar")],
  ),
  variant(
    "C9",
    "D1 placed on the context diagram",
    [{ type: "placeExisting", args: { occurrenceId: "o-st-d1-ctx", elementId: "st-d1", diagramId: CONTEXT_DIAGRAM, x: 0, y: 0, width: 120, height: 80 } }],
    [
      storeOnContext("st-d1", COURSES, CONTEXT_DIAGRAM),
      // One finding for the flow into process 1 and one for the flow out of process 2.
      crossesOnlyOnChild("p0", "ds-course-record", "Course Record", "Registration System", "d-l0", "enters"),
      crossesOnlyOnChild("p0", "ds-course-record", "Course Record", "Registration System", "d-l0", "leaves"),
    ],
  ),
  variant(
    "C10",
    "Process 1 expanded, with one child process and no flows on it",
    [expand("p1", "d-p1", process1Flows, process1Placed), ...processNode("p11", "Check Prerequisites", "d-p1")],
    [
      flowAvoidsProcess("f-p1-course-record", "d-p1", "Course Record"),
      flowAvoidsProcess("f-p1-enrollment-confirmation", "d-p1", "Enrollment Confirmation"),
      flowAvoidsProcess("f-p1-enrollment-record", "d-p1", "Enrollment Record"),
      flowAvoidsProcess("f-p1-enrollment-request", "d-p1", "Enrollment Request"),
      processFault("DFD-07", "p11", "Check Prerequisites", "d-p1"),
      fewProcesses("d-p1", 1),
    ],
  ),
  variant(
    "C11",
    "Course Record and Course Section each contain the other",
    [
      ...structureOf("ds-course-section", "Course Section", ["ds-course-record"]),
      {
        type: "setComposition",
        args: {
          structureId: "ds-course-record",
          components: [
            { dataId: "el-course-code", occurs: "once", limit: null },
            { dataId: "ds-course-section", occurs: "once", limit: null },
          ],
        },
      },
    ],
    [structureInCycle("ds-course-record", "Course Record"), structureInCycle("ds-course-section", "Course Section")],
  ),
  variant(
    "C12",
    "The description of process 2 cleared",
    [{ type: "describe", args: { elementId: "p2", description: "" } }],
    [processWithoutDescription("p2", "Maintain Courses", "d-l0")],
  ),
  variant(
    "C13",
    "Process 3 renamed to Produce and Send Class List",
    [rename("p3", "Produce and Send Class List")],
    [processFault("DFD-14", "p3", "Produce and Send Class List", "d-l0")],
  ),
  variant(
    "C14",
    "The flow from process 2 to D1 carries Course Details",
    [{ type: "setFlowData", args: { flowId: "f-l0-p2-d1", dataId: "ds-course-details" } }],
    [sendsOutUnchanged("p2", "ds-course-details", "Maintain Courses", COURSE_DETAILS, "d-l0")],
  ),
  variant(
    "C15",
    "Every flow into process 3 removed, then a control flow End of Term into it",
    [
      deleteFlow("f-l0-d2-p3"),
      { type: "addControlFlow", args: { id: "c-l0-end-of-term", routeId: "r-c-l0-end-of-term", diagramId: "d-l0", targetId: "p3", name: "End of Term" } },
    ],
    [storeOneWay("st-d2", "Enrollments", "written")],
  ),
  variant(
    "C16",
    "A flow from process 1 to process 3, then process 1 expanded",
    [
      flow("f-l0-p1-p3", "d-l0", "p1", "p3", "ds-enrollment-record"),
      expand("p1", "d-p1", { ...process1Flows, "f-l0-p1-p3": "f-p1-enrollment-record-p3" }, process1Placed),
    ],
    [
      flowAvoidsProcess("f-p1-course-record", "d-p1", "Course Record"),
      flowAvoidsProcess("f-p1-enrollment-confirmation", "d-p1", "Enrollment Confirmation"),
      flowAvoidsProcess("f-p1-enrollment-record", "d-p1", "Enrollment Record"),
      flowAvoidsProcess("f-p1-enrollment-record-p3", "d-p1", "Enrollment Record"),
      flowAvoidsProcess("f-p1-enrollment-request", "d-p1", "Enrollment Request"),
      fewProcesses("d-p1", 0),
    ],
  ),
  variant(
    "C17",
    "Process 3 numbered 5",
    [{ type: "setProcessNumber", args: { processId: "p3", ordinal: 5 } }],
    [],
  ),
];
