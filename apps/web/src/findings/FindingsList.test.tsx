// The whole-project findings list (docs/SPEC.md sections 2 and 5.1): every finding the
// rules report, each with its message, reason and fix, and a sentence when there are none.
import type { Command } from "@diagramble/model";
import { describeFinding, getFindings } from "@diagramble/rules";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { expandCommand } from "../store/expand.ts";
import { dispatch, store } from "../store/store.ts";
import "../theme/theme.css";
import { FindingsList } from "./FindingsList.tsx";
import { DEFAULT_PREFS, heightBounds, widthBounds } from "./panel.ts";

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
  vi.restoreAllMocks();
  localStorage.removeItem("diagramble.findings-panel");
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

const list = () => host.querySelector("aside");
const items = () => [...host.querySelectorAll("aside ol > li")];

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

test("the panel is one complementary region named by its heading, and is not a live region", async () => {
  act(() => root.render(<FindingsList />));
  const aside = list();
  const heading = aside?.querySelector("h2");
  expect(heading?.id).not.toBe("");
  expect(aside?.getAttribute("aria-labelledby")).toBe(heading?.id);
  await expect.element(page.getByRole("complementary", { name: /^Findings \d+$/ })).toBeInTheDocument();
  // No second region inside it.
  expect(host.querySelector("section, [role='region']")).toBeNull();
  expect(host.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
});

// ---- The panel: folding and resizing, kept in this browser ----

const toggle = () => page.getByRole("button", { name: /^Findings \d+$/ });
const edge = () => page.getByRole("separator", { name: "Findings size" });
const body = () => host.querySelector(".findings-body") as HTMLElement;
const stored = () => JSON.parse(localStorage.getItem("diagramble.findings-panel") ?? "null") as unknown;

test("the list scrolls in a focusable element, so a keyboard can scroll it", () => {
  act(() => root.render(<FindingsList />));
  expect(body().tabIndex).toBe(0);
  expect(body().tagName).toBe("DIV");
  expect(getComputedStyle(body()).overflowY).toBe("auto");
});

test("the heading folds the panel to its count and opens it again, and the fold is kept", async () => {
  await page.viewport(1280, 800);
  act(() => root.render(<FindingsList />));
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "true");
  expect(toggle().element().getAttribute("aria-controls")).toBe(body().id);

  await userEvent.click(toggle());
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
  expect(body().hidden).toBe(true);
  await expect.element(edge()).not.toBeInTheDocument();
  // The strip still shows the count beside the word; the frame's tests measure it.
  expect(toggle().element().textContent).toMatch(/^Findings \d+$/);
  expect(list()?.dataset.folded).toBe("true");
  expect(stored()).toMatchObject({ folded: true });

  // A new page in this browser opens folded.
  act(() => root.unmount());
  root = createRoot(host);
  act(() => root.render(<FindingsList />));
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle());
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "true");
  expect(body().hidden).toBe(false);
});

test("beside the main area the edge is a vertical separator: arrows step, Home and End reach the bounds", async () => {
  await page.viewport(1280, 800);
  act(() => root.render(<FindingsList />));
  const bounds = widthBounds(1280);
  const separator = edge();
  await expect.element(separator).toHaveAttribute("aria-orientation", "vertical");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width));
  await expect.element(separator).toHaveAttribute("aria-valuemin", String(bounds.min));
  await expect.element(separator).toHaveAttribute("aria-valuemax", String(bounds.max));
  await expect.element(separator).toHaveAttribute("aria-valuetext", `${DEFAULT_PREFS.width} pixels wide`);
  // The frame sizes the panel from this property; its tests measure the result.
  expect(list()?.style.getPropertyValue("--findings-size")).toBe(`${DEFAULT_PREFS.width}px`);

  (separator.element() as HTMLElement).focus();
  // The edge is on the panel's left, so moving it left widens the panel.
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width + 16));
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width - 16));
  await userEvent.keyboard("{End}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(bounds.max));
  expect(list()?.style.getPropertyValue("--findings-size")).toBe(`${bounds.max}px`);
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(bounds.max));
  await userEvent.keyboard("{Home}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(bounds.min));
  expect(stored()).toMatchObject({ width: bounds.min });
});

test("dragging the edge resizes the panel, within its bounds", async () => {
  await page.viewport(1280, 800);
  act(() => root.render(<FindingsList />));
  const separator = edge().element();
  const pointer = (type: string, x: number) =>
    new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 300, pointerId: 1 });
  act(() => void separator.dispatchEvent(pointer("pointerdown", 900)));
  act(() => void window.dispatchEvent(pointer("pointermove", 860)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width + 40));
  act(() => void window.dispatchEvent(pointer("pointermove", 0)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(widthBounds(1280).max));
  act(() => void window.dispatchEvent(pointer("pointerup", 0)));
  // After the pointer is let go, moving it changes nothing.
  act(() => void window.dispatchEvent(pointer("pointermove", 1200)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(widthBounds(1280).max));
  expect(stored()).toMatchObject({ width: widthBounds(1280).max });
});

// WCAG 2.5.7: a single pointer resizes too. A press on the edge that does not move switches
// between the default size and the largest the window allows.
const press = (type: string, x: number, y = 300) =>
  new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 1 });

test("a click on the edge switches between the default and the largest size", async () => {
  await page.viewport(1280, 800);
  act(() => root.render(<FindingsList />));
  const max = widthBounds(1280).max;
  await userEvent.click(edge());
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(max));
  expect(stored()).toMatchObject({ width: max });
  await userEvent.click(edge());
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width));
  // From any other size, a click gives the largest.
  (edge().element() as HTMLElement).focus();
  await userEvent.keyboard("{Home}");
  const separator = edge().element();
  act(() => void separator.dispatchEvent(press("pointerdown", 900)));
  act(() => void window.dispatchEvent(press("pointerup", 900)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(max));
});

test("a drag is not a click, even one that ends where it began", async () => {
  await page.viewport(1280, 800);
  act(() => root.render(<FindingsList />));
  const separator = edge().element();
  act(() => void separator.dispatchEvent(press("pointerdown", 900)));
  act(() => void window.dispatchEvent(press("pointermove", 860)));
  act(() => void window.dispatchEvent(press("pointerup", 860)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width + 40));
  act(() => void separator.dispatchEvent(press("pointerdown", 900)));
  act(() => void window.dispatchEvent(press("pointermove", 940)));
  act(() => void window.dispatchEvent(press("pointermove", 900)));
  act(() => void window.dispatchEvent(press("pointerup", 900)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.width + 40));
});

test("under the main area a click on the edge switches the height", async () => {
  await page.viewport(768, 800);
  act(() => root.render(<FindingsList />));
  const separator = edge().element();
  act(() => void separator.dispatchEvent(press("pointerdown", 300, 500)));
  act(() => void window.dispatchEvent(press("pointerup", 300, 500)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(heightBounds(800).max));
  await expect.element(edge()).toHaveAttribute("aria-valuetext", `${heightBounds(800).max} pixels tall`);
  act(() => void separator.dispatchEvent(press("pointerdown", 300, 500)));
  act(() => void window.dispatchEvent(press("pointerup", 300, 500)));
  await expect.element(edge()).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.height));
});

test("the edge is a 24-pixel target inside the panel, its line on the panel's edge", async () => {
  for (const [width, beside] of [[1280, true], [768, false]] as const) {
    await page.viewport(width, 800);
    act(() => root.render(<FindingsList />));
    const target = edge().element().getBoundingClientRect();
    const line = getComputedStyle(edge().element(), "::after");
    expect(beside ? target.width : target.height).toBe(24);
    expect(beside ? line.width : line.height).toBe("3px");
    expect(beside ? line.left : line.top).toBe("0px");
    const panel = list()!.getBoundingClientRect();
    expect(beside ? target.left : target.top).toBe(beside ? panel.left : panel.top);
  }
});

test("under the main area the edge is a horizontal separator that sets the height", async () => {
  await page.viewport(768, 800);
  act(() => root.render(<FindingsList />));
  const separator = edge();
  await expect.element(separator).toHaveAttribute("aria-orientation", "horizontal");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.height));
  await expect.element(separator).toHaveAttribute("aria-valuetext", `${DEFAULT_PREFS.height} pixels tall`);
  (separator.element() as HTMLElement).focus();
  await userEvent.keyboard("{ArrowUp}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.height + 16));
  await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowLeft}");
  await expect.element(separator).toHaveAttribute("aria-valuenow", String(DEFAULT_PREFS.height - 16));
  expect(stored()).toMatchObject({ height: DEFAULT_PREFS.height - 16, width: DEFAULT_PREFS.width });
  // The same toggle folds it here too.
  await userEvent.click(toggle());
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
});

test("the panel works when this browser keeps nothing", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  act(() => root.render(<FindingsList />));
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(toggle());
  await expect.element(toggle()).toHaveAttribute("aria-expanded", "false");
});
