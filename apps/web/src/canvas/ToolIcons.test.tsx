// The tool strip's icons (docs/mockups/BRIEFS.md section 3): one beside every tool and Tidy,
// drawn in the button's own colour, and never part of the button's accessible name.
import { useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { CanvasTools } from "./CanvasTools.tsx";
import { shop } from "./test-fixture.ts";
import { ToolIcon, type IconName } from "./ToolIcons.tsx";
import { TOOLS } from "./tools.ts";

function Harness({ store, diagramId }: { store: Store; diagramId: string }) {
  const doc = useSyncExternalStore(store.subscribe, () => store.getSession().doc);
  return (
    <div style={{ width: 1000, height: 700 }}>
      <CanvasTools doc={doc} diagramId={diagramId} dispatch={store.dispatch} onOpenDiagram={() => {}} />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  await page.viewport(1100, 800);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  host.remove();
});

const names: IconName[] = [...TOOLS.map((t) => t.id), "tidy"];

test("every icon is hidden from assistive technology and drawn only in currentColor", async () => {
  root.render(<>{names.map((name) => <ToolIcon key={name} name={name} />)}</>);
  await expect.poll(() => host.querySelectorAll("svg").length).toBe(names.length);
  for (const svg of host.querySelectorAll("svg")) {
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    // A raw colour would not follow the theme or forced colours.
    for (const el of [svg, ...svg.querySelectorAll("*")]) {
      for (const attr of ["stroke", "fill"]) {
        const value = el.getAttribute(attr);
        if (value !== null) expect(["currentColor", "none"]).toContain(value);
      }
    }
  }
});

test("each tool has a drawing of its own", async () => {
  root.render(<>{names.map((name) => <ToolIcon key={name} name={name} />)}</>);
  await expect.poll(() => host.querySelectorAll("svg").length).toBe(names.length);
  const drawings = [...host.querySelectorAll("svg")].map((svg) => svg.innerHTML);
  expect(drawings.every((d) => d !== "")).toBe(true);
  expect(new Set(drawings).size).toBe(names.length);
});

test("each tool button shows its icon, keeps its label as its name and stays at least 24 pixels", async () => {
  const world = shop();
  root.render(<Harness store={world.store} diagramId={world.level0} />);
  const buttons = [...TOOLS.map((t) => page.getByRole("radio", { name: t.label, exact: true })), page.getByRole("button", { name: "Tidy this diagram", exact: true })];
  for (const button of buttons) {
    await expect.element(button).toBeVisible();
    const el = button.element() as HTMLElement;
    expect(el.querySelectorAll("svg.tool-icon")).toHaveLength(1);
    const { width, height } = el.getBoundingClientRect();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(24);
    // The icon sits beside the label, the same colour as its text.
    const icon = el.querySelector("svg") as SVGElement;
    expect(getComputedStyle(icon).color).toBe(getComputedStyle(el).color);
  }
});
