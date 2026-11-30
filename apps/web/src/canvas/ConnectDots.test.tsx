import { occurrenceById, type ProjectDocument } from "@diagramble/model";
import { useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { CanvasTools } from "./CanvasTools.tsx";
import { LINK_CANCELLED, LINK_PROMPT } from "./connect.ts";
import { centre, drag, shop, type Shop } from "./test-fixture.ts";

function Harness({ store, diagramId }: { store: Store; diagramId: string }) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  let n = 0;
  return (
    <div style={{ width: 1000, height: 700 }}>
      <CanvasTools
        doc={doc}
        diagramId={diagramId}
        dispatch={store.dispatch}
        makeId={() => `t${Date.now().toString(36)}${(n += 1)}`}
        onOpenDiagram={() => {}}
      />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
let world: Shop;

beforeEach(async () => {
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
const groom = () => page.getByRole("group", { name: "Process 2 Groom Pet" });
const visits = () => page.getByRole("group", { name: "Data store D1 Visits" });
const groomDots = () => page.getByRole("button", { name: "Draw a data flow from Groom Pet" });
const flowsFromGroomToVisits = () =>
  Object.values(doc().elements).filter((e) => e.kind === "dataFlow" && e.sourceId === "groom" && e.targetId === "visits");

async function show() {
  root.render(<Harness store={world.store} diagramId={world.level0} />);
  await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBeGreaterThan(0);
}

async function choose(tool: string) {
  await page.getByRole("radio", { name: tool, exact: true }).click();
}

function dotOf(symbol: Locator, side: "top" | "right" | "bottom" | "left"): HTMLElement {
  return symbol.element().querySelector(`.connect-dot[data-handlepos="${side}"]`) as HTMLElement;
}

async function addFlowCarrying(name: string) {
  const dialog = page.getByRole("dialog", { name: "Add a data flow" });
  await expect.element(dialog).toBeVisible();
  await userEvent.keyboard(name);
  await dialog.getByRole("button", { name: "Add flow" }).click();
}

// SPEC.md 3.5: a symbol shows its dots when hovered, selected or focused, with any tool but Move.
describe("showing the dots", () => {
  test("a symbol has no dots on show until it is hovered, then four, one of them for the keyboard", async () => {
    await show();
    await expect.element(groomDots().first()).not.toBeInTheDocument();
    await groom().hover();
    await expect.poll(() => groom().element().querySelectorAll(".connect-dot").length).toBe(4);
    // The three that are not Tab stops are for the pointer only, hidden from assistive technology.
    expect(groomDots().all()).toHaveLength(1);
    const hidden = [...groom().element().querySelectorAll(".connect-dot")].filter((d) => d.getAttribute("aria-hidden") === "true");
    expect(hidden).toHaveLength(3);
    for (const dot of hidden) expect(dot.getAttribute("tabindex")).toBe("-1");
  });

  test("a selected symbol shows its dots", async () => {
    await show();
    await groom().click();
    await page.getByRole("radio", { name: "Select" }).hover();
    await expect.poll(() => groom().element().querySelectorAll(".connect-dot").length).toBe(4);
  });

  test("the Move tool shows no dots", async () => {
    await show();
    await choose("Move");
    await groom().hover();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(groomDots().all()).toHaveLength(0);
  });

  test("each dot is a 24-pixel target outside the symbol, so it never covers the body", async () => {
    await show();
    await groom().hover();
    const box = groom().element().getBoundingClientRect();
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const dot = dotOf(groom(), side).getBoundingClientRect();
      expect(dot.width).toBeGreaterThanOrEqual(24);
      expect(dot.height).toBeGreaterThanOrEqual(24);
      const inside = dot.right > box.left + 1 && dot.left < box.right - 1 && dot.bottom > box.top + 1 && dot.top < box.bottom - 1;
      expect(inside, side).toBe(false);
    }
  });
});

describe("drawing a flow from a dot", () => {
  test("a drag from a dot to another symbol opens the Carries dialog and adds one flow", async () => {
    await show();
    const before = undoDepth();
    await groom().hover();
    await drag(centre(dotOf(groom(), "right")), centre(visits().element()));
    await addFlowCarrying("Groom Notes");
    expect(undoDepth()).toBe(before + 1);
    expect(flowsFromGroomToVisits()).toHaveLength(1);
    await expect.element(page.getByText("Groom Notes")).toBeVisible();
  });

  test("a click on a dot, then on another symbol, opens the Carries dialog and adds one flow", async () => {
    await show();
    const before = undoDepth();
    await groom().hover();
    await groomDots().first().click();
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
    await expect.element(groomDots().first()).toHaveAttribute("aria-pressed", "true");
    expect(undoDepth()).toBe(before);
    await visits().click();
    await addFlowCarrying("Groom Notes");
    expect(undoDepth()).toBe(before + 1);
    expect(flowsFromGroomToVisits()).toHaveLength(1);
  });

  test("click-connect works with a symbol tool chosen, without placing a symbol", async () => {
    await show();
    await choose("External entity");
    await groom().hover();
    await groomDots().first().click();
    await visits().click();
    await expect.element(page.getByRole("dialog", { name: "Add a data flow" })).toBeVisible();
  });

  test("Escape cancels a waiting click-connect, and a later click on a symbol connects nothing", async () => {
    await show();
    const before = world.store.getSession();
    await groom().hover();
    await groomDots().first().click();
    await userEvent.keyboard("{Escape}");
    await expect.element(status()).toHaveTextContent(LINK_CANCELLED);
    await visits().click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(world.store.getSession().doc).toBe(before.doc);
  });

  test("a click on the empty canvas cancels a waiting click-connect", async () => {
    await show();
    await choose("Process");
    await groom().hover();
    await groomDots().first().click();
    const pane = host.querySelector(".react-flow__pane") as HTMLElement;
    const box = pane.getBoundingClientRect();
    await page.getByTestId("rf__wrapper").click({ position: { x: box.width - 120, y: box.height - 90 } });
    await expect.element(status()).toHaveTextContent(LINK_CANCELLED);
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  test("choosing the Move tool cancels a waiting click-connect", async () => {
    await show();
    await groom().hover();
    await groomDots().first().click();
    await choose("Move");
    await visits().click();
    await expect.element(status()).toHaveTextContent("Click where Data store D1 Visits goes. Escape cancels.");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  test("choosing a symbol tool drops a waiting click-connect", async () => {
    await show();
    await groom().hover();
    await groomDots().first().click();
    await choose("Process");
    await visits().click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  test("a drag from another symbol's dot drops a waiting click-connect", async () => {
    await show();
    await groom().hover();
    await groomDots().first().click();
    await visits().hover();
    const book = page.getByRole("group", { name: "Process 1 Book Visit" });
    await drag(centre(dotOf(visits(), "right")), centre(book.element()));
    const dialog = page.getByRole("dialog", { name: "Add a data flow" });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    await page.getByRole("group", { name: "External entity Owner" }).click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  test("a drag from a dot that ends on its own symbol opens no dialog", async () => {
    await show();
    const before = world.store.getSession();
    await groom().hover();
    const from = dotOf(groom(), "right");
    const box = groom().element().getBoundingClientRect();
    await drag(centre(from), { x: box.left + 30, y: box.top + box.height / 2 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(world.store.getSession()).toBe(before);
  });

  test("a keyboard user reaches the dot from the focused symbol, presses it, and picks the target with Enter", async () => {
    await show();
    (groom().element() as HTMLElement).focus();
    await userEvent.keyboard("{Tab}");
    await expect.element(page.getByRole("button", { name: "Expand process 2" })).toHaveFocus();
    await userEvent.keyboard("{Tab}");
    await expect.element(groomDots().first()).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
    (visits().element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await addFlowCarrying("Groom Notes");
    expect(flowsFromGroomToVisits()).toHaveLength(1);
  });
});

// SPEC.md 3.5, "Moving by keyboard": a drag sends one moveOccurrence; the dots stay out of its way.
test("a drag on a symbol's body still moves it, with dots on show, and draws no flow", async () => {
  await show();
  const before = undoDepth();
  await groom().hover();
  const from = centre(groom().element());
  await drag(from, { x: from.x + 120, y: from.y + 40 });
  await expect.poll(undoDepth).toBe(before + 1);
  expect(world.store.getSession().undo.at(-1)?.command.type).toBe("moveOccurrence");
  expect(occurrenceById(doc(), "groom-o")?.x).not.toBe(200);
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});
