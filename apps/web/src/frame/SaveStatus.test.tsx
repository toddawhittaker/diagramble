// The save status in the top bar (docs/mockups/BRIEFS.md 1.1, docs/SPEC.md section 3.9):
// its words for each save state, Retry where sending again helps, and a status region that
// speaks once for each state that needs it, never for an ordinary save.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createFakeApi, type FakeHandler } from "../../dev/fake-api.ts";
import { edit, endLaunches, fakeLaunch } from "./fake-launch.ts";
import { SaveStatus } from "./SaveStatus.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// One course for each test, each a UUID, which the save routes require.
const COURSE = {
  statusSaved: "faac2646-74a7-456d-8433-b44ff135181e",
  statusSaving: "8e715c01-8b43-4cab-8045-d5d266cf6a4c",
  statusOffline: "901dcc38-4214-4eb0-8e02-970b00ade661",
  statusUnopened: "710d2857-df8c-4168-81e6-e348a3a004b0",
  statusRetry: "180f8d98-b8d4-41e1-80b6-189d25a6e231",
  statusCanvas: "ad660b32-2c8d-488c-8f23-7580968a65d8",
  statusDropped: "b557d6bf-7477-44ae-80d7-009bbd18eb77",
  statusSync: "a5830201-7a82-407b-81dc-e45366f7ee2a",
  statusGone: "d8cfb936-4e6e-4bc4-8f79-3dd556263050",
  statusLarge: "48493bee-52ba-405d-8604-468196369598",
  statusUnopenedOut: "3f0c6a51-7b2e-4d8a-9c14-6e5b2a7d0f93",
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

const show = () => act(() => root.render(<SaveStatus />));
const spoken = () => page.elementLocator(host.querySelector("[aria-live=polite]") as HTMLElement);

test("a saved project shows the local time it was saved, in muted text, and says nothing aloud", async () => {
  await fakeLaunch(`/courses/${COURSE.statusSaved}/`, routes);
  show();
  const line = page.getByText(/^Saved \d{1,2}:\d{2}/);
  await expect.element(line).toBeInTheDocument();
  expect(line.element().className).toBe("save-status-quiet");
  const time = line.element().querySelector("time");
  expect(Number.isNaN(Date.parse(time?.dateTime ?? ""))).toBe(false);
  // The brief's lower-case form, "9:32 pm", where the locale has a day period.
  expect(time?.textContent).toBe(time?.textContent?.toLowerCase());
  await expect.element(spoken()).toHaveTextContent("");
});

test("a change on its way shows Saving…, and an ordinary save is never announced", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusSaving}/`, routes);
  show();
  edit(launch, "First");
  await expect.element(page.getByText(/^Saved /)).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("");
  launch.answer("never");
  act(() => edit(launch, "Second"));
  await expect.element(page.getByText("Saving…")).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("");
});

test("offline after opening counts the changes waiting, and they go once the connection is back", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusOffline}/`, routes);
  show();
  launch.answer("network");
  act(() => {
    edit(launch, "One");
    edit(launch, "Two");
  });
  await expect.element(page.getByText(/^Not saved — offline\. 2 changes waiting/)).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("Not saved: offline. Your changes are kept in this tab.");
  // Nothing for the student to press: the queue sends again by itself.
  await expect.element(page.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();

  launch.answer("routes");
  act(() => void launch.page.dispatchEvent(new Event("online")));
  await expect.element(page.getByText(/^Saved /)).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("All changes saved.");
});

test("a project that could not open offers Retry, which opens it", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusUnopened}/`, routes, "network");
  show();
  await expect.element(page.getByText(/^Not opened — offline\./)).toBeInTheDocument();
  // Nothing opened, so nothing is said to be kept.
  await expect.element(spoken()).toHaveTextContent("Not opened: offline. The project could not be reached.");
  launch.answer("routes");
  await userEvent.click(page.getByRole("button", { name: "Retry" }));
  await expect.element(page.getByText(/^Saved /)).toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

test("signed out, Retry sends the waiting changes once the student has signed in again", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusRetry}/`, routes);
  show();
  launch.answer({ status: 401 });
  act(() => edit(launch, "Kept"));
  await expect.element(page.getByText(/^Not saved — signed out\./)).toBeInTheDocument();
  launch.answer("routes");
  await userEvent.click(page.getByRole("button", { name: "Retry" }));
  await expect.element(page.getByText(/^Saved /)).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("All changes saved.");
});

test("signed out, a password account is offered sign-in in a new tab and Retry", async () => {
  const launch = await fakeLaunch("/", routes);
  show();
  launch.answer({ status: 401 });
  act(() => edit(launch, "Mine"));
  await expect.element(page.getByText(/^Not saved — signed out\./)).toBeInTheDocument();
  const link = page.getByRole("link", { name: "sign in again (opens in a new tab)" });
  await expect.element(link).toHaveAttribute("href", "/sign-in");
  await expect.element(link).toHaveAttribute("target", "_blank");
  await expect.element(page.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("Not saved: signed out. Your changes are kept in this tab until you sign in again.");
});

test("a project that never opened because the student is signed out says it did not open", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusUnopenedOut}/`, routes, { status: 401 });
  show();
  await expect.element(page.getByText(/^Not opened — signed out\. The project opens once you launch Diagramble again from Canvas, then choose Retry\./)).toBeInTheDocument();
  expect(host.textContent).not.toMatch(/kept in this tab/);
  await expect.element(spoken()).toHaveTextContent("Not opened: signed out. The project opens once you sign in again.");
  launch.answer("routes");
  await userEvent.click(page.getByRole("button", { name: "Retry" }));
  await expect.element(page.getByText(/^Saved /)).toBeInTheDocument();
});

test("signed out, a Canvas account is told to launch Diagramble again from Canvas", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusCanvas}/`, routes);
  show();
  launch.answer({ status: 401 });
  act(() => edit(launch, "Mine"));
  await expect.element(page.getByText(/launch Diagramble again from Canvas, then choose Retry\./)).toBeInTheDocument();
  await expect.element(page.getByRole("link")).not.toBeInTheDocument();
});

test("changes dropped when another tab took over are counted", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusDropped}/`, routes);
  show();
  launch.answer({ status: 409, body: { code: "notEditing" } });
  act(() => edit(launch, "Lost"));
  await expect.element(page.getByText("Read-only in this tab")).toBeInTheDocument();
  await expect.element(page.getByText("1 change made in this tab was not saved.")).toBeInTheDocument();
  // WCAG 4.1.3: the lost change is said as well as shown.
  await expect.element(spoken()).toHaveTextContent(
    "Read-only: this project is open in another tab. 1 change made in this tab was not saved.",
  );
});

test("out of step with the saved project says the change is not saved", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusSync}/`, routes);
  show();
  launch.answer({ status: 409, body: { code: "outOfOrder", expected: 99 } });
  act(() => edit(launch, "Late"));
  await expect.element(page.getByText(/— out of step with the saved project/)).toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

test("a project that was not found says so", async () => {
  await fakeLaunch(`/courses/${COURSE.statusGone}/`, routes, { status: 404, body: { code: "notFound" } });
  show();
  await expect.element(page.getByText(/— this project was not found/)).toBeInTheDocument();
  await expect.element(spoken()).toHaveTextContent("Not saved: this project was not found.");
});

test("a project over its size limit says so", async () => {
  const launch = await fakeLaunch(`/courses/${COURSE.statusLarge}/`, routes);
  show();
  launch.answer({ status: 413, body: { code: "tooLarge" } });
  act(() => edit(launch, "Big"));
  await expect.element(page.getByText(/— the project has reached its size limit/)).toBeInTheDocument();
});
