import { emptyDocument, startSession } from "@diagramble/model";
import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { routes } from "./routes.tsx";
import { createStore, store as appStore } from "./store/store.ts";

// SPEC.md 1, "Canvas launch": the launch arrives at /?course=<id>, so a redirect keeps the query.
// / redirects to the top diagram's canvas; the outline is a path of its own.

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

// The frame reads the app's store, so a known diagram must be one of its diagrams.
function open(path: string, store = appStore) {
  const router = createMemoryRouter(routes(store), { initialEntries: [path] });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(<RouterProvider router={router} />);
  closers.push(() => {
    root.unmount();
    host.remove();
  });
  return { router, store };
}

function topId(store: ReturnType<typeof createStore>): string {
  const id = store.getSession().doc.settings.topDiagramId;
  if (id === null) throw new Error("no top diagram");
  return id;
}

/** The canvas screen: still a placeholder paragraph, apart from the frame's own "Canvas" link. */
const view = () => page.getByRole("paragraph");
const canvas = () => page.getByRole("region", { name: "Diagram canvas" });

/** The outline's Items list, a labelled region whose heading carries the item count. */
const itemsList = () => page.getByRole("region", { name: /^Items/ });

test("/ redirects to the top diagram's canvas", async () => {
  const { router, store } = open("/");
  await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/diagrams/${topId(store)}`));
  await expect.element(canvas()).toBeVisible();
});

test("/?course=x redirects to the top diagram and keeps the query string", async () => {
  const { router, store } = open("/?course=x&launch=1");
  await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/diagrams/${topId(store)}`));
  expect(router.state.location.search).toBe("?course=x&launch=1");
});

test("the redirect replaces the history entry, so Back leaves the app's start", async () => {
  const { router } = open("/");
  await vi.waitFor(() => expect(router.state.initialized).toBe(true));
  expect(router.state.historyAction).toBe("REPLACE");
});

test("/diagrams/:diagramId is the canvas", async () => {
  open(`/diagrams/${topId(appStore)}`);
  await expect.element(canvas()).toBeVisible();
});

test("/diagrams/:diagramId/outline is the outline", async () => {
  const path = `/diagrams/${topId(appStore)}/outline`;
  const { router } = open(path);
  await expect.element(itemsList()).toBeVisible();
  expect(router.state.location.pathname).toBe(path);
});

test("both views sit inside the frame's main landmark", async () => {
  open(`/diagrams/${topId(appStore)}/outline`);
  await expect.element(page.getByRole("main").getByRole("region", { name: /^Items/ })).toBeVisible();
});

test("a project with no top diagram answers / with a not-found page, not a redirect loop", async () => {
  const { router } = open("/", createStore(startSession(emptyDocument())));
  await vi.waitFor(() => expect(router.state.initialized).toBe(true));
  expect(router.state.location.pathname).toBe("/");
  expect(router.state.errors).not.toBeNull();
});
