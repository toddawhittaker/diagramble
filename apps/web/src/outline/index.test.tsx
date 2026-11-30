import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { routes } from "../routes.tsx";
import { dispatch, store } from "../store/store.ts";

// The outline screen reads the app's store and opens a child diagram's outline by its path.

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  while (store.getSession().undo.length > 0) dispatch({ type: "undo" });
});

function open(path: string) {
  const router = createMemoryRouter(routes(), { initialEntries: [path] });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(<RouterProvider router={router} />);
  closers.push(() => {
    root.unmount();
    host.remove();
  });
  return router;
}

test("shows the top diagram's items, and Expand goes to the child diagram's outline", async () => {
  const top = store.getSession().doc.settings.topDiagramId ?? "";
  const router = open(`/diagrams/${top}/outline`);
  await expect.element(page.getByRole("row", { name: /^Process 0 Untitled project/ })).toBeVisible();
  await page.getByRole("button", { name: "Expand" }).click();
  await vi.waitFor(() => expect(router.state.location.pathname).not.toBe(`/diagrams/${top}/outline`));
  expect(router.state.location.pathname).toMatch(/^\/diagrams\/[a-z0-9]{10}\/outline$/);
  await expect.element(page.getByText("No items yet. Press N to add one.")).toBeVisible();
});

test("an address with no such diagram says so, through the frame", async () => {
  open("/diagrams/nothere/outline");
  await expect.element(page.getByRole("heading", { level: 1, name: "This diagram does not exist" })).toBeVisible();
});
