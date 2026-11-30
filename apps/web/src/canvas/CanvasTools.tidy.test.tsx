// Tidy while the layout runs (SPEC.md 3.5): the layout is held here, so the test can change
// the diagram before it answers, bend its answer, or fail to fetch it.
import type { ElkNode } from "elkjs/lib/elk-api";
import { useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Store } from "../store/store.ts";
import { CanvasTools } from "./CanvasTools.tsx";
import { shop, type Shop } from "./test-fixture.ts";

const layout = vi.hoisted(() => ({
  hold: undefined as Promise<void> | undefined,
  bend: undefined as ((laidOut: ElkNode) => ElkNode) | undefined,
  unavailable: false,
}));

vi.mock("./elk.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("./elk.ts")>();
  return {
    ...real,
    async runLayout(graph: ElkNode): Promise<ElkNode> {
      if (layout.unavailable) throw new real.LayoutUnavailable("The network is down.");
      const laidOut = await real.runLayout(graph);
      await layout.hold;
      return layout.bend?.(laidOut) ?? laidOut;
    },
  };
});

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
let world: Shop;

beforeEach(async () => {
  await page.viewport(1100, 800);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  world = shop();
  root.render(<Harness store={world.store} diagramId={world.level0} />);
  await expect.poll(() => host.querySelectorAll(".react-flow__edge").length).toBeGreaterThan(0);
});

afterEach(() => {
  root.unmount();
  host.remove();
  Object.assign(layout, { hold: undefined, bend: undefined, unavailable: false });
});

const undoDepth = () => world.store.getSession().undo.length;
const statusText = () => page.getByRole("status").element().textContent ?? "";
const pressTidy = () => page.getByRole("button", { name: "Tidy this diagram" }).click();

test("a change while the layout runs moves nothing, and says to tidy again", async () => {
  let release = () => {};
  layout.hold = new Promise((resolve) => (release = resolve));
  await pressTidy();
  const result = world.store.dispatch({
    type: "moveOccurrence",
    args: { occurrenceId: "visits-o", x: 900, y: 900, width: 200, height: 56 },
  });
  expect(result.ok).toBe(true);
  const depth = undoDepth();
  release();
  await expect.poll(statusText).toBe("The diagram changed; press Tidy again.");
  expect(undoDepth()).toBe(depth);
  expect(world.store.getSession().doc.views.occurrences["visits-o"]).toMatchObject({ x: 900, y: 900 });
});

test("a move the model would refuse sends none of the moves", async () => {
  const before = world.store.getSession();
  // The last symbol is put somewhere no number can say; the model refuses that move.
  layout.bend = (laidOut) => ({
    ...laidOut,
    children: (laidOut.children ?? []).map((n, i, all) => (i === all.length - 1 ? { ...n, x: Number.POSITIVE_INFINITY } : n)),
  });
  await pressTidy();
  await expect.poll(statusText).toMatch(/^Tidy moved nothing: /);
  expect(world.store.getSession()).toBe(before);
});

test("a layout library that cannot be fetched says to reload the page", async () => {
  layout.unavailable = true;
  await pressTidy();
  await expect.poll(statusText).toMatch(/Reload the page and try again\.$/);
});
