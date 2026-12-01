// Sign out (docs/SPEC.md section 1, "Sign-in"): a form that posts to /sign-out, shown to a
// password account and never inside a Canvas launch. The tab gives up its editing lease
// first (SPEC.md section 3.9), so signing straight back in may edit.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createFakeApi } from "../../dev/fake-api.ts";
import "../theme/theme.css";
import { endLaunches, fakeLaunch, type FakeLaunch } from "./fake-launch.ts";
import { SignOut } from "./SignOut.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// One course for each test, each a UUID, which the save routes require.
const COURSE = {
  signOutCanvas: "5d86d138-82c8-4dd3-8a98-0af091372a1c",
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
// Each submission, with the editing requests sent before it. The test page stays put.
let sent: Array<{ action: string; editingBefore: string[] }>;
let launch: FakeLaunch | null;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  sent = [];
  launch = null;
  vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(function (this: HTMLFormElement) {
    expect(this.method).toBe("post");
    sent.push({ action: new URL(this.action).pathname, editingBefore: [...(launch?.editing ?? [])] });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => root.unmount());
  host.remove();
  endLaunches();
});

const signOut = () => page.getByRole("button", { name: "Sign out" });

test("Sign out gives up the editing lease, then posts to /sign-out", async () => {
  launch = await fakeLaunch("/", createFakeApi());
  act(() => root.render(<SignOut />));
  await userEvent.click(signOut());
  await expect.poll(() => sent).toEqual([{ action: "/sign-out", editingBefore: ["release"] }]);
});

test("a release with no answer holds sign-out up for two seconds at most", async () => {
  launch = await fakeLaunch("/", createFakeApi());
  act(() => root.render(<SignOut />));
  launch.answer("never");
  await userEvent.click(signOut());
  expect(launch.editing).toEqual(["release"]);
  expect(sent).toEqual([]);
  // The button says it is waiting, keeps the focus and ignores a second press.
  const waiting = page.getByRole("button", { name: "Signing out…" });
  await expect.element(waiting).toHaveFocus();
  await expect.element(waiting).toHaveAttribute("aria-disabled", "true");
  await expect.element(waiting).toHaveAttribute("data-pending", "true");
  await expect.element(signOut()).not.toBeInTheDocument();
  expect(getComputedStyle(waiting.element()).cursor).toBe("progress");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => sent, { timeout: 3000 }).toEqual([{ action: "/sign-out", editingBefore: ["release"] }]);
});

test("a read-only tab holds no lease, so it signs out without a release", async () => {
  const routes = createFakeApi();
  await fakeLaunch("/", routes);
  launch = await fakeLaunch("/", routes);
  const before = launch.editing.length;
  act(() => root.render(<SignOut />));
  await userEvent.click(signOut());
  await expect.poll(() => sent).toHaveLength(1);
  expect(launch.editing.slice(before)).toEqual([]);
});

test("a Canvas launch shows no Sign out", async () => {
  await fakeLaunch(`/courses/${COURSE.signOutCanvas}/`, createFakeApi());
  act(() => root.render(<SignOut />));
  expect(host.textContent).toBe("");
  await expect.element(signOut()).not.toBeInTheDocument();
});
