// The whole-project findings list (docs/SPEC.md sections 2 and 5.1): every finding the
// rules report, each with its message, reason and fix, and a sentence when there are none.
import type { Command } from "@diagramble/model";
import { describeFinding, getFindings } from "@diagramble/rules";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expandCommand } from "../store/expand.ts";
import { dispatch, store } from "../store/store.ts";
import { FindingsList } from "./FindingsList.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  while (store.getSession().undo.length > 0) dispatch({ type: "undo" });
});

function run(command: Command): void {
  const result = dispatch(command);
  if (!result.ok) throw new Error(`${command.type} was refused: ${result.message}`);
}

function element(id: string, name: string, description: string): Command[] {
  return [
    { type: "defineData", args: { id, dataKind: "element", name } },
    { type: "describe", args: { elementId: id, description } },
    { type: "setDataElement", args: { elementId: id, dataType: "text", allowedValues: [] } },
  ];
}

/** A pet-grooming shop's context diagram with nothing for the rules to report. */
function cleanShop(): { context: string; process0: string } {
  const doc = store.getSession().doc;
  const context = doc.settings.topDiagramId as string;
  const process0 = Object.values(doc.elements).find((e) => e.kind === "process")?.id as string;
  const commands: Command[] = [
    { type: "rename", args: { elementId: process0, name: "Grooming Shop" } },
    { type: "describe", args: { elementId: process0, description: "Books visits and grooms pets." } },
    { type: "addExternalEntity", args: { id: "owner", occurrenceId: "owner-c", diagramId: context, name: "Owner", x: -300, y: 0, width: 120, height: 90 } },
    { type: "describe", args: { elementId: "owner", description: "A person who brings a pet in." } },
    ...element("visit-date", "Visit Date", "The day the owner asks for."),
    ...element("amount-due", "Amount Due", "What the visit costs."),
    { type: "addFlow", args: { id: "f-ask", routeId: "r-ask", diagramId: context, sourceId: "owner", targetId: process0, dataId: "visit-date" } },
    { type: "addFlow", args: { id: "f-bill", routeId: "r-bill", diagramId: context, sourceId: process0, targetId: "owner", dataId: "amount-due" } },
  ];
  for (const command of commands) run(command);
  return { context, process0 };
}

const list = () => host.querySelector("section");
const items = () => [...host.querySelectorAll("section ol > li")];

test("a project with nothing to report shows one quiet sentence and a count of 0", () => {
  cleanShop();
  expect(getFindings(store.getSession().doc)).toEqual([]);
  act(() => root.render(<FindingsList />));

  expect(list()?.querySelector("h2")?.textContent).toBe("Findings 0");
  expect(items()).toHaveLength(0);
  expect(host.querySelector("ol")).toBeNull();
  expect(list()?.querySelector("p")?.textContent).toBe("No findings. The project passes every rule.");
});

test("a balancing problem shows its message, reason and fix, and the count matches the list", () => {
  const { context, process0 } = cleanShop();
  let n = 0;
  run(expandCommand(store.getSession().doc, process0, () => `x${(n += 1)}`));
  // Pet Name enters process 0 on the context diagram, but not level 0: BAL-01 (SPEC.md section 5.5).
  for (const command of element("pet-name", "Pet Name", "What the pet is called.")) run(command);
  run({ type: "addFlow", args: { id: "f-pet", routeId: "r-pet", diagramId: context, sourceId: "owner", targetId: process0, dataId: "pet-name" } });

  act(() => root.render(<FindingsList />));

  const findings = getFindings(store.getSession().doc);
  const balancing = findings.find((f) => f.ruleId === "BAL-01");
  expect(balancing).toBeDefined();
  const { message, reason, fix } = describeFinding(balancing!);
  expect(message).toContain('"Pet Name" enters "Grooming Shop"');

  const row = items().find((li) => li.textContent?.includes(message));
  expect(row).toBeDefined();
  expect(row?.textContent).toContain(reason);
  expect(row?.textContent).toContain(fix);
  expect(row?.textContent).toContain("BAL-01");
  expect(row?.textContent).toContain("Error");

  expect(items()).toHaveLength(findings.length);
  expect(list()?.querySelector("h2")?.textContent).toBe(`Findings ${findings.length}`);
});

test("the list follows the document: fixing the last problem shows the empty sentence", () => {
  cleanShop();
  run({ type: "describe", args: { elementId: "owner", description: "" } });
  act(() => root.render(<FindingsList />));
  expect(items()).toHaveLength(1);
  expect(items()[0]?.textContent).toContain('"Owner" has no description.');
  expect(items()[0]?.textContent).toContain("Warning");

  act(() => {
    dispatch({ type: "undo" });
  });
  expect(items()).toHaveLength(0);
  expect(list()?.querySelector("h2")?.textContent).toBe("Findings 0");
});

test("the region is named by its heading and is not a live region", () => {
  act(() => root.render(<FindingsList />));
  const section = list();
  const heading = section?.querySelector("h2");
  expect(heading?.id).not.toBe("");
  expect(section?.getAttribute("aria-labelledby")).toBe(heading?.id);
  expect(host.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
});
