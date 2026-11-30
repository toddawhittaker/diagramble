import type { Command, SessionResult } from "@diagramble/model";
import { occurrenceById } from "@diagramble/model";
import { useState, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { DiagramCanvas } from "./DiagramCanvas.tsx";
import { shop, type Shop } from "./test-fixture.ts";
import { SETTLE_MS } from "./settle.ts";

type HarnessProps = {
  store: Store;
  start: string;
  onOpen?: (id: string) => void;
  dispatch?: (command: Command) => SessionResult;
};

function Harness({ store, start, onOpen, dispatch }: HarnessProps) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  const [diagramId, setDiagramId] = useState(start);
  let n = 0;
  return (
    <div style={{ width: 1000, height: 700 }}>
      <DiagramCanvas
        key={diagramId}
        doc={doc}
        diagramId={diagramId}
        dispatch={dispatch ?? store.dispatch}
        makeId={() => `t${Date.now().toString(36)}${(n += 1)}`}
        onOpenDiagram={(id) => {
          onOpen?.(id);
          setDiagramId(id);
        }}
      />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
let world: Shop;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  world = shop();
});

afterEach(() => {
  root.unmount();
  host.remove();
});

function show(props: Partial<HarnessProps> = {}) {
  root.render(<Harness store={world.store} start={world.level0} {...props} />);
}

const undoDepth = () => world.store.getSession().undo.length;
const occurrence = (id: string) => occurrenceById(world.store.getSession().doc, id);

function flowLine(label: string): Element {
  const line = host.querySelector(`[aria-label="${label}"]`);
  if (line === null) throw new Error(`no flow line named ${label}`);
  return line;
}

// SPEC.md 3.5 and BRIEFS 1.3: Gane and Sarson symbols, each named for assistive technology.
describe("drawing", () => {
  test("each symbol has its kind, number or label, and name as its accessible name", async () => {
    show();
    await expect.element(page.getByRole("group", { name: "Process 1 Book Visit" })).toBeVisible();
    await expect.element(page.getByRole("group", { name: "Process 2 Groom Pet" })).toBeVisible();
    await expect.element(page.getByRole("group", { name: "Data store D1 Visits" })).toBeVisible();
    await expect.element(page.getByRole("group", { name: "External entity Owner" })).toBeVisible();
    const process = page.getByRole("group", { name: "Process 1 Book Visit" });
    await expect.element(process.getByText("1", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("group", { name: "Data store D1 Visits" }).getByText("D1")).toBeVisible();
  });

  test("a data flow has an arrowhead and the carried data's name; a control flow is dotted", async () => {
    show();
    await expect.element(page.getByText("Booked Slot")).toBeVisible();
    await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBe(5);
    const data = flowLine("Data flow Booked Slot: from Process 1 Book Visit to Process 2 Groom Pet");
    const dataPath = data.querySelector(".flow-line");
    expect(dataPath?.getAttribute("marker-end")).toMatch(/^url\(/);
    expect(dataPath?.classList.contains("is-control")).toBe(false);
    const control = flowLine("Control flow Shop Opens: into Process 2 Groom Pet");
    const controlPath = control.querySelector(".flow-line");
    expect(controlPath?.classList.contains("is-control")).toBe(true);
    expect(getComputedStyle(controlPath as Element).strokeDasharray).not.toBe("none");
    expect(controlPath?.getAttribute("marker-end")).toMatch(/^url\(/);
  });

  test("on a child diagram, an off-diagram end is a note and an unattached end a dot", async () => {
    show({ start: world.child });
    await expect.element(page.getByText("To Process 2")).toBeVisible();
    expect(host.querySelectorAll(".end-dot")).toHaveLength(2);
    await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBe(2);
    expect(() => flowLine("Data flow Booked Slot: from an unattached end to Process 2 Groom Pet (off this diagram)")).not.toThrow();
    expect(() => flowLine("Data flow Visit Request: from External entity Owner to an unattached end")).not.toThrow();
  });
});

// Open diagram and Expand are focusable actions on a process, so a keyboard user can move
// between levels (SPEC.md 4.1, expandProcess).
describe("opening and expanding", () => {
  test("Open diagram goes to the child diagram and changes nothing", async () => {
    const onOpen = vi.fn();
    show({ onOpen });
    const before = undoDepth();
    await page.getByRole("button", { name: "Open diagram of process 1" }).click();
    expect(onOpen).toHaveBeenCalledWith(world.child);
    expect(undoDepth()).toBe(before);
    await expect.element(page.getByText("To Process 2")).toBeVisible();
  });

  test("Expand makes the child diagram in one command and opens it", async () => {
    const onOpen = vi.fn();
    show({ onOpen });
    const before = undoDepth();
    await page.getByRole("button", { name: "Expand process 2" }).click();
    expect(undoDepth()).toBe(before + 1);
    const opened = onOpen.mock.calls[0]?.[0] as string;
    expect(world.store.getSession().doc.elements[opened]).toMatchObject({ kind: "diagram", decomposesProcessId: "groom" });
    await expect.element(page.getByText("From Process 1")).toBeVisible();
  });

  test("Expand is reached and pressed with the keyboard", async () => {
    const onOpen = vi.fn();
    show({ onOpen });
    const button = page.getByRole("button", { name: "Expand process 2" });
    await expect.element(button).toBeVisible();
    (button.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test("the Expand button is at least 24 by 24 pixels (WCAG 2.5.8)", async () => {
    show();
    const button = page.getByRole("button", { name: "Expand process 2" });
    await expect.element(button).toBeVisible();
    const box = button.element().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  });

  test("a refusal is shown in the status line and nothing opens", async () => {
    const onOpen = vi.fn();
    show({ onOpen, dispatch: () => ({ ok: false, code: "refused", message: "That process cannot be expanded." }) });
    await page.getByRole("button", { name: "Expand process 2" }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("That process cannot be expanded.");
    expect(onOpen).not.toHaveBeenCalled();
  });
});

/** Focuses Groom Pet and selects it with Enter, as a keyboard user would. */
async function selectGroom(): Promise<HTMLElement> {
  const symbol = page.getByRole("group", { name: "Process 2 Groom Pet" });
  await expect.element(symbol).toBeVisible();
  const element = symbol.element() as HTMLElement;
  element.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => element.classList.contains("selected")).toBe(true);
  return element;
}

// One move is one moveOccurrence (SPEC.md 4.1): keyboard moves commit after the keys are
// quiet or on blur; a drag commits once, when it ends.
describe("moving", () => {
  test("arrow keys move the symbol at once and commit one move when the keys are quiet", async () => {
    show();
    const element = await selectGroom();
    const before = undoDepth();
    const transform = element.style.transform;
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(element.style.transform).not.toBe(transform);
    expect(undoDepth()).toBe(before);
    expect(occurrence("groom-o")?.x).toBe(200);
    await expect.poll(() => undoDepth(), { timeout: SETTLE_MS * 4 }).toBe(before + 1);
    expect(occurrence("groom-o")).toMatchObject({ x: 215, y: 300, width: 160, height: 120 });
  });

  test("leaving the symbol commits the keyboard move at once", async () => {
    show();
    await selectGroom();
    const before = undoDepth();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    (page.getByRole("button", { name: "Zoom in" }).element() as HTMLElement).focus();
    expect(undoDepth()).toBe(before + 1);
    expect(occurrence("groom-o")?.y).toBe(310);
  });

  test("a keyboard move still waiting when a drag starts is its own undo step", async () => {
    show();
    await selectGroom();
    const before = undoDepth();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await dragGroom(80);
    await expect.poll(() => undoDepth()).toBe(before + 2);
    expect(occurrence("groom-o")?.y).toBe(310);
  });

  test("a drag commits one move when it ends", async () => {
    show();
    const before = undoDepth();
    await dragGroom(80, () => expect(undoDepth()).toBe(before));
    await expect.poll(() => undoDepth()).toBe(before + 1);
    expect(occurrence("groom-o")?.x).toBeGreaterThan(200);
    expect(occurrence("groom-o")?.y).toBe(300);
  });

  /** Drags Groom Pet sideways with the mouse; `during` runs before the button is let go. */
  async function dragGroom(dx: number, during: () => void = () => {}) {
    const symbol = page.getByRole("group", { name: "Process 2 Groom Pet" });
    await expect.element(symbol).toBeVisible();
    // The drag behaviour is attached once React Flow has measured the symbols.
    await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBe(5);
    const element = symbol.element() as HTMLElement;
    const box = element.getBoundingClientRect();
    const start = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const mouse = (type: string, target: EventTarget, shift: number) =>
      target.dispatchEvent(new MouseEvent(type, {
        bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1,
        clientX: start.x + shift, clientY: start.y,
      }));
    // A real mouse sends its events to the element under the pointer, never to the window.
    mouse("mousedown", document.elementFromPoint(start.x, start.y) ?? element, 0);
    for (let shift = 10; shift <= dx; shift += 10) mouse("mousemove", document.body, shift);
    during();
    mouse("mouseup", document.body, dx);
  }
});

// WCAG 4.1.2, 2.4.3 and 4.1.3: what a screen reader hears about a symbol, and where the focus goes.
describe("keyboard and screen reader", () => {
  test("a symbol's description gives our keys and never offers Delete", async () => {
    show();
    const symbol = page.getByRole("group", { name: "Process 2 Groom Pet" });
    await expect.element(symbol).toBeVisible();
    await expect.element(symbol).toHaveAccessibleDescription(/arrow keys to move it/);
    const described = symbol.element().getAttribute("aria-describedby") ?? "";
    const words = described.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    expect(words).not.toMatch(/delete/i);
  });

  test("selecting a symbol says so in the status line", async () => {
    show();
    await selectGroom();
    await expect.element(page.getByRole("status")).toHaveTextContent("Selected Process 2 Groom Pet.");
  });

  test("Escape lets go of a selected symbol and keeps the focus on it", async () => {
    show();
    const element = await selectGroom();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => element.classList.contains("selected")).toBe(false);
    await expect.poll(() => document.activeElement).toBe(element);
  });

  test("the canvas's paper is the theme's paper in dark mode too", async () => {
    document.documentElement.style.colorScheme = "dark";
    try {
      show();
      await expect.element(page.getByRole("group", { name: "Process 2 Groom Pet" })).toBeVisible();
      const flow = host.querySelector(".react-flow") as HTMLElement;
      const canvas = host.querySelector(".canvas") as HTMLElement;
      expect(getComputedStyle(flow).backgroundColor).toBe(getComputedStyle(canvas).backgroundColor);
    } finally {
      document.documentElement.style.colorScheme = "";
    }
  });
});

test("the zoom control zooms in and out and shows the zoom as a percentage", async () => {
  show();
  const zoom = page.getByRole("group", { name: "Zoom" });
  await expect.element(zoom).toBeVisible();
  const level = () => {
    const text = host.querySelector(".zoom-level")?.textContent ?? "";
    expect(text).toMatch(/^\d+%$/);
    return Number.parseInt(text, 10);
  };
  const before = level();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(level).toBeGreaterThan(before);
  const zoomed = level();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(level).toBeLessThan(zoomed);
});
