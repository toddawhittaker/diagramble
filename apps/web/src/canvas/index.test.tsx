import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { App } from "../App.tsx";
import { routes } from "../routes.tsx";
import { dispatch, store } from "../store/store.ts";

afterEach(() => {
  while (store.getSession().undo.length > 0) dispatch({ type: "undo" });
});

test("the canvas route draws the project's diagram, and Expand opens the new child diagram", async () => {
  const top = store.getSession().doc.settings.topDiagramId as string;
  const router = createMemoryRouter(routes(), { initialEntries: [`/diagrams/${top}`] });
  const host = document.createElement("div");
  host.style.height = "700px";
  document.body.append(host);
  const root = createRoot(host);
  root.render(<App router={router} />);
  await expect.element(page.getByRole("group", { name: "Process 0 Untitled project" })).toBeVisible();
  await page.getByRole("button", { name: "Expand process 0" }).click();
  const child = Object.values(store.getSession().doc.elements).find((e) => e.kind === "diagram" && e.id !== top);
  expect(router.state.location.pathname).toBe(`/diagrams/${child?.id}`);
  root.unmount();
  host.remove();
});
