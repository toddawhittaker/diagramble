// Case B, clinic appointments (docs/SPEC.md section 6.2): a parent flow balances with two
// child flows that carry its parts.
import type { Command } from "@diagramble/model";
import {
  attach, dataWithElement, element, entity, expand, flow, processNode, startProject,
  store, structureOf, CONTEXT_DIAGRAM,
} from "./commands.ts";
import {
  crossesOnlyOnChild, definitionUnused, inputMissing, processFault, structureWithoutParts, type Case,
} from "./expected.ts";

const caseBBase: Command[] = [
  ...startProject("Clinic System"),
  ...entity("ee-client", "Client", CONTEXT_DIAGRAM),
  ...entity("ee-veterinarian", "Veterinarian", CONTEXT_DIAGRAM),

  // The dictionary: a request made of two structures, which are made of elements.
  ...element("el-client-name", "Client Name"),
  ...element("el-phone", "Phone"),
  ...element("el-pet-name", "Pet Name"),
  ...element("el-preferred-date", "Preferred Date"),
  ...element("el-reason-for-visit", "Reason for Visit"),
  ...structureOf("ds-client-details", "Client Details", ["el-client-name", "el-phone"]),
  ...structureOf("ds-visit-details", "Visit Details", ["el-pet-name", "el-preferred-date", "el-reason-for-visit"]),
  ...structureOf("ds-appointment-request", "Appointment Request", ["ds-client-details", "ds-visit-details"]),
  ...dataWithElement("ds-appointment-confirmation", "Appointment Confirmation", "el-confirmation-number", "Confirmation Number"),
  ...dataWithElement("ds-visit-notes", "Visit Notes", "el-notes-text", "Notes Text"),
  ...dataWithElement("ds-visit-summary", "Visit Summary", "el-summary-text", "Summary Text"),
  ...dataWithElement("ds-daily-schedule", "Daily Schedule", "el-schedule-date", "Schedule Date"),
  ...dataWithElement("ds-appointment-record", "Appointment Record", "el-record-number", "Record Number"),
  ...dataWithElement("ds-available-slot", "Available Slot", "el-slot-time", "Slot Time"),
  ...dataWithElement("ds-booking", "Booking", "el-booking-number", "Booking Number"),

  flow("f-ctx-appointment-request", CONTEXT_DIAGRAM, "ee-client", "p0", "ds-appointment-request"),
  flow("f-ctx-appointment-confirmation", CONTEXT_DIAGRAM, "p0", "ee-client", "ds-appointment-confirmation"),
  flow("f-ctx-visit-notes", CONTEXT_DIAGRAM, "ee-veterinarian", "p0", "ds-visit-notes"),
  flow("f-ctx-visit-summary", CONTEXT_DIAGRAM, "p0", "ee-veterinarian", "ds-visit-summary"),
  flow("f-ctx-daily-schedule", CONTEXT_DIAGRAM, "p0", "ee-veterinarian", "ds-daily-schedule"),

  // Level 0.
  expand(
    "p0",
    "d-l0",
    {
      "f-ctx-appointment-request": "f-l0-appointment-request",
      "f-ctx-appointment-confirmation": "f-l0-appointment-confirmation",
      "f-ctx-visit-notes": "f-l0-visit-notes",
      "f-ctx-visit-summary": "f-l0-visit-summary",
      "f-ctx-daily-schedule": "f-l0-daily-schedule",
    },
    ["ee-client", "ee-veterinarian"],
  ),
  ...processNode("p1", "Schedule Appointment", "d-l0"),
  ...processNode("p2", "Record Visit", "d-l0"),
  ...processNode("p3", "Produce Daily Schedule", "d-l0"),
  ...store("st-d1", "Appointments", "d-l0"),
  attach("f-l0-appointment-request", "target", "p1"),
  attach("f-l0-appointment-confirmation", "source", "p1"),
  attach("f-l0-visit-notes", "target", "p2"),
  attach("f-l0-visit-summary", "source", "p2"),
  attach("f-l0-daily-schedule", "source", "p3"),
  flow("f-l0-p1-d1", "d-l0", "p1", "st-d1", "ds-appointment-record"),
  flow("f-l0-d1-p2", "d-l0", "st-d1", "p2", "ds-appointment-record"),
  flow("f-l0-d1-p3", "d-l0", "st-d1", "p3", "ds-appointment-record"),

  // The child diagram of process 1. Its inherited request flow is narrowed to the visit
  // details, and a second flow carries the client details.
  expand(
    "p1",
    "d-p1",
    {
      "f-l0-appointment-request": "f-p1-visit-details",
      "f-l0-appointment-confirmation": "f-p1-appointment-confirmation",
      "f-l0-p1-d1": "f-p1-appointment-record",
    },
    ["ee-client", "st-d1"],
  ),
  ...processNode("p11", "Check Availability", "d-p1"),
  ...processNode("p12", "Book Slot", "d-p1"),
  ...processNode("p13", "Send Confirmation", "d-p1"),
  attach("f-p1-visit-details", "target", "p11"),
  { type: "setFlowData", args: { flowId: "f-p1-visit-details", dataId: "ds-visit-details" } },
  attach("f-p1-appointment-record", "source", "p12"),
  attach("f-p1-appointment-confirmation", "source", "p13"),
  flow("f-p1-client-details", "d-p1", "ee-client", "p12", "ds-client-details"),
  flow("f-p1-p11-p12", "d-p1", "p11", "p12", "ds-available-slot"),
  flow("f-p1-p12-p13", "d-p1", "p12", "p13", "ds-booking"),
];

const REQUEST = "Appointment Request";
const SCHEDULE = "Schedule Appointment";

export const caseB: Case[] = [
  { id: "B1", title: "Clinic appointments: balanced through the dictionary", commands: caseBBase, findings: [] },
  {
    id: "B2",
    title: "Delete the flow carrying Visit Details",
    commands: [...caseBBase, { type: "deleteElement", args: { elementId: "f-p1-visit-details" } }],
    findings: [
      processFault("DFD-03", "p11", "Check Availability", "d-p1"),
      inputMissing("p1", "ds-appointment-request", REQUEST, SCHEDULE, ["ds-visit-details"], ["Visit Details"], "d-p1"),
    ],
  },
  {
    id: "B3",
    title: "The Client Details flow carries a new structure, Booking Info",
    commands: [
      ...caseBBase,
      ...element("el-booking-code", "Booking Code"),
      ...structureOf("ds-booking-info", "Booking Info", ["el-booking-code"]),
      { type: "setFlowData", args: { flowId: "f-p1-client-details", dataId: "ds-booking-info" } },
    ],
    findings: [
      inputMissing("p1", "ds-appointment-request", REQUEST, SCHEDULE, ["ds-client-details"], ["Client Details"], "d-p1"),
      crossesOnlyOnChild("p1", "ds-booking-info", "Booking Info", SCHEDULE, "d-p1", "enters"),
    ],
  },
  {
    id: "B4",
    title: "Rename Appointment Request to Booking Request",
    commands: [...caseBBase, { type: "rename", args: { elementId: "ds-appointment-request", name: "Booking Request" } }],
    findings: [],
  },
  {
    id: "B5",
    title: "Remove all components from Visit Details",
    commands: [...caseBBase, { type: "setComposition", args: { structureId: "ds-visit-details", components: [] } }],
    findings: [
      structureWithoutParts("ds-visit-details", "Visit Details"),
      definitionUnused("el-pet-name", "Pet Name", "data element"),
      definitionUnused("el-preferred-date", "Preferred Date", "data element"),
      definitionUnused("el-reason-for-visit", "Reason for Visit", "data element"),
    ],
  },
];
