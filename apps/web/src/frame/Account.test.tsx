// The account button at the end of the top bar: the person's initials, and a menu that
// names them and holds the colour mode (docs/mockups/STYLES.md, "Chosen").
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { colourMode, setColourMode } from "../theme/colourMode.ts";
import "../theme/theme.css";
import { Account } from "./Account.tsx";
import "./frame.css";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  vi.restoreAllMocks();
  // The choice is kept in this browser; later test files expect none.
  localStorage.removeItem("diagramble.colour-mode");
  delete document.documentElement.dataset.theme;
});

/** Renders the button over a server that answers `GET /api/me` with `me`, or fails when `me` is an error. */
function open(me: { name: string; login: string } | Error): void {
  vi.spyOn(window, "fetch").mockImplementation(async (input) => {
    if (String(input) !== "/api/me") throw new Error(`unexpected request ${String(input)}`);
    if (me instanceof Error) throw me;
    return new Response(JSON.stringify(me), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Account />));
  closers.push(() => {
    act(() => root.unmount());
    host.remove();
  });
}

const button = (name: string | RegExp = /^Account/) => page.getByRole("button", { name });

test("the button shows the initials and names the person; its menu shows the name and login", async () => {
  open({ name: "Sam Student", login: "sam.student" });
  await expect.element(button("Account: Sam Student")).toHaveTextContent("SS");
  await userEvent.click(button());
  const menu = page.getByRole("menu", { name: "Account: Sam Student" });
  await expect.element(menu).toBeInTheDocument();
  await expect.element(page.getByText("Sam Student", { exact: true })).toBeVisible();
  await expect.element(page.getByText("sam.student", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("group", { name: "Colour mode" })).toBeInTheDocument();
});

test("choosing Dark sets the mode, checks it, and closes the menu", async () => {
  setColourMode("light");
  open({ name: "Sam Student", login: "sam.student" });
  await userEvent.click(button("Account: Sam Student"));
  await expect.element(page.getByRole("menuitemradio", { name: "Light" })).toBeChecked();
  await userEvent.click(page.getByRole("menuitemradio", { name: "Dark" }));
  expect(colourMode()).toBe("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await userEvent.click(button());
  await expect.element(page.getByRole("menuitemradio", { name: "Dark" })).toBeChecked();
  await expect.element(page.getByRole("menuitemradio", { name: "Light" })).not.toBeChecked();
});

// WCAG 2.1.1 and 2.4.3: the menu opens and closes from the keyboard, and the focus comes back.
test("Enter opens the menu on its first item, the arrows move, and Escape returns the focus to the button", async () => {
  setColourMode("dark");
  open({ name: "Sam Student", login: "sam.student" });
  await expect.element(button("Account: Sam Student")).toBeInTheDocument();
  (button().element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("menuitemradio", { name: "Light" })).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(page.getByRole("menuitemradio", { name: "Dark" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await expect.element(button()).toHaveFocus();
  expect(colourMode()).toBe("dark");
});

test("Tab leaves the open menu, as it leaves the browser's own, and closes it", async () => {
  open({ name: "Sam Student", login: "sam.student" });
  await userEvent.click(button("Account: Sam Student"));
  await expect.element(page.getByRole("menu")).toBeInTheDocument();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(page.getByRole("menuitemradio", { name: "Light" })).toHaveFocus();
  await userEvent.keyboard("{Tab}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await expect.element(button()).toHaveFocus();
});

test("a password account with no display name is named and lettered by its login", async () => {
  open({ name: "", login: "sam.student" });
  await expect.element(button("Account: sam.student")).toHaveTextContent("SS");
  await userEvent.click(button());
  await expect.element(page.getByText("sam.student", { exact: true })).toBeVisible();
});

test("when the server does not say who it is, the button shows a figure and the menu still sets the mode", async () => {
  open(new TypeError("Failed to fetch"));
  const plain = button("Account");
  await expect.element(plain).toBeInTheDocument();
  await vi.waitFor(() => expect(window.fetch).toHaveBeenCalled());
  expect(plain.element().textContent).toBe("");
  expect(plain.element().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  await userEvent.click(plain);
  await expect.element(page.getByRole("menu", { name: "Account" })).toBeInTheDocument();
  await userEvent.click(page.getByRole("menuitemradio", { name: "Dark" }));
  expect(colourMode()).toBe("dark");
});

// WCAG 2.5.8: a target of at least 24 by 24 pixels.
test("the button is at least 24 pixels square", async () => {
  open({ name: "Sam Student", login: "sam.student" });
  await expect.element(button("Account: Sam Student")).toBeInTheDocument();
  const box = button().element().getBoundingClientRect();
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(24);
});
