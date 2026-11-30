import { childDiagram, elementById, type Command } from "@diagramble/model";
import { act, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { newId } from "../store/ids.ts";
import { createStore, newProjectSession, type Store } from "../store/store.ts";
import { Outline } from "./Outline.tsx";
import "../theme/theme.css";
import "./outline.css";

// SPEC.md 2 item 5: a keyboard-only student builds a context diagram in the outline.
// BRIEFS section 4 sets the lists and the keys; every path here uses only the keyboard.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;

function Harness({ store, start }: { store: Store; start: string }) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  const [diagramId, setDiagramId] = useState(start);
  return (
    <>
      <span data-testid="diagram">{diagramId}</span>
      <Outline key={diagramId} doc={doc} diagramId={diagramId} dispatch={store.dispatch} makeId={newId} onOpenDiagram={setDiagramId} />
    </>
  );
}

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

function open(store: Store = createStore(newProjectSession()), start?: string) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const top = store.getSession().doc.settings.topDiagramId ?? "";
  act(() => root.render(<Harness store={store} start={start ?? top} />));
  closers.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  const doc = () => store.getSession().doc;
  const zero = Object.values(doc().elements).find((e) => e.kind === "process")?.id ?? "";
  return { store, doc, top, zero };
}

const active = () => document.activeElement as HTMLElement | null;

/** Presses Tab until the focus is on an element that passes the test. */
async function tabUntil(test: (el: HTMLElement) => boolean, limit = 30) {
  for (let i = 0; i < limit; i += 1) {
    await userEvent.keyboard("{Tab}");
    const el = active();
    if (el !== null && test(el)) return el;
  }
  throw new Error("Tab never reached the element");
}

/** A row of the list, or the list itself when it is empty. */
const inList = (name: string) => (el: HTMLElement) =>
  el.closest(`[data-list="${name}"]`) !== null && (el.getAttribute("role") === "row" || el.getAttribute("role") === "grid");

const status = () => page.getByRole("status");
const rows = (list: string) => page.getByRole("grid", { name: new RegExp(`^${list}`) }).getByRole("row");

async function addItem(name: string) {
  await userEvent.keyboard("n");
  await expect.element(page.getByRole("form", { name: "Add an item" })).toBeVisible();
  await userEvent.keyboard(`${name}{Enter}`);
}

/** Adds a flow with the keyboard: N in a list, Carries, then From and To by typing a label's start. */
async function addFlow(data: string, fromKey: string, toKey: string) {
  await userEvent.keyboard("f");
  await expect.element(page.getByRole("combobox", { name: "Carries" })).toHaveFocus();
  await userEvent.keyboard(data);
  await tabUntil((el) => el.tagName === "SELECT");
  await userEvent.keyboard(fromKey);
  await userEvent.keyboard("{Tab}");
  await userEvent.keyboard(toKey);
  await tabUntil((el) => el.textContent === "Add flow" && el.getAttribute("type") === "submit");
  await userEvent.keyboard("{Enter}");
}

describe("building a context diagram with the keyboard alone", () => {
  test("name process 0, add two external entities and three flows with new data", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveFocus();
    await userEvent.keyboard("{Control>}a{/Control}Run Shop{Enter}");
    await expect.element(rows("Items").first()).toHaveAccessibleName(/^Process 0 Run Shop/);
    expect(active()?.getAttribute("role")).toBe("row");

    await addItem("Customer");
    await expect.element(status()).toHaveTextContent("Added the external entity Customer.");
    expect(active()?.textContent).toContain("Customer");
    await addItem("Supplier");
    await expect.element(rows("Items")).toHaveLength(3);

    await addFlow("Order", "C", "0");
    await expect.element(status()).toHaveTextContent("Added the flow Order.");
    await addFlow("Receipt", "0", "C");
    await addFlow("Stock", "S", "0");

    const flows = Object.values(doc().elements).filter((e) => e.kind === "dataFlow");
    expect(flows).toHaveLength(3);
    await expect.element(rows("Flows")).toHaveLength(3);
    await expect.element(rows("Flows").first()).toHaveAccessibleName("Data flow Order, from Customer to 0 Run Shop");
    await expect.element(rows("Items").first()).toHaveAccessibleName("External entity Customer, 1 flow in, 1 flow out");
    // Each new name made a data structure in the dictionary.
    const data = Object.values(doc().elements).filter((e) => e.kind === "dataStructure").map((e) => e.name).sort();
    expect(data).toEqual(["Order", "Receipt", "Stock"]);
  });

  test("each add is one undo step", async () => {
    const { store } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await expect.element(rows("Items")).toHaveLength(2);
    expect(store.getSession().undo).toHaveLength(1);
  });

  test("a flow can carry data already in the dictionary, chosen from Carries", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await addFlow("order", "0", "C");
    const flows = Object.values(doc().elements).filter((e) => e.kind === "dataFlow");
    expect(flows.map((f) => (f.kind === "dataFlow" ? f.dataId : "")).filter((v, i, a) => a.indexOf(v) === i)).toHaveLength(1);
  });

  test("Carries lists the dictionary's names as the student types", async () => {
    open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await userEvent.keyboard("f");
    await userEvent.keyboard("Or");
    await expect.element(page.getByRole("option", { name: "Order" })).toBeVisible();
  });
});

describe("single-key shortcuts", () => {
  test("type into a text field as letters, and open nothing", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("n");
    await userEvent.keyboard("nfc?");
    await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveValue("nfc?");
    await expect.element(page.getByRole("form", { name: "Add a data flow" })).not.toBeInTheDocument();
    await expect.element(page.getByRole("form", { name: "Add a control flow" })).not.toBeInTheDocument();
  });

  test("do nothing while the focus is outside the lists", async () => {
    open();
    await tabUntil((el) => el.textContent === "Add item");
    await userEvent.keyboard("f");
    await expect.element(page.getByRole("form", { name: "Add a data flow" })).not.toBeInTheDocument();
  });

  test("work on a row's button too, which is inside the list", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("{ArrowRight}");
    expect(active()?.textContent).toBe("Expand");
    await userEvent.keyboard("f");
    await expect.element(page.getByRole("form", { name: "Add a data flow" })).toBeVisible();
  });

  test("? shows and hides the list of all keys", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("?");
    await expect.element(page.getByRole("definition").filter({ hasText: "Add a control flow" })).toBeVisible();
    await userEvent.keyboard("?");
    await expect.element(page.getByText("Show or hide this list")).not.toBeInTheDocument();
  });

  test("Escape closes a form without saving and goes back to the row", async () => {
    const { store } = open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("Changed{Escape}");
    await expect.element(page.getByRole("form")).not.toBeInTheDocument();
    expect(store.getSession().undo).toHaveLength(0);
    expect(active()?.getAttribute("role")).toBe("row");
  });
});

describe("removing", () => {
  test("Delete on an entity removes it from this diagram and keeps it in the project", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await userEvent.keyboard("{Delete}");
    await expect.element(status()).toHaveTextContent("Removed Customer from this diagram; Customer is still in the project.");
    await expect.element(rows("Items")).toHaveLength(1);
    expect(Object.values(doc().elements).some((e) => e.name === "Customer")).toBe(true);
    expect(active()?.getAttribute("role")).toBe("row");
  });

  test("Delete on an entity says how many flows went with it", async () => {
    open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await addFlow("Receipt", "0", "C");
    await tabUntil(inList("items"));
    await expect.element(rows("Items").first()).toHaveAccessibleName(/^External entity Customer/);
    (rows("Items").first().element() as HTMLElement).focus();
    await userEvent.keyboard("{Delete}");
    await expect.element(status()).toHaveTextContent(
      "Removed Customer and its 2 flows from this diagram; Customer is still in the project.",
    );
    await expect.element(page.getByText("No flows yet. Press F to add one.")).toBeVisible();
  });

  test("the same refusal twice is put into the live region again", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("{Delete}");
    const first = status().element().firstElementChild;
    expect(first?.textContent).toMatch(/cannot be deleted/);
    await userEvent.keyboard("{Delete}");
    await expect.poll(() => status().element().firstElementChild).not.toBe(first);
    expect(status().element().textContent).toMatch(/cannot be deleted/);
  });

  test("Delete on process 0 announces the refusal and opens no dialog", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("{Delete}");
    await expect.element(status()).toHaveTextContent('Process 0 ("Untitled project") cannot be deleted because it is the top of the project.');
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  });

  test("Delete on a process asks first; Cancel keeps it, the other button deletes it", async () => {
    const store = createStore(newProjectSession());
    const level0 = expandZero(store);
    const { doc } = open(store, level0);
    await tabUntil(inList("items"));
    await addItem("Check Order");
    await userEvent.keyboard("{Delete}");
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    expect(active()?.textContent).toBe("Cancel");
    // A modal in view: the dialog sits inside the window over a backdrop that covers it.
    const dialog = page.getByRole("alertdialog").element().getBoundingClientRect();
    expect(dialog.top).toBeGreaterThanOrEqual(0);
    expect(dialog.left).toBeGreaterThanOrEqual(0);
    expect(dialog.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(dialog.right).toBeLessThanOrEqual(window.innerWidth);
    const overlay = document.querySelector(".outline-confirm-overlay") as HTMLElement;
    expect(getComputedStyle(overlay).position).toBe("fixed");
    expect(overlay.getBoundingClientRect()).toMatchObject({ top: 0, left: 0, width: window.innerWidth, height: window.innerHeight });
    expect(getComputedStyle(overlay).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    expect(Object.values(doc().elements).some((e) => e.name === "Check Order")).toBe(true);

    await userEvent.keyboard("{Delete}");
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}{Enter}");
    await expect.element(status()).toHaveTextContent("Deleted the process 1 Check Order.");
    expect(Object.values(doc().elements).some((e) => e.name === "Check Order")).toBe(false);
  });

  test("Delete on a flow deletes it", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await tabUntil(inList("flows"));
    await userEvent.keyboard("{Delete}");
    await expect.element(status()).toHaveTextContent("Deleted the flow Order.");
    expect(Object.values(doc().elements).some((e) => e.kind === "dataFlow")).toBe(false);
  });
});

/** Expands process 0 through the store and returns the level 0 diagram's id. */
function expandZero(store: Store): string {
  const doc = store.getSession().doc;
  const zero = Object.values(doc.elements).find((e) => e.kind === "process")?.id ?? "";
  const command: Command = { type: "expandProcess", args: { processId: zero, diagramId: "level0", flowIds: {}, occurrenceIds: {} } };
  const result = store.dispatch(command);
  if (!result.ok) throw new Error(result.message);
  return childDiagram(store.getSession().doc, zero) ?? "";
}

describe("levels", () => {
  test("Expand on process 0 makes the child diagram and opens its outline, with the flows carried down", async () => {
    const { doc, zero } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await tabUntil(inList("items"));
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    expect(active()?.textContent).toBe("Expand");
    await userEvent.keyboard("{Enter}");
    const child = childDiagram(doc(), zero);
    expect(child).not.toBeNull();
    await expect.element(page.getByTestId("diagram")).toHaveTextContent(child ?? "");
    await expect.element(rows("Flows").first()).toHaveAccessibleName("Data flow Order, from Customer to Not attached");
  });

  test("on a child diagram, the edit form attaches an unattached end", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await addItem("Customer");
    await addFlow("Order", "C", "0");
    await tabUntil(inList("items"));
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    expect(active()?.textContent).toBe("Expand");
    await userEvent.keyboard("{Enter}");
    await tabUntil(inList("items"));
    await addItem("Take Order");
    await tabUntil(inList("flows"));
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("form", { name: "Edit the flow Order" })).toBeVisible();
    await tabUntil((el) => el.tagName === "SELECT" && el.id === page.getByLabelText("To").element().id);
    await userEvent.keyboard("1");
    await tabUntil((el) => el.textContent === "Done");
    await userEvent.keyboard("{Enter}");
    await expect.element(status()).toHaveTextContent("Changed the flow Order.");
    await expect.element(rows("Flows").first()).toHaveAccessibleName("Data flow Order, from Customer to 1 Take Order");
    const flow = Object.values(doc().elements).find((e) => e.kind === "dataFlow" && e.targetId !== null && elementById(doc(), e.targetId)?.name === "Take Order");
    expect(flow).toBeDefined();
  });

  test("Open diagram on a process that has one goes to it", async () => {
    const store = createStore(newProjectSession());
    const level0 = expandZero(store);
    open(store);
    await tabUntil(inList("items"));
    await userEvent.keyboard("{ArrowRight}");
    expect(active()?.textContent).toBe("Open diagram");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByTestId("diagram")).toHaveTextContent(level0);
  });

  test("the context diagram offers no process to add", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("n");
    const kinds = [...(page.getByRole("combobox", { name: "Kind" }).element() as HTMLSelectElement).options].map((o) => o.text);
    expect(kinds).toEqual(["External entity", "Data store"]);
  });
});

describe("control flows", () => {
  test("C adds a control flow into a process, and Enter renames it", async () => {
    const { doc } = open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("c");
    await userEvent.keyboard("End of Day{Enter}");
    await expect.element(status()).toHaveTextContent("Added the control flow End of Day.");
    await expect.element(rows("Control flows").first()).toHaveAccessibleName(/^Control flow End of Day, to 0 /);
    expect(active()?.getAttribute("role")).toBe("row");
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Control>}a{/Control}Noon{Enter}");
    await expect.element(rows("Control flows").first()).toHaveAccessibleName(/^Control flow Noon/);
    await userEvent.keyboard("{Delete}");
    await expect.element(status()).toHaveTextContent("Deleted the control flow Noon.");
    expect(Object.values(doc().elements).some((e) => e.kind === "controlFlow")).toBe(false);
  });

  test("on a diagram with no process, C says why it cannot add one", async () => {
    const store = createStore(newProjectSession());
    const level0 = expandZero(store);
    open(store, level0);
    await tabUntil(inList("items"));
    await userEvent.keyboard("c");
    await expect.element(status()).toHaveTextContent("A control flow starts a process, and this diagram shows none yet.");
  });
});

test("the key bar names All keys once, on its button", async () => {
  open();
  await expect.element(page.getByRole("button", { name: "All keys" })).toBeVisible();
  const bar = document.querySelector(".outline-keys");
  expect(bar?.textContent?.match(/All keys/g)).toHaveLength(1);
});

test("a change of case alone to a flow's data sends nothing", async () => {
  const { store } = open();
  await tabUntil(inList("items"));
  await addItem("Customer");
  await addFlow("Order", "C", "0");
  const before = store.getSession().undo.length;
  await tabUntil(inList("flows"));
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("combobox", { name: "Carries" })).toHaveFocus();
  await userEvent.keyboard("{Control>}a{/Control}order");
  await tabUntil((el) => el.textContent === "Done" && el.getAttribute("type") === "submit");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("form")).not.toBeInTheDocument();
  expect(store.getSession().undo).toHaveLength(before);
});

describe("forms report what is missing", () => {
  test("a refusal is shown in the form and tied to its fields", async () => {
    open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("f");
    await tabUntil((el) => el.textContent === "Add flow" && el.getAttribute("type") === "submit");
    await userEvent.keyboard("{Enter}");
    const form = page.getByRole("form", { name: "Add a data flow" });
    await expect.element(form.getByText("Say which data this flow carries.", { exact: true }).first()).toBeVisible();
    await expect.element(page.getByRole("combobox", { name: "Carries" })).toHaveAccessibleDescription(/Say which data this flow carries\./);
    await expect.element(form.getByRole("combobox", { name: "From" })).toHaveAccessibleDescription("Say which data this flow carries.");
  });


  test("a flow with no data or no ends is not sent", async () => {
    const { store } = open();
    await tabUntil(inList("items"));
    await userEvent.keyboard("f");
    await tabUntil((el) => el.textContent === "Add flow" && el.getAttribute("type") === "submit");
    await userEvent.keyboard("{Enter}");
    await expect.element(status()).toHaveTextContent("Say which data this flow carries.");
    await userEvent.keyboard("{Shift>}{Tab}{Tab}{Tab}{/Shift}");
    await userEvent.keyboard("Order");
    await tabUntil((el) => el.textContent === "Add flow" && el.getAttribute("type") === "submit");
    await userEvent.keyboard("{Enter}");
    await expect.element(status()).toHaveTextContent("Choose where the flow comes from and where it goes.");
    expect(store.getSession().undo).toHaveLength(0);
  });
});

// WCAG 1.4.3: every button's text reaches 4.5:1 against what is behind it, in dark mode too.
describe("contrast", () => {
  function rgb(colour: string): [number, number, number, number] {
    const probe = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    probe.fillStyle = colour;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r ?? 0, g ?? 0, b ?? 0, (a ?? 0) / 255];
  }
  const luminance = ([r, g, b]: number[]) => {
    const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0);
  };
  /** The first background behind the element that is not see-through. */
  function backdrop(el: Element): [number, number, number, number] {
    for (let at: Element | null = el; at !== null; at = at.parentElement) {
      const colour = rgb(getComputedStyle(at).backgroundColor);
      if (colour[3] > 0.99) return colour;
    }
    return rgb(getComputedStyle(document.body).backgroundColor);
  }
  const ratio = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  test.each(["dark", "light"])("each outline button reaches 4.5:1 in %s mode", async (mode) => {
    document.documentElement.dataset.theme = mode;
    try {
      const store = createStore(newProjectSession());
      const level0 = expandZero(store);
      open(store, level0);
      await tabUntil(inList("items"));
      await addItem("Check Order");
      const tooLow = () => [...document.querySelectorAll<HTMLElement>(".outline button, .outline-confirm button")]
        .map((b) => ({ text: b.textContent, ratio: ratio(rgb(getComputedStyle(b).color), backdrop(b)) }))
        .filter((b) => b.ratio < 4.5);
      expect(tooLow()).toEqual([]);
      // The form's buttons, then the delete dialog's.
      await userEvent.keyboard("n");
      await expect.element(page.getByRole("form", { name: "Add an item" })).toBeVisible();
      expect(tooLow()).toEqual([]);
      await userEvent.keyboard("{Escape}");
      await userEvent.keyboard("{Delete}");
      await expect.element(page.getByRole("alertdialog")).toBeVisible();
      expect(document.querySelectorAll(".outline-confirm button")).toHaveLength(2);
      expect(tooLow()).toEqual([]);
      await userEvent.keyboard("{Escape}");
    } finally {
      delete document.documentElement.dataset.theme;
    }
  });
});
