// Sign out (docs/SPEC.md section 1, "Sign-in"): a form that posts to /sign-out, shown to a
// password account and never inside a Canvas launch.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createFakeApi } from "../../dev/fake-api.ts";
import { endLaunches, fakeLaunch } from "./fake-launch.ts";
import { SignOut } from "./SignOut.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// One course for each test, each a UUID, which the save routes require.
const COURSE = {
  signOutCanvas: "5d86d138-82c8-4dd3-8a98-0af091372a1c",
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  endLaunches();
});

test("a password account's Sign out posts to /sign-out", async () => {
  await fakeLaunch("/", createFakeApi());
  act(() => root.render(<SignOut />));
  const sent: Array<{ method: string; action: string }> = [];
  // The test page stays put: the submission is recorded, not sent.
  const record = (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    sent.push({ method: form.method, action: new URL(form.action).pathname });
  };
  document.addEventListener("submit", record);
  try {
    await userEvent.click(page.getByRole("button", { name: "Sign out" }));
    await expect.poll(() => sent).toEqual([{ method: "post", action: "/sign-out" }]);
  } finally {
    document.removeEventListener("submit", record);
  }
});

test("a Canvas launch shows no Sign out", async () => {
  await fakeLaunch(`/courses/${COURSE.signOutCanvas}/`, createFakeApi());
  act(() => root.render(<SignOut />));
  expect(host.textContent).toBe("");
  await expect.element(page.getByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
});
