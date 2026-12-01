import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { routes } from "../routes.tsx";
import { store } from "../store/store.ts";
import { setColourMode } from "../theme/colourMode.ts";
import "../theme/theme.css";

// The project's name in the top bar and its pencil (SPEC.md sections 3.7 and 4.1,
// renameProject). Each test file has its own store, which starts as "Untitled project".

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  while (store.getSession().undo.length > 0) store.dispatch({ type: "undo" });
  store.getSession().doc.settings.name = "Untitled project";
  localStorage.removeItem("diagramble.colour-mode");
  delete document.documentElement.dataset.theme;
});

function open(): void {
  const topId = store.getSession().doc.settings.topDiagramId;
  const router = createMemoryRouter(routes(store), { initialEntries: [`/diagrams/${topId}`] });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<RouterProvider router={router} />));
  closers.push(() => {
    act(() => root.unmount());
    host.remove();
  });
}

const banner = () => page.getByRole("banner");
const pencil = () => banner().getByRole("button", { name: "Rename project" });
const field = () => banner().getByRole("textbox", { name: "Project name" });
const name = () => store.getSession().doc.settings.name;

test("the pencil turns the name into a field that holds the name, selected", async () => {
  open();
  await userEvent.click(pencil());
  await expect.element(field()).toHaveValue("Untitled project");
  await expect.element(field()).toHaveFocus();
  const input = field().element() as HTMLInputElement;
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, "Untitled project".length]);
  await expect.element(banner().getByRole("button", { name: "Save" })).toBeInTheDocument();
  await expect.element(banner().getByRole("button", { name: "Cancel" })).toBeInTheDocument();
});

test("Save renames the project, shows the new name and gives the focus back to the pencil", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "  Campus Bikes ");
  await userEvent.click(banner().getByRole("button", { name: "Save" }));
  expect(name()).toBe("Campus Bikes");
  await expect.element(banner().getByText("Campus Bikes")).toBeInTheDocument();
  await expect.element(field()).not.toBeInTheDocument();
  await expect.element(pencil()).toHaveFocus();
});

test("Enter saves", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "Library");
  await userEvent.keyboard("{Enter}");
  expect(name()).toBe("Library");
  await expect.element(pencil()).toHaveFocus();
});

test("Undo takes the rename back", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "Library");
  await userEvent.keyboard("{Enter}");
  await userEvent.click(page.getByRole("button", { name: "Undo" }));
  expect(name()).toBe("Untitled project");
  await expect.element(banner().getByText("Untitled project")).toBeInTheDocument();
});

test("Escape cancels, keeps the name and returns the focus to the pencil", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "Something else");
  await userEvent.keyboard("{Escape}");
  expect(name()).toBe("Untitled project");
  expect(store.getSession().undo).toHaveLength(0);
  await expect.element(field()).not.toBeInTheDocument();
  await expect.element(pencil()).toHaveFocus();
});

test("Cancel closes the field without a change", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "Something else");
  await userEvent.click(banner().getByRole("button", { name: "Cancel" }));
  expect(name()).toBe("Untitled project");
  await expect.element(pencil()).toHaveFocus();
});

test("saving the name it already has closes the field and leaves Undo empty", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.keyboard("{Enter}");
  await expect.element(field()).not.toBeInTheDocument();
  expect(store.getSession().undo).toHaveLength(0);
});

test("an empty name is refused next to the field, announced, and the field stays open", async () => {
  open();
  await userEvent.click(pencil());
  await userEvent.fill(field(), "   ");
  await userEvent.keyboard("{Enter}");
  const alert = banner().getByRole("alert");
  await expect.element(alert).toHaveTextContent("A project needs a name that is not empty.");
  await expect.element(field()).toHaveAttribute("aria-invalid", "true");
  await expect.element(field()).toHaveAttribute("aria-describedby", alert.element().id);
  expect(name()).toBe("Untitled project");

  // A second refusal makes the alert again, so it is announced again.
  const first = alert.element();
  await userEvent.keyboard("{Enter}");
  expect(banner().getByRole("alert").element()).not.toBe(first);

  // Fixing the name and saving works from the same field.
  await userEvent.fill(field(), "Library");
  await userEvent.keyboard("{Enter}");
  expect(name()).toBe("Library");
  await expect.element(banner().getByRole("alert")).not.toBeInTheDocument();
});

// WCAG 1.4.12: the refusal stays whole when a reader widens the text's spacing.
test("the refusal is not clipped under wider text spacing", async () => {
  open();
  const spacing = document.createElement("style");
  spacing.textContent = "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }";
  document.head.append(spacing);
  closers.push(() => spacing.remove());
  await userEvent.click(pencil());
  await userEvent.fill(field(), "   ");
  await userEvent.keyboard("{Enter}");
  const alert = banner().getByRole("alert").element() as HTMLElement;
  expect(alert.getClientRects().length).toBeGreaterThan(0);
  expect(alert.scrollHeight).toBeLessThanOrEqual(alert.clientHeight);
});

test("a project with no name shows 'Untitled project' in muted text, with the same pencil", async () => {
  store.getSession().doc.settings.name = "";
  open();
  const text = banner().getByText("Untitled project");
  await expect.element(text).toBeInTheDocument();
  expect(getComputedStyle(text.element()).color).not.toBe(getComputedStyle(document.body).color);
  expect(text.element().classList.contains("topbar-project-empty")).toBe(true);
  await userEvent.click(pencil());
  await expect.element(field()).toHaveValue("");

  // Saving the empty field is refused, not silently closed.
  await userEvent.keyboard("{Enter}");
  await expect.element(banner().getByRole("alert")).toBeInTheDocument();
  await userEvent.fill(field(), "Clinic");
  await userEvent.keyboard("{Enter}");
  expect(name()).toBe("Clinic");
  await expect.element(banner().getByText("Clinic")).toBeInTheDocument();
});

test.each(["light", "dark"] as const)("the pencil and the field are at least 24 pixels and readable in %s", async (mode) => {
  setColourMode(mode);
  open();
  const button = pencil().element().getBoundingClientRect();
  expect(button.width).toBeGreaterThanOrEqual(24);
  expect(button.height).toBeGreaterThanOrEqual(24);
  expect(pencil().element().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  await userEvent.click(pencil());
  for (const control of [banner().getByRole("button", { name: "Save" }), banner().getByRole("button", { name: "Cancel" }), field()]) {
    const box = control.element().getBoundingClientRect();
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(box.width).toBeGreaterThanOrEqual(24);
  }
  // The field sits inside the 48-pixel top bar.
  const bar = banner().element().getBoundingClientRect();
  const input = field().element().getBoundingClientRect();
  expect(input.top).toBeGreaterThanOrEqual(bar.top);
  expect(input.bottom).toBeLessThanOrEqual(bar.bottom);
});
