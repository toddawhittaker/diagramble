import { occurrencesOn, type ProjectDocument } from "@diagramble/model";
import { useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { SYMBOL_SIZE } from "../store/sizes.ts";
import { CanvasTools } from "./CanvasTools.tsx";
import { SETTLE_MS } from "./settle.ts";
import { shop, type Shop } from "./test-fixture.ts";

function Harness({ store, diagramId, makeId }: { store: Store; diagramId: string; makeId?: () => string }) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  let n = 0;
  return (
    <div style={{ width: 1000, height: 700 }}>
      <CanvasTools
        doc={doc}
        diagramId={diagramId}
        dispatch={store.dispatch}
        makeId={makeId ?? (() => `t${Date.now().toString(36)}${(n += 1)}`)}
        onOpenDiagram={() => {}}
      />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
let world: Shop;

beforeEach(async () => {
  // The default test frame is phone-sized; the drag needs both symbols on screen.
  await page.viewport(1100, 800);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  world = shop();
});

afterEach(() => {
  root.unmount();
  host.remove();
});

const doc = (): ProjectDocument => world.store.getSession().doc;
const undoDepth = () => world.store.getSession().undo.length;
const status = () => page.getByRole("status");
const statusText = () => status().element().textContent ?? "";

async function show(diagramId = world.level0, makeId?: () => string) {
  root.render(<Harness store={world.store} diagramId={diagramId} makeId={makeId} />);
  // React Flow attaches its pointer handling once it has measured the symbols.
  await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBeGreaterThan(0);
}

async function choose(tool: string) {
  await page.getByRole("radio", { name: tool, exact: true }).click();
}

function centre(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** A click on an empty part of the canvas, near its bottom-right corner; returns where, on screen. */
async function clickEmptyCanvas(): Promise<{ x: number; y: number }> {
  const box = (host.querySelector(".react-flow__pane") as HTMLElement).getBoundingClientRect();
  const position = { x: box.width - 120, y: box.height - 90 };
  await page.getByTestId("rf__wrapper").click({ position });
  return { x: box.left + position.x, y: box.top + position.y };
}

function newOccurrence(before: Set<string>) {
  return occurrencesOn(doc(), world.level0).find((o) => !before.has(o.id));
}

/** A mouse drag from the centre of one symbol to the centre of another. */
function drag(from: Locator, to: Locator) {
  const start = centre(from.element());
  const end = centre(to.element());
  const mouse = (type: string, target: EventTarget, at: { x: number; y: number }) =>
    target.dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1,
      clientX: at.x, clientY: at.y,
    }));
  mouse("mousedown", document.elementFromPoint(start.x, start.y) as Element, start);
  for (let step = 1; step <= 8; step += 1) {
    const at = { x: start.x + ((end.x - start.x) * step) / 8, y: start.y + ((end.y - start.y) * step) / 8 };
    mouse("mousemove", document.elementFromPoint(at.x, at.y) ?? document.body, at);
  }
  mouse("mouseup", document.elementFromPoint(end.x, end.y) ?? document.body, end);
}

// BRIEFS section 3: the tools, one chosen at a time, with Move as the single-pointer way
// to move a symbol (WCAG 2.5.7).
test("the strip shows the seven tools with Select chosen, and the Tidy button", async () => {
  await show();
  const tools = page.getByRole("radiogroup", { name: "Tools" });
  await expect.element(tools).toBeVisible();
  for (const name of ["Select", "Move", "Process", "Data store", "External entity", "Data flow", "Control flow"]) {
    await expect.element(tools.getByRole("radio", { name, exact: true })).toBeVisible();
  }
  await expect.element(tools.getByRole("radio", { name: "Select" })).toBeChecked();
  await expect.element(page.getByRole("button", { name: "Tidy this diagram" })).toBeVisible();
});

// WCAG 2.5.7: a symbol moves with two clicks and no drag, as one moveOccurrence (SPEC.md 4.1).
describe("moving with the Move tool", () => {
  test("a click on a symbol, then a click on the canvas, moves it there in one command", async () => {
    await show();
    const before = undoDepth();
    await choose("Move");
    await page.getByRole("group", { name: "Data store D1 Visits" }).click();
    await expect.element(status()).toHaveTextContent("Click where Data store D1 Visits goes. Escape cancels.");
    expect(undoDepth()).toBe(before);
    const clicked = await clickEmptyCanvas();
    expect(undoDepth()).toBe(before + 1);
    expect(world.store.getSession().undo.at(-1)?.command.type).toBe("moveOccurrence");
    const at = centre(host.querySelector('[data-id="visits-o"]') as Element);
    expect(Math.abs(at.x - clicked.x)).toBeLessThan(3);
    expect(Math.abs(at.y - clicked.y)).toBeLessThan(3);
    expect(occurrencesOn(doc(), world.level0).find((o) => o.id === "visits-o")).toMatchObject({ width: 200, height: 56 });
    await expect.element(status()).toHaveTextContent("Moved Data store D1 Visits.");
    await expect.element(page.getByRole("radio", { name: "Select" })).toBeChecked();
  });

  test("a click with the Move tool keeps its prompt and selects nothing", async () => {
    await show();
    await choose("Move");
    const visits = page.getByRole("group", { name: "Data store D1 Visits" });
    await visits.click();
    await expect.element(status()).toHaveTextContent("Click where Data store D1 Visits goes. Escape cancels.");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(statusText()).toBe("Click where Data store D1 Visits goes. Escape cancels.");
    expect(visits.element().classList.contains("selected")).toBe(false);
  });

  test("Escape puts the symbol down where it was and moves nothing", async () => {
    await show();
    const before = undoDepth();
    await choose("Move");
    await page.getByRole("group", { name: "Data store D1 Visits" }).click();
    await userEvent.keyboard("{Escape}");
    await expect.element(status()).toHaveTextContent("Move cancelled; nothing moved.");
    await expect.element(page.getByRole("radio", { name: "Select" })).toBeChecked();
    await clickEmptyCanvas();
    expect(undoDepth()).toBe(before);
  });

  test("a click on the canvas before a symbol says what to click first", async () => {
    await show();
    await choose("Move");
    await clickEmptyCanvas();
    await expect.element(status()).toHaveTextContent("Click the symbol to move first.");
  });
});

// SPEC.md 4.1: a symbol tool and a click open the name dialog; confirming sends one add
// command at the clicked point, at the kind's fixed size.
describe("adding a symbol by click", () => {
  test.each([
    ["Process", "process", "Weigh Pet"],
    ["Data store", "dataStore", "Pets"],
    ["External entity", "externalEntity", "Vet"],
  ] as const)("the %s tool adds one where the canvas is clicked", async (tool, kind, name) => {
    await show();
    const before = undoDepth();
    const shown = new Set(occurrencesOn(doc(), world.level0).map((o) => o.id));
    await choose(tool);
    const clicked = await clickEmptyCanvas();
    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard(name);
    await dialog.getByRole("button", { name: /^Add / }).click();
    expect(undoDepth()).toBe(before + 1);
    const added = newOccurrence(shown);
    expect(doc().elements[added?.elementId ?? ""]).toMatchObject({ kind, name });
    expect({ width: added?.width, height: added?.height }).toEqual(SYMBOL_SIZE[kind]);
    const symbol = host.querySelector(`[data-id="${added?.id}"]`) as Element;
    const at = centre(symbol);
    expect(Math.abs(at.x - clicked.x)).toBeLessThan(3);
    expect(Math.abs(at.y - clicked.y)).toBeLessThan(3);
    await expect.element(status()).toHaveTextContent(`Added the ${tool.toLowerCase()} ${name}.`);
    await expect.element(page.getByRole("radio", { name: "Select" })).toBeChecked();
  });

  test("Escape closes the dialog and sends nothing", async () => {
    await show();
    const before = world.store.getSession();
    await choose("Process");
    await clickEmptyCanvas();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("Half done{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(world.store.getSession()).toBe(before);
  });

  test("the Process tool on the context diagram refuses when chosen, with the model's reason", async () => {
    await show(world.context);
    const before = world.store.getSession();
    await choose("Process");
    await expect.element(status()).toHaveTextContent("The context diagram shows only process 0, so a process cannot be added to it.");
    await expect.element(page.getByRole("radio", { name: "Select" })).toBeChecked();
    await clickEmptyCanvas();
    expect(page.getByRole("dialog").query()).toBeNull();
    expect(world.store.getSession()).toBe(before);
  });

  test("the External entity tool on the context diagram opens its dialog", async () => {
    await show(world.context);
    await choose("External entity");
    await expect.element(page.getByRole("radio", { name: "External entity" })).toBeChecked();
    await clickEmptyCanvas();
    await expect.element(page.getByRole("dialog")).toBeVisible();
  });

  // WCAG 2.4.3: the focus lands somewhere useful when the dialog closes, not on the page.
  test("adding puts the focus on the new symbol", async () => {
    await show();
    const shown = new Set(occurrencesOn(doc(), world.level0).map((o) => o.id));
    await choose("Process");
    await clickEmptyCanvas();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("Weigh Pet{Enter}");
    const added = newOccurrence(shown);
    await expect.poll(() => document.activeElement?.getAttribute("data-id")).toBe(added?.id);
  });

  test("cancelling puts the focus on the tool still chosen", async () => {
    await show();
    await choose("Data store");
    await clickEmptyCanvas();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(page.getByRole("radio", { name: "Data store" })).toHaveFocus();
  });

  // WCAG 3.3.1 and 4.1.3: a refusal shows on the dialog's field, not behind the modal.
  test("a refusal shows on the name field, with the focus back in it", async () => {
    await show(world.level0, () => "book");
    const before = world.store.getSession();
    await choose("Process");
    await clickEmptyCanvas();
    const dialog = page.getByRole("dialog");
    await userEvent.keyboard("Weigh Pet");
    await dialog.getByRole("button", { name: /^Add / }).click();
    const field = dialog.getByRole("textbox", { name: "Name" });
    await expect.element(field).toHaveAttribute("aria-invalid", "true");
    await expect.element(field).toHaveAccessibleDescription("An id for a new item is already in use.");
    await expect.element(field).toHaveFocus();
    expect(world.store.getSession()).toBe(before);
  });
});

// SPEC.md 4.1, addFlow: drag from one symbol to another, then say what the flow carries.
describe("connecting by drag", () => {
  test("adds a flow carrying new data, from the symbol dragged from to the one dropped on", async () => {
    await show();
    const before = undoDepth();
    await choose("Data flow");
    drag(page.getByRole("group", { name: "Process 2 Groom Pet" }), page.getByRole("group", { name: "Data store D1 Visits" }));
    const dialog = page.getByRole("dialog", { name: "Add a data flow" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("Groom Notes");
    await dialog.getByRole("button", { name: "Add flow" }).click();
    expect(undoDepth()).toBe(before + 1);
    const flow = Object.values(doc().elements).find((e) => e.kind === "dataFlow" && e.sourceId === "groom" && e.targetId === "visits");
    const data = flow?.kind === "dataFlow" ? doc().elements[flow.dataId] : undefined;
    expect(data?.name).toBe("Groom Notes");
    await expect.element(page.getByText("Groom Notes")).toBeVisible();
  });

  test("can carry data the dictionary already has, chosen from the list", async () => {
    await show();
    await choose("Data flow");
    drag(page.getByRole("group", { name: "Process 2 Groom Pet" }), page.getByRole("group", { name: "Data store D1 Visits" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("Book");
    await page.getByRole("option", { name: "Booked Slot" }).click();
    await page.getByRole("button", { name: "Add flow" }).click();
    const flow = Object.values(doc().elements).find((e) => e.kind === "dataFlow" && e.sourceId === "groom" && e.targetId === "visits");
    expect(flow?.kind === "dataFlow" && flow.dataId).toBe("d-slot");
  });

  test("an empty Carries shows on the field, with the focus back in it", async () => {
    await show();
    const before = world.store.getSession();
    await choose("Data flow");
    drag(page.getByRole("group", { name: "Process 2 Groom Pet" }), page.getByRole("group", { name: "Data store D1 Visits" }));
    const dialog = page.getByRole("dialog", { name: "Add a data flow" });
    await dialog.getByRole("button", { name: "Add flow" }).click();
    const field = dialog.getByRole("combobox", { name: "Carries" });
    await expect.element(field).toHaveAttribute("aria-invalid", "true");
    await expect.element(field).toHaveAccessibleDescription(/Say which data this flow carries\./);
    await expect.element(field).toHaveFocus();
    expect(world.store.getSession()).toBe(before);
  });

  test("Escape in the Carries dialog sends nothing", async () => {
    await show();
    const before = world.store.getSession();
    await choose("Data flow");
    drag(page.getByRole("group", { name: "Process 2 Groom Pet" }), page.getByRole("group", { name: "Data store D1 Visits" }));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(world.store.getSession()).toBe(before);
  });
});

// SPEC.md 4.1, addControlFlow: click a process and name the event that starts it.
describe("adding a control flow", () => {
  test("clicking a process and naming the event adds one control flow", async () => {
    await show();
    const before = undoDepth();
    await choose("Control flow");
    await page.getByRole("group", { name: "Process 1 Book Visit" }).click({ position: { x: 20, y: 60 } });
    const dialog = page.getByRole("dialog", { name: "Add a control flow" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("Phone Rings{Enter}");
    expect(undoDepth()).toBe(before + 1);
    const added = Object.values(doc().elements).find((e) => e.kind === "controlFlow" && e.name === "Phone Rings");
    expect(added).toMatchObject({ targetId: "book" });
  });

  test("clicking something other than a process says what to click", async () => {
    await show();
    const before = world.store.getSession();
    await choose("Control flow");
    await page.getByRole("group", { name: "Data store D1 Visits" }).click();
    await expect.element(status()).toHaveTextContent("A control flow starts a process. Click a process.");
    expect(page.getByRole("dialog").query()).toBeNull();
    expect(world.store.getSession()).toBe(before);
  });
});

// SPEC.md 4.1: Tidy runs the layout once and sends one moveOccurrence per moved symbol,
// so each is its own undo step; sizes and routes do not change.
describe("Tidy this diagram", () => {
  test("moves symbols one command each, keeping sizes and routes", async () => {
    await show();
    const start = doc();
    const before = undoDepth();
    await page.getByRole("button", { name: "Tidy this diagram" }).click();
    await expect.poll(statusText).toMatch(/^Tidied the diagram: moved \d+ symbols?\.$/);
    const moved = Number(/moved (\d+)/.exec(statusText())?.[1]);
    expect(moved).toBeGreaterThan(1);
    expect(undoDepth()).toBe(before + moved);
    const after = doc();
    for (const [id, was] of Object.entries(start.views.occurrences)) {
      const now = after.views.occurrences[id];
      expect({ width: now?.width, height: now?.height }).toEqual({ width: was.width, height: was.height });
    }
    expect(after.views.routes).toEqual(start.views.routes);
    expect(after.elements).toEqual(start.elements);
    world.store.dispatch({ type: "undo" });
    expect(undoDepth()).toBe(before + moved - 1);
  });

  test("a keyboard move still waiting is sent first, and the layout starts from it", async () => {
    await show();
    const groom = page.getByRole("group", { name: "Process 2 Groom Pet" });
    const element = groom.element() as HTMLElement;
    element.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => element.classList.contains("selected")).toBe(true);
    const before = undoDepth();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    // A press that leaves the focus on the symbol, as a shortcut would.
    (page.getByRole("button", { name: "Tidy this diagram" }).element() as HTMLElement).click();
    await expect.poll(statusText).toMatch(/^Tidied the diagram: moved (\d+) symbols?\.$/);
    const moved = Number(/moved (\d+)/.exec(statusText())?.[1]);
    expect(world.store.getSession().undo[before]?.command.args).toMatchObject({ occurrenceId: "groom-o", y: 310 });
    expect(undoDepth()).toBe(before + 1 + moved);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS * 2));
    expect(undoDepth()).toBe(before + 1 + moved);
  });

  test("a second Tidy finds nothing to move", async () => {
    await show();
    await page.getByRole("button", { name: "Tidy this diagram" }).click();
    await expect.poll(statusText).toMatch(/^Tidied/);
    const depth = undoDepth();
    await page.getByRole("button", { name: "Tidy this diagram" }).click();
    await expect.element(status()).toHaveTextContent("The diagram is already tidy.");
    expect(undoDepth()).toBe(depth);
  });
});
