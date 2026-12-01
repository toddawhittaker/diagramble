// The notice under the top bar (docs/SPEC.md section 3.9): a read-only tab says the project
// is open in another tab and takes over editing only after asking; a tab out of step with
// the saved project offers to reload it.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createFakeApi, type FakeHandler } from "../../dev/fake-api.ts";
import { EditingNotice } from "./EditingNotice.tsx";
import { edit, endLaunches, fakeLaunch } from "./fake-launch.ts";
import "../theme/theme.css";
import "./frame.css";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// One course for each test, each a UUID, which the save routes require.
const COURSE = {
  noticeNone: "93b99f58-3564-4a8b-8c11-e700b05a0114",
  noticeSync: "9127a7b1-c824-4024-8c2b-4eaf2c5d9a0f",
  noticeReadOnly: "69759686-5003-4a11-863d-b3c6b4c0919e",
  noticeCancel: "1d555d81-d3b9-474c-8b80-3fbe7da799be",
  noticeEscape: "46177b27-6f88-41b9-8fa8-ac2ad111bce0",
  noticeConfirm: "111e4acb-34e0-42e2-886b-591c9058c1ae",
  noticeFailed: "a37d1558-f844-4e8e-8def-488d3e167493",
  noticeBusy: "cc08eb35-3f37-4090-867a-a8a6535eb55e",
};

let routes: FakeHandler;
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  routes = createFakeApi();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  endLaunches();
});

const show = () => act(() => root.render(<EditingNotice />));
const takeOverButton = () => page.getByRole("button", { name: "Take over editing" }).first();
const dialog = () => page.getByRole("dialog", { name: "Take over editing?" });

/** Two tabs on one project: the first edits, the second, now active, is read-only. */
async function secondTab(course: string) {
  await fakeLaunch(`/courses/${course}/`, routes);
  return fakeLaunch(`/courses/${course}/`, routes);
}

test("a tab that may edit shows no notice", async () => {
  await fakeLaunch(`/courses/${COURSE.noticeNone}/`, routes);
  show();
  expect(host.textContent).toBe("");
});

test("a read-only tab says the project is open in another tab and may be out of date", async () => {
  await secondTab(COURSE.noticeReadOnly);
  show();
  await expect.element(page.getByText("This project is open in another tab.")).toBeInTheDocument();
  await expect.element(page.getByText(/may be out of date/)).toBeInTheDocument();
  await expect.element(takeOverButton()).toBeEnabled();
});

test("Take over editing asks first, and Cancel takes nothing", async () => {
  const tab = await secondTab(COURSE.noticeCancel);
  show();
  await userEvent.click(takeOverButton());
  await expect.element(dialog()).toBeVisible();
  await expect.element(dialog().getByText(/changes that have not been saved yet will be lost/)).toBeInTheDocument();
  await expect.element(dialog().getByRole("button", { name: "Cancel" })).toHaveFocus();
  await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(tab.editing).not.toContain("takeOver");
  await expect.element(page.getByText("This project is open in another tab.")).toBeInTheDocument();
});

test("Escape in the question takes nothing either", async () => {
  const tab = await secondTab(COURSE.noticeEscape);
  show();
  await userEvent.click(takeOverButton());
  await expect.element(dialog()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(tab.editing).not.toContain("takeOver");
});

// WCAG 2.4.3: the notice and its button go, so the focus moves to the page's heading.
test("confirming takes over editing, the notice goes, and the focus moves to the page's heading", async () => {
  const tab = await secondTab(COURSE.noticeConfirm);
  act(() =>
    root.render(
      <>
        <h1 tabIndex={-1}>Context diagram</h1>
        <EditingNotice />
      </>,
    ),
  );
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByText("This project is open in another tab.")).not.toBeInTheDocument();
  expect(tab.editing.filter((action) => action === "takeOver")).toHaveLength(1);
  await expect.element(page.getByRole("heading", { level: 1, name: "Context diagram" })).toHaveFocus();
});

test("a takeover that fails says why in plain words, and the notice stays", async () => {
  const tab = await secondTab(COURSE.noticeFailed);
  show();
  tab.answer({ status: 404, body: { code: "notFound" } });
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Editing was not taken over: this project was not found.");
  expect(tab.editing).toContain("takeOver");
  await expect.element(takeOverButton()).toBeEnabled();
  // WCAG 2.4.3: the focus is back on the button, beside the sentence that says why.
  await expect.element(takeOverButton()).toHaveFocus();

  tab.answer("network");
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Editing was not taken over: the server could not be reached. Try again in a moment.");
});

// WCAG 2.4.3: a disabled button would drop the focus to the page, so it stays focusable.
test("the button says it is working, keeps the focus and ignores presses while the takeover is on its way", async () => {
  const tab = await secondTab(COURSE.noticeBusy);
  show();
  tab.answer("never");
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  const busy = page.getByRole("button", { name: "Taking over…" });
  await expect.element(busy).toHaveFocus();
  await expect.element(busy).toHaveAttribute("aria-disabled", "true");
  await userEvent.keyboard("{Enter}");
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(tab.editing.filter((action) => action === "takeOver")).toHaveLength(1);
});

test("a tab out of step offers Reload project, which reloads", async () => {
  const tab = await fakeLaunch(`/courses/${COURSE.noticeSync}/`, routes);
  show();
  tab.answer({ status: 409, body: { code: "outOfOrder", expected: 99 } });
  act(() => edit(tab, "Late"));
  await expect.element(page.getByText("This tab is out of step with the saved project.")).toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Reload project" }));
  expect(tab.reload).toHaveBeenCalledOnce();
});
