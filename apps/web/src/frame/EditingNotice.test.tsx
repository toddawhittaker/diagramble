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
  await fakeLaunch("/courses/notice-none/", routes);
  show();
  expect(host.textContent).toBe("");
});

test("a read-only tab says the project is open in another tab and may be out of date", async () => {
  await secondTab("notice-read-only");
  show();
  await expect.element(page.getByText("This project is open in another tab.")).toBeInTheDocument();
  await expect.element(page.getByText(/may be out of date/)).toBeInTheDocument();
  await expect.element(takeOverButton()).toBeEnabled();
});

test("Take over editing asks first, and Cancel takes nothing", async () => {
  const tab = await secondTab("notice-cancel");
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
  const tab = await secondTab("notice-escape");
  show();
  await userEvent.click(takeOverButton());
  await expect.element(dialog()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(tab.editing).not.toContain("takeOver");
});

test("confirming takes over editing, and the notice goes", async () => {
  const tab = await secondTab("notice-confirm");
  show();
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByText("This project is open in another tab.")).not.toBeInTheDocument();
  expect(tab.editing.filter((action) => action === "takeOver")).toHaveLength(1);
});

test("a takeover that fails says why in plain words, and the notice stays", async () => {
  const tab = await secondTab("notice-failed");
  show();
  tab.answer({ status: 404, body: { code: "notFound" } });
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Editing was not taken over: this project was not found.");
  expect(tab.editing).toContain("takeOver");
  await expect.element(takeOverButton()).toBeEnabled();

  tab.answer("network");
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Editing was not taken over: the server could not be reached. Try again in a moment.");
});

test("the button says it is working while the takeover is on its way", async () => {
  const tab = await secondTab("notice-busy");
  show();
  tab.answer("never");
  await userEvent.click(takeOverButton());
  await userEvent.click(dialog().getByRole("button", { name: "Take over editing" }));
  await expect.element(page.getByRole("button", { name: "Taking over…" })).toBeDisabled();
});

test("a tab out of step offers Reload project, which reloads", async () => {
  const tab = await fakeLaunch("/courses/notice-sync/", routes);
  show();
  tab.answer({ status: 409, body: { code: "outOfOrder", expected: 99 } });
  act(() => edit(tab, "Late"));
  await expect.element(page.getByText("This tab is out of step with the saved project.")).toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Reload project" }));
  expect(tab.reload).toHaveBeenCalledOnce();
});
