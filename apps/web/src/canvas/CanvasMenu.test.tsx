import { apply, childDiagram, occurrenceById, occurrencesOn, type ProjectDocument } from "@diagramble/model";
import { useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { CanvasTools } from "./CanvasTools.tsx";
import { LINK_CANCELLED, LINK_PROMPT } from "./connect.ts";
import { centre, shop, type Shop } from "./test-fixture.ts";
import { addSymbolCommand } from "./tools.ts";

function Harness({ store, diagramId, onOpen, dispatch = store.dispatch }: {
  store: Store; diagramId: string; onOpen: (id: string) => void; dispatch?: Store["dispatch"];
}) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  let n = 0;
  return (
    <div style={{ width: 1000, height: 700 }}>
      <CanvasTools
        doc={doc}
        diagramId={diagramId}
        dispatch={dispatch}
        makeId={() => `t${Date.now().toString(36)}${(n += 1)}`}
        onOpenDiagram={onOpen}
      />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
let world: Shop;
let opened: string[];

beforeEach(async () => {
  await page.viewport(1100, 800);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  world = shop();
  opened = [];
});

afterEach(() => {
  root.unmount();
  host.remove();
});

const doc = (): ProjectDocument => world.store.getSession().doc;
const status = () => page.getByRole("status");
const groom = () => page.getByRole("group", { name: "Process 2 Groom Pet" });
const book = () => page.getByRole("group", { name: "Process 1 Book Visit" });
const visits = () => page.getByRole("group", { name: "Data store D1 Visits" });
const owner = () => page.getByRole("group", { name: "External entity Owner" });
const canvas = () => page.getByRole("region", { name: "Diagram canvas" });
const menu = () => page.getByRole("menu");
const item = (name: string | RegExp) => page.getByRole("menuitem", { name });
const pane = () => host.querySelector(".react-flow__pane") as HTMLElement;

async function show(diagramId = world.level0, dispatch?: Store["dispatch"]) {
  root.render(<Harness store={world.store} diagramId={diagramId} onOpen={(id) => opened.push(id)} dispatch={dispatch} />);
  await expect.poll(() => host.querySelectorAll(".react-flow__node-symbol").length).toBeGreaterThan(0);
}

/** A spot on the empty canvas, well away from the symbols. */
function emptySpot(): { x: number; y: number } {
  const box = pane().getBoundingClientRect();
  return { x: box.right - 120, y: box.bottom - 90 };
}

/** A right-click at a point, sent to what is under it; true when the browser's own menu was stopped. */
function rightClick(at: { x: number; y: number }): boolean {
  const target = document.elementFromPoint(at.x, at.y) ?? document.body;
  return !target.dispatchEvent(new MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, view: window, button: 2, clientX: at.x, clientY: at.y,
  }));
}

/** A press of the mouse's right button, as a real right-click starts with. */
function rightPress(at: { x: number; y: number }) {
  const target = document.elementFromPoint(at.x, at.y) ?? document.body;
  target.dispatchEvent(new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, pointerType: "mouse", button: 2, buttons: 2, isPrimary: true, clientX: at.x, clientY: at.y,
  }));
}

function touch(type: string, at: { x: number; y: number }) {
  const target = document.elementFromPoint(at.x, at.y) ?? document.body;
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7, isPrimary: true, clientX: at.x, clientY: at.y,
  }));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function itemNames(): Promise<string[]> {
  await expect.element(menu()).toBeVisible();
  return menu().getByRole("menuitem").all().map((i) => (i.element().querySelector('[slot="label"]')?.textContent ?? ""));
}

async function focusOn(locator: Locator) {
  (locator.element() as HTMLElement).focus();
  await expect.element(locator).toHaveFocus();
}

describe("opening a menu", () => {
  test("a right-click on the empty canvas opens the canvas menu instead of the browser's", async () => {
    await show();
    expect(rightClick(emptySpot())).toBe(true);
    await expect.element(menu()).toHaveAccessibleName("Canvas actions");
    expect(await itemNames()).toEqual([
      "Add process here", "Add data store here", "Add external entity here", "Tidy this diagram",
    ]);
    await expect.element(item("Add process here")).toHaveFocus();
  });

  test("a right-click on a symbol opens its menu, with a process's own items", async () => {
    await show();
    expect(rightClick(centre(groom().element()))).toBe(true);
    await expect.element(menu()).toHaveAccessibleName("Actions for Process 2 Groom Pet");
    expect(await itemNames()).toEqual([
      "Draw a data flow from here", "Add control flow", "Rename", "Expand", "Move", "Remove from this diagram",
    ]);
  });

  test("a real right-click with the mouse opens one menu on the symbol", async () => {
    await show();
    await visits().click({ button: "right" });
    await expect.element(menu()).toHaveAccessibleName("Actions for Data store D1 Visits");
    expect(page.getByRole("menu").all()).toHaveLength(1);
  });

  test("a second right-click straight after the first opens a menu too", async () => {
    await show();
    rightClick(emptySpot());
    await expect.element(menu()).toHaveAccessibleName("Canvas actions");
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    expect(rightClick(centre(groom().element()))).toBe(true);
    await expect.element(menu()).toHaveAccessibleName("Actions for Process 2 Groom Pet");
  });

  test("a data store's menu has no control flow and no Expand", async () => {
    await show();
    rightClick(centre(visits().element()));
    expect(await itemNames()).toEqual(["Draw a data flow from here", "Rename", "Move", "Remove from this diagram"]);
  });

  test("a right-click on the tool strip leaves the browser's own menu alone", async () => {
    await show();
    const tool = page.getByRole("radio", { name: "Select" }).element();
    expect(rightClick(centre(tool))).toBe(false);
    await wait(50);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  test("Shift+F10 on a focused symbol opens its menu", async () => {
    await show();
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(menu()).toHaveAccessibleName("Actions for Process 2 Groom Pet");
    await expect.element(item("Draw a data flow from here")).toHaveFocus();
  });

  test("the Menu key on the focused canvas opens the canvas menu", async () => {
    await show();
    await focusOn(canvas());
    await userEvent.keyboard("{ContextMenu}");
    await expect.element(menu()).toHaveAccessibleName("Canvas actions");
  });

  test("Shift+F10 on a button inside the canvas, such as the tools, opens no menu", async () => {
    await show();
    await focusOn(page.getByRole("radio", { name: "Select" }));
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await wait(50);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  test("a touch held still for half a second opens the symbol's menu", async () => {
    await show();
    const at = centre(visits().element());
    touch("pointerdown", at);
    await wait(250);
    await expect.element(menu()).not.toBeInTheDocument();
    await wait(400);
    await expect.element(menu()).toHaveAccessibleName("Actions for Data store D1 Visits");
    touch("pointerup", at);
  });

  test("a touch that moves, or lifts early, opens no menu", async () => {
    await show();
    const at = emptySpot();
    touch("pointerdown", at);
    touch("pointermove", { x: at.x + 30, y: at.y });
    await wait(650);
    await expect.element(menu()).not.toBeInTheDocument();
    touch("pointerup", at);
    touch("pointerdown", at);
    await wait(100);
    touch("pointerup", at);
    await wait(550);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  test("a browser's own long-press contextmenu opens one menu, and the click after it does nothing", async () => {
    await show();
    const at = emptySpot();
    touch("pointerdown", at);
    await wait(300);
    expect(rightClick(at)).toBe(true);
    await expect.element(menu()).toHaveAccessibleName("Canvas actions");
    await wait(400);
    expect(page.getByRole("menu").all()).toHaveLength(1);
    touch("pointerup", at);
  });

  test("a right-click straight after a menu opened from the keyboard closed opens a menu", async () => {
    await show();
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(menu()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    const at = centre(visits().element());
    rightPress(at);
    expect(rightClick(at)).toBe(true);
    await expect.element(menu()).toHaveAccessibleName("Actions for Data store D1 Visits");
  });

  test("the contextmenu a browser sends after a long press opens no second menu", async () => {
    await show();
    const at = emptySpot();
    touch("pointerdown", at);
    await expect.element(menu(), { timeout: 1500 }).toHaveAccessibleName("Canvas actions");
    expect(rightClick(at)).toBe(true);
    await wait(50);
    expect(page.getByRole("menu").all()).toHaveLength(1);
    touch("pointerup", at);
  });

  test("after a long press is lifted, a later click from the keyboard is not swallowed", async () => {
    await show();
    const at = emptySpot();
    touch("pointerdown", at);
    await expect.element(menu(), { timeout: 1500 }).toBeVisible();
    touch("pointerup", at);
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    await wait(400);
    await groom().hover();
    (groom().element().querySelector(".connect-dot") as HTMLElement).click();
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
  });

  test("a menu opened from the keyboard, with no contextmenu after it, leaves a later Menu key press in a text field alone", async () => {
    await show();
    const field = document.createElement("input");
    document.body.append(field);
    try {
      await focusOn(groom());
      await userEvent.keyboard("{Shift>}{F10}{/Shift}");
      await expect.element(menu()).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(menu()).not.toBeInTheDocument();
      field.focus();
      const sent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, view: window });
      expect(field.dispatchEvent(sent)).toBe(true);
    } finally {
      field.remove();
    }
  });

  test("the contextmenu a browser sends after the keys of a menu opened from the keyboard is swallowed", async () => {
    await show();
    const field = document.createElement("input");
    document.body.append(field);
    try {
      await focusOn(groom());
      await userEvent.keyboard("{Shift>}{F10}{/Shift}");
      await expect.element(menu()).toBeVisible();
      const sent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, view: window });
      expect(field.dispatchEvent(sent)).toBe(false);
    } finally {
      field.remove();
    }
  });

  test("a long press still waiting for its lift when the canvas unmounts leaves no listener on the page", async () => {
    await show();
    const added = vi.spyOn(document, "addEventListener");
    const removed = vi.spyOn(document, "removeEventListener");
    try {
      const at = emptySpot();
      touch("pointerdown", at);
      await expect.element(menu(), { timeout: 1500 }).toBeVisible();
      root.unmount();
      // The listeners this canvas added and did not take off again, by type.
      const live = (name: string) => {
        const kept = new Set(added.mock.calls.filter(([type]) => type === name).map(([, listener]) => listener));
        for (const [type, listener] of removed.mock.calls) if (type === name) kept.delete(listener);
        return kept.size;
      };
      expect(live("pointerup")).toBe(0);
      expect(live("pointercancel")).toBe(0);
    } finally {
      added.mockRestore();
      removed.mockRestore();
    }
  });

  test("a right-click or a long press inside a dialog the canvas opened opens no canvas menu", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Rename").click();
    const field = page.getByRole("dialog").getByRole("textbox", { name: "Name" });
    await expect.element(field).toBeVisible();
    const at = centre(field.element());
    expect(rightClick(at)).toBe(false);
    touch("pointerdown", at);
    await wait(650);
    touch("pointerup", at);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  test("the menu's popover is named for the menu", async () => {
    await show();
    rightClick(emptySpot());
    await expect.element(menu()).toBeVisible();
    const popover = menu().element().closest(".canvas-menu-popover") as HTMLElement;
    expect(popover.getAttribute("aria-label")).toBe("Canvas actions");
  });

  test("a long press on the empty canvas opens the canvas menu", async () => {
    await show();
    const at = emptySpot();
    touch("pointerdown", at);
    await expect.element(menu(), { timeout: 1500 }).toHaveAccessibleName("Canvas actions");
    touch("pointerup", at);
  });
});

describe("closing a menu", () => {
  test("Escape closes a symbol's menu and puts the focus back on the symbol", async () => {
    await show();
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(menu()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(groom()).toHaveFocus();
  });

  test("Escape closes the canvas menu and puts the focus back on the canvas", async () => {
    await show();
    await focusOn(canvas());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(menu()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(canvas()).toHaveFocus();
  });

  test("Tab closes a symbol's menu and puts the focus back on the symbol", async () => {
    await show();
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(menu()).toBeVisible();
    await userEvent.keyboard("{Tab}");
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(groom()).toHaveFocus();
  });

  test("a right-click after pressing a dot cancels the waiting data flow", async () => {
    await show();
    await groom().hover();
    const dot = page.getByRole("button", { name: "Draw a data flow from Groom Pet" }).first();
    await dot.click();
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
    rightClick(centre(visits().element()));
    await expect.element(menu()).toBeVisible();
    await expect.element(status()).toHaveTextContent(LINK_CANCELLED);
    await userEvent.keyboard("{Escape}");
    await visits().click();
    await wait(50);
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the canvas menu's items", () => {
  test("Add process here adds a process centred where the menu opened", async () => {
    await show();
    const at = emptySpot();
    rightClick(at);
    await item("Add process here").click();
    const dialog = page.getByRole("dialog", { name: "Add a process" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("Wash Pet");
    await dialog.getByRole("button", { name: "Add process" }).click();
    await expect.element(status()).toHaveTextContent("Added the process Wash Pet.");
    const added = page.getByRole("group", { name: /Wash Pet/ });
    await expect.element(added).toBeVisible();
    const placed = centre(added.element());
    expect(Math.abs(placed.x - at.x)).toBeLessThan(3);
    expect(Math.abs(placed.y - at.y)).toBeLessThan(3);
  });

  test("Add data store here from the keyboard places it in the middle of the view", async () => {
    await show();
    await focusOn(canvas());
    const middle = centre(canvas().element());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(item("Add process here")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    const dialog = page.getByRole("dialog", { name: "Add a data store" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("Kennels{Enter}");
    const added = page.getByRole("group", { name: /Kennels/ });
    await expect.element(added).toBeVisible();
    const placed = centre(added.element());
    expect(Math.abs(placed.x - middle.x)).toBeLessThan(3);
    expect(Math.abs(placed.y - middle.y)).toBeLessThan(3);
  });

  test("on the context diagram, Add process stays reachable, says it is not available, and gives the model's reason", async () => {
    await show(world.context);
    const probe = addSymbolCommand("process", { id: "p", occurrenceId: "po", diagramId: world.context, name: "", at: { x: 0, y: 0 } });
    const refusal = apply(doc(), probe, "student");
    expect(refusal.ok).toBe(false);
    const reason = refusal.ok ? "" : refusal.message;
    const before = doc();
    await focusOn(canvas());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    const addProcess = item("Add process here, not available");
    await expect.element(addProcess).toHaveFocus();
    await expect.element(addProcess).not.toHaveAttribute("aria-disabled");
    await expect.element(addProcess).toHaveAccessibleDescription(reason);
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(item("Add data store here")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(status()).toHaveTextContent(reason);
    await expect.element(canvas()).toHaveFocus();
    expect(doc()).toBe(before);
  });

  test("Add external entity here opens a dialog titled with an, not a", async () => {
    await show();
    rightClick(emptySpot());
    await item("Add external entity here").click();
    await expect.element(page.getByRole("dialog", { name: "Add an external entity" })).toBeVisible();
  });

  test("Tidy this diagram tidies it", async () => {
    await show();
    rightClick(emptySpot());
    await item("Tidy this diagram").click();
    await expect.poll(() => status().element().textContent, { timeout: 5000 }).toMatch(/Tidied the diagram|already tidy/);
  });
});

describe("a symbol's menu items", () => {
  test("Draw a data flow from here waits for the symbol the flow goes to", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Draw a data flow from here").click();
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
    await visits().click();
    await expect.element(page.getByRole("dialog", { name: "Add a data flow" })).toBeVisible();
  });

  test("Draw a data flow from here works with the Move tool chosen, and puts Move down", async () => {
    await show();
    await page.getByRole("radio", { name: "Move" }).click();
    rightClick(centre(groom().element()));
    await item("Draw a data flow from here").click();
    await expect.element(status()).toHaveTextContent(LINK_PROMPT);
    await expect.element(page.getByRole("radio", { name: "Select" })).toBeChecked();
  });

  test("Add control flow opens the control-flow dialog for that process", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Add control flow").click();
    const dialog = page.getByRole("dialog", { name: "Add a control flow" });
    await expect.element(dialog).toBeVisible();
    await userEvent.keyboard("Shop Closes{Enter}");
    await expect.element(status()).toHaveTextContent("Added the control flow Shop Closes.");
    const added = Object.values(doc().elements).find((e) => e.kind === "controlFlow" && e.name === "Shop Closes");
    expect(added?.kind === "controlFlow" && added.targetId).toBe("groom");
  });

  test("Rename renames the item with the outline's command, and the focus goes back to it", async () => {
    await show();
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await item("Rename").click();
    const dialog = page.getByRole("dialog", { name: "Rename process 2 Groom Pet" });
    await expect.element(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Groom Pet");
    await userEvent.keyboard("Bathe Pet{Enter}");
    await expect.element(status()).toHaveTextContent("Renamed to Bathe Pet.");
    expect(doc().elements["groom"]?.name).toBe("Bathe Pet");
    expect(world.store.getSession().undo.at(-1)?.command.type).toBe("rename");
    await expect.element(page.getByRole("group", { name: "Process 2 Bathe Pet" })).toHaveFocus();
  });

  test("Rename with the name unchanged sends nothing", async () => {
    await show();
    const before = doc();
    rightClick(centre(visits().element()));
    await item("Rename").click();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(doc()).toBe(before);
  });

  test("Expand expands the process and opens its new diagram", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Expand").click();
    const made = childDiagram(doc(), "groom");
    expect(made).not.toBeNull();
    expect(opened).toEqual([made]);
  });

  test("an Expand the model refuses says why, and the focus goes back to the process", async () => {
    await show(world.level0, (command) =>
      command.type === "expandProcess" ? { ok: false, code: "refused", message: "This process cannot be expanded." } : world.store.dispatch(command));
    await focusOn(groom());
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await item("Expand").click();
    await expect.element(status()).toHaveTextContent("This process cannot be expanded.");
    expect(opened).toEqual([]);
    await expect.element(groom()).toHaveFocus();
  });

  test("Open diagram opens a process's existing child diagram", async () => {
    await show();
    rightClick(centre(book().element()));
    await item("Open diagram").click();
    expect(opened).toEqual([world.child]);
  });

  test("Move picks the symbol up, and the next click on the canvas puts it there", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Move").click();
    await expect.element(status()).toHaveTextContent(
      "Click where process 2 Groom Pet goes. To move it from the keyboard instead, press Escape, then Enter and the arrow keys.",
    );
    await expect.element(page.getByRole("radio", { name: "Move" })).toBeChecked();
    const box = pane().getBoundingClientRect();
    const spot = emptySpot();
    await page.getByTestId("rf__wrapper").click({ position: { x: spot.x - box.left, y: spot.y - box.top } });
    await expect.element(status()).toHaveTextContent("Moved Process 2 Groom Pet.");
    expect(occurrenceById(doc(), "groom-o")?.x).not.toBe(200);
  });

  test("Remove from this diagram takes an entity off this diagram, as the outline does", async () => {
    await show();
    rightClick(centre(owner().element()));
    await item("Remove from this diagram").click();
    await expect.element(status()).toHaveTextContent(
      "Removed Owner and its 3 flows from this diagram; Owner is still in the project.",
    );
    expect(doc().elements["owner"]).toBeDefined();
    expect(occurrencesOn(doc(), world.level0).some((o) => o.elementId === "owner")).toBe(false);
    await expect.element(canvas()).toHaveFocus();
  });

  test("Remove from this diagram on one of two copies removes only the one right-clicked", async () => {
    world.store.dispatch({
      type: "placeExisting",
      args: { occurrenceId: "visits-2", diagramId: world.level0, elementId: "visits", x: 500, y: 400, width: 200, height: 56 },
    });
    await show();
    const copy = host.querySelector('.react-flow__node[data-id="visits-2"]') as HTMLElement;
    rightClick(centre(copy));
    await item("Remove from this diagram").click();
    await expect.element(status()).toHaveTextContent("Removed one symbol of D1 Visits; D1 Visits is still on this diagram.");
    expect(occurrencesOn(doc(), world.level0).filter((o) => o.elementId === "visits").map((o) => o.id)).toEqual(["visits-o"]);
  });

  test("Remove from this diagram asks before deleting a process, and Cancel keeps it", async () => {
    await show();
    rightClick(centre(groom().element()));
    await item("Remove from this diagram").click();
    const ask = page.getByRole("alertdialog", { name: "Delete the process 2 Groom Pet?" });
    await expect.element(ask).toBeVisible();
    await expect.element(ask.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(ask).not.toBeInTheDocument();
    expect(doc().elements["groom"]).toBeDefined();
    await expect.element(groom()).toHaveFocus();
  });

  test("confirming deletes the process and says so", async () => {
    await show();
    rightClick(centre(book().element()));
    await item("Remove from this diagram").click();
    const ask = page.getByRole("alertdialog", { name: "Delete the process 1 Book Visit?" });
    await ask.getByRole("button", { name: "Delete the process" }).click();
    await expect.element(status()).toHaveTextContent("Deleted the process 1 Book Visit and its child diagram.");
    expect(doc().elements["book"]).toBeUndefined();
  });
});
