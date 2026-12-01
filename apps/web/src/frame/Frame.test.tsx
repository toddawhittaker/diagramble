import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, type DataRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createFakeApi } from "../../dev/fake-api.ts";
import { routes } from "../routes.tsx";
import { dispatch, store } from "../store/store.ts";
import { setColourMode } from "../theme/colourMode.ts";
import "../theme/theme.css";
import { endLaunches, fakeLaunch } from "./fake-launch.ts";
import { FOCUS_HEADING } from "./view.ts";

// BRIEFS 1.1 and the frame's landmarks: a header (top bar), a nav (navigator) and the main
// area with the page header. Undo and Redo go through dispatch (SPEC.md 3.6, 4.1).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
  // Back to the new project. Each test file has its own store, and the next edit clears Redo.
  while (store.getSession().undo.length > 0) dispatch({ type: "undo" });
});

function top(): string {
  const id = store.getSession().doc.settings.topDiagramId;
  if (id === null) throw new Error("no top diagram");
  return id;
}

function processZero(): string {
  const p = Object.values(store.getSession().doc.elements).find((e) => e.kind === "process");
  if (p === undefined) throw new Error("no process 0");
  return p.id;
}

/** Opens the frame at `path`; `fill` gives it the whole window, as the app's root has. */
function open(path: string, fill = false): DataRouter {
  const router = createMemoryRouter(routes(store), { initialEntries: [path] });
  const host = document.createElement("div");
  if (fill) host.style.blockSize = "100vh";
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<RouterProvider router={router} />));
  closers.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return router;
}

/** Expands process 0 into Level 0, adds process 1 there and expands it too. */
let made = 0;
function twoLevels(): { level0: string; level1: string; proc1: string } {
  made++;
  const level0 = `lvl0x${made}`;
  const level1 = `lvl1x${made}`;
  const proc1 = `proc1x${made}`;
  const run = (command: Parameters<typeof dispatch>[0]) => {
    const result = dispatch(command);
    if (!result.ok) throw new Error(result.message);
  };
  run({ type: "expandProcess", args: { processId: processZero(), diagramId: level0, flowIds: {}, occurrenceIds: {} } });
  run({
    type: "addProcess",
    args: { id: proc1, occurrenceId: `o-${proc1}`, diagramId: level0, name: "Schedule Appointment", x: 0, y: 0, width: 160, height: 120 },
  });
  run({ type: "expandProcess", args: { processId: proc1, diagramId: level1, flowIds: {}, occurrenceIds: {} } });
  return { level0, level1, proc1 };
}

// First, while this file's store has no history at all.
test("Undo and Redo are disabled while there is nothing to undo or redo", async () => {
  open(`/diagrams/${top()}`);
  await expect.element(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Redo" })).toBeDisabled();
});

test("the frame has a banner, a navigator and a main area", async () => {
  open(`/diagrams/${top()}`);
  await expect.element(page.getByRole("banner")).toBeInTheDocument();
  await expect.element(page.getByRole("navigation", { name: "Diagrams" })).toBeInTheDocument();
  await expect.element(page.getByRole("main")).toBeInTheDocument();
});

// The whole project's findings sit beside the open view (docs/SPEC.md section 2).
test("the frame holds the findings list beside the main area", async () => {
  open(`/diagrams/${top()}`);
  const aside = page.getByRole("complementary", { name: /^Findings \d+$/ });
  await expect.element(aside.getByRole("heading", { level: 2, name: /^Findings \d+$/ })).toBeInTheDocument();
  expect(page.getByRole("main").element().contains(aside.element())).toBe(false);
});

// WCAG 2.4.11 and 1.4.10: the main area and the findings never cover each other, beside
// or under, with or without the notice, at a laptop's and a tablet's width.
const SIZES = [
  { width: 1280, beside: true },
  { width: 768, beside: false },
] as const;
const NOTICE_COURSE = "e3b4c2a1-6d5f-4e8a-9b70-1c2d3e4f5a6b";

for (const { width, beside } of SIZES) {
  for (const notice of [false, true]) {
    test(`at ${width} by 800 ${notice ? "with" : "without"} the notice, the main area and the findings do not overlap`, async () => {
      await page.viewport(width, 800);
      if (notice) {
        // A second tab on one project is read-only, so the notice shows.
        const routes = createFakeApi();
        await fakeLaunch(`/courses/${NOTICE_COURSE}/`, routes);
        await fakeLaunch(`/courses/${NOTICE_COURSE}/`, routes);
        closers.push(endLaunches);
      }
      open(`/diagrams/${top()}`, true);
      const noticeText = page.getByText("This project is open in another tab.");
      if (notice) await expect.element(noticeText).toBeVisible();
      else await expect.element(noticeText).not.toBeInTheDocument();
      await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
      const main = page.getByRole("main").element().getBoundingClientRect();
      const aside = page.getByRole("complementary").element();
      const panel = aside.getBoundingClientRect();
      if (beside) expect(main.right).toBeLessThanOrEqual(panel.left);
      else expect(main.bottom).toBeLessThanOrEqual(panel.top);
      // What shows just inside the panel's top corner is the panel, not the canvas.
      const hit = document.elementFromPoint(panel.left + 24, panel.top + 12);
      expect(aside.contains(hit)).toBe(true);
      expect(panel.bottom).toBeLessThanOrEqual(800);
    });
  }
}

// WCAG 1.4.10: folded, the strip keeps to the window, so the page never scrolls and the top
// bar stays in view, with or without the notice, beside or under the main area.
for (const { width } of SIZES) {
  for (const notice of [false, true]) {
    test(`at ${width} by 800 ${notice ? "with" : "without"} the notice, the folded findings keep the page to the window`, async () => {
      await page.viewport(width, 800);
      localStorage.setItem("diagramble.findings-panel", JSON.stringify({ folded: true }));
      closers.push(() => localStorage.removeItem("diagramble.findings-panel"));
      if (notice) {
        const routes = createFakeApi();
        await fakeLaunch(`/courses/${NOTICE_COURSE}/`, routes);
        await fakeLaunch(`/courses/${NOTICE_COURSE}/`, routes);
        closers.push(endLaunches);
      }
      open(`/diagrams/${top()}`, true);
      const noticeText = page.getByText("This project is open in another tab.");
      if (notice) await expect.element(noticeText).toBeVisible();
      await expect.element(page.getByRole("button", { name: /^Findings \d+$/ })).toHaveAttribute("aria-expanded", "false");
      expect(document.documentElement.scrollHeight).toBe(window.innerHeight);
      expect(page.getByRole("complementary").element().getBoundingClientRect().bottom).toBeLessThanOrEqual(800);
    });
  }
}

// The separator's 24-pixel target lies wholly in the panel, so it never covers the main
// area or its scrollbar.
for (const { width } of SIZES) {
  test(`at ${width} by 800 the separator's target does not reach into the main area`, async () => {
    await page.viewport(width, 800);
    localStorage.removeItem("diagramble.findings-panel");
    open(`/diagrams/${top()}`, true);
    const target = page.getByRole("separator", { name: "Findings size" }).element().getBoundingClientRect();
    const main = page.getByRole("main").element().getBoundingClientRect();
    const overlaps = target.left < main.right && main.left < target.right && target.top < main.bottom && main.top < target.bottom;
    expect(overlaps).toBe(false);
    // Nor does it cover the heading's chevron and words, or the start of a finding's text.
    const toggle = page.getByRole("button", { name: /^Findings \d+$/ }).element();
    const clear = (r: DOMRect) => (width === 1280 ? r.left >= target.right : r.top >= target.bottom);
    const words = document.createRange();
    words.selectNodeContents(toggle);
    expect(clear(words.getBoundingClientRect())).toBe(true);
    const finding = document.querySelector(".finding-tags, .findings-none");
    if (width === 1280 && finding) {
      const text = document.createRange();
      text.selectNodeContents(finding);
      expect(text.getBoundingClientRect().left).toBeGreaterThanOrEqual(target.right);
    }
  });
}

test("the findings fold to a strip beside the main area, which widens to take the room", async () => {
  await page.viewport(1280, 800);
  localStorage.removeItem("diagramble.findings-panel");
  closers.push(() => localStorage.removeItem("diagramble.findings-panel"));
  open(`/diagrams/${top()}`, true);
  const aside = page.getByRole("complementary").element();
  const main = page.getByRole("main").element();
  expect(aside.getBoundingClientRect().width).toBe(320);
  const mainBefore = main.getBoundingClientRect().width;
  await userEvent.click(page.getByRole("button", { name: /^Findings \d+$/ }));
  // A strip as wide as its heading: room for the word, the count and the toggle.
  const strip = aside.getBoundingClientRect();
  expect(strip.width).toBeGreaterThanOrEqual(32);
  expect(strip.width).toBeLessThan(64);
  const toggle = page.getByRole("button", { name: /^Findings \d+$/ }).element().getBoundingClientRect();
  expect(toggle.left).toBeGreaterThanOrEqual(strip.left);
  expect(toggle.right).toBeLessThanOrEqual(strip.right);
  expect(main.getBoundingClientRect().width).toBeGreaterThan(mainBefore + 250);
  await expect.element(page.getByRole("button", { name: /^Findings \d+$/ })).toBeVisible();
});

test("under the main area the findings take the height the separator gives them", async () => {
  await page.viewport(768, 800);
  localStorage.removeItem("diagramble.findings-panel");
  closers.push(() => localStorage.removeItem("diagramble.findings-panel"));
  open(`/diagrams/${top()}`, true);
  const aside = page.getByRole("complementary").element();
  expect(Math.round(aside.getBoundingClientRect().height)).toBe(224);
  (page.getByRole("separator", { name: "Findings size" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{End}");
  expect(Math.round(aside.getBoundingClientRect().height)).toBe(400);
  expect(page.getByRole("main").element().getBoundingClientRect().bottom).toBeLessThanOrEqual(aside.getBoundingClientRect().top);
});

// A frame with no launch has no course, so the password account's Sign out shows.
test("the top bar ends with Sign out for a password account", async () => {
  open(`/diagrams/${top()}`);
  await expect.element(page.getByRole("banner").getByRole("button", { name: "Sign out" })).toBeInTheDocument();
});

test("the top bar names the product and the project", async () => {
  open(`/diagrams/${top()}`);
  const banner = page.getByRole("banner");
  await expect.element(banner.getByRole("img", { name: "Diagramble" })).toBeInTheDocument();
  await expect.element(banner.getByText("Untitled project")).toBeInTheDocument();
  await expect.element(banner.getByRole("radiogroup", { name: "Colour mode" })).toBeInTheDocument();
});

test("the navigator nests each diagram under the one it expands, and marks the open one", async () => {
  const { level1 } = twoLevels();
  open(`/diagrams/${level1}`);
  const nav = page.getByRole("navigation", { name: "Diagrams" });
  await expect.element(nav.getByRole("link", { name: "1 Schedule Appointment" })).toBeInTheDocument();

  // Each list item holds its link, then the list of the diagrams below it.
  const items = nav.element().querySelectorAll("li");
  const tree = [...items].map((li) => {
    let depth = 0;
    for (let el = li.parentElement; el !== null && el !== nav.element(); el = el.parentElement) {
      if (el.tagName === "UL") depth++;
    }
    return `${depth}:${li.querySelector(":scope > a")?.textContent ?? ""}`;
  });
  expect(tree).toEqual(["1:Context diagram", "2:Level 0", "3:1 Schedule Appointment"]);

  const current = nav.element().querySelectorAll("[aria-current='page']");
  expect([...current].map((a) => a.textContent)).toEqual(["1 Schedule Appointment"]);
});

test("a navigator row keeps the view that is open", async () => {
  const { level0 } = twoLevels();
  open(`/diagrams/${level0}/outline`);
  const link = page.getByRole("navigation", { name: "Diagrams" }).getByRole("link", { name: "Context diagram" });
  await expect.element(link).toHaveAttribute("href", `/diagrams/${top()}/outline`);
});

test("the page header shows the breadcrumb, the title and the view switch", async () => {
  const { level0, level1 } = twoLevels();
  open(`/diagrams/${level1}`);
  const main = page.getByRole("main");
  await expect.element(main.getByRole("heading", { level: 1, name: "1 Schedule Appointment" })).toBeInTheDocument();
  const crumbs = main.getByRole("navigation", { name: "Breadcrumb" });
  await expect.element(crumbs.getByRole("link", { name: "Context diagram" })).toHaveAttribute("href", `/diagrams/${top()}`);
  await expect.element(crumbs.getByRole("link", { name: "Level 0" })).toHaveAttribute("href", `/diagrams/${level0}`);
  await expect.element(crumbs.getByText("1 Schedule Appointment")).toHaveAttribute("aria-current", "page");

  const views = main.getByRole("navigation", { name: "View" });
  await expect.element(views.getByRole("link", { name: "Canvas" })).toHaveAttribute("aria-current", "page");
  await expect.element(views.getByRole("link", { name: "Outline" })).toHaveAttribute("href", `/diagrams/${level1}/outline`);
});

test("the view switch moves between canvas and outline", async () => {
  const router = open(`/diagrams/${top()}`);
  await userEvent.click(page.getByRole("link", { name: "Outline" }));
  expect(router.state.location.pathname).toBe(`/diagrams/${top()}/outline`);
  await expect.element(page.getByRole("link", { name: "Outline" })).toHaveAttribute("aria-current", "page");
});

test("Undo and Redo send their commands and follow the history", async () => {
  open(`/diagrams/${top()}`);
  act(() => {
    dispatch({
      type: "addExternalEntity",
      args: { id: "ent", occurrenceId: "o-ent", diagramId: top(), name: "Client", x: 300, y: 0, width: 120, height: 90 },
    });
  });
  const undo = page.getByRole("button", { name: "Undo" });
  const redo = page.getByRole("button", { name: "Redo" });
  await expect.element(undo).toBeEnabled();
  await expect.element(redo).toBeDisabled();

  await userEvent.click(undo);
  expect(store.getSession().doc.elements.ent).toBeUndefined();
  await expect.element(undo).toBeDisabled();
  await expect.element(redo).toBeEnabled();

  await userEvent.click(redo);
  expect(store.getSession().doc.elements.ent).toBeDefined();
});

test("the navigator follows a rename of a process", async () => {
  const { level1, proc1 } = twoLevels();
  open(`/diagrams/${level1}`);
  act(() => {
    dispatch({ type: "rename", args: { elementId: proc1, name: "Book Visit" } });
  });
  const nav = page.getByRole("navigation", { name: "Diagrams" });
  await expect.element(nav.getByRole("link", { name: "1 Book Visit" })).toBeInTheDocument();
  await expect.element(page.getByRole("heading", { level: 1, name: "1 Book Visit" })).toBeInTheDocument();
});

test("an unknown diagram says so and links to the top diagram", async () => {
  open("/diagrams/nosuchdiagram");
  const main = page.getByRole("main");
  await expect.element(main.getByRole("heading", { level: 1, name: "This diagram does not exist" })).toBeInTheDocument();
  await expect.element(main.getByRole("link", { name: "Open Context diagram" })).toHaveAttribute("href", `/diagrams/${top()}`);
  await expect.element(main.getByText(/Redo brings an undone Expand back/)).toBeInTheDocument();
  expect(main.element().textContent).not.toMatch(/out of date/);
  await expect.element(main.getByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("navigation", { name: "Diagrams" })).toBeInTheDocument();
});

// WCAG 2.4.2: the window's title names the diagram, the view and the project.
test("the window's title names the diagram, the view, the project and the product", async () => {
  const { level0 } = twoLevels();
  const router = open(`/diagrams/${level0}/outline`);
  await expect.poll(() => document.title).toBe("Level 0 · Outline · Untitled project · Diagramble");
  await act(() => router.navigate(`/diagrams/${level0}`));
  await expect.poll(() => document.title).toBe("Level 0 · Canvas · Untitled project · Diagramble");
  act(() => void dispatch({ type: "renameProject", args: { name: "Library loans" } }));
  await expect.poll(() => document.title).toBe("Level 0 · Canvas · Library loans · Diagramble");
  await act(() => router.navigate("/diagrams/nosuchdiagram"));
  await expect.poll(() => document.title).toBe("Diagram not found · Library loans · Diagramble");
});

test("a project with no name leaves it out of the window's title", async () => {
  const { level0 } = twoLevels();
  const settings = store.getSession().doc.settings;
  const before = settings.name;
  settings.name = "";
  try {
    open(`/diagrams/${level0}/outline`);
    await expect.poll(() => document.title).toBe("Level 0 · Outline · Diagramble");
  } finally {
    settings.name = before;
  }
});

// WCAG 2.4.3: after Expand or Open diagram the focus starts at the new page's heading.
test("arriving from Expand or Open diagram puts the focus on the page's heading", async () => {
  const { level0 } = twoLevels();
  const router = open(`/diagrams/${top()}/outline`);
  await expect.element(page.getByRole("heading", { level: 1, name: "Context diagram" })).toBeInTheDocument();
  await act(() => router.navigate(`/diagrams/${level0}/outline`, { state: FOCUS_HEADING }));
  const heading = page.getByRole("heading", { level: 1, name: "Level 0" });
  await expect.element(heading).toHaveFocus();
  expect(heading.element().getAttribute("tabindex")).toBe("-1");
});

test("an ordinary link leaves the focus where it was", async () => {
  const { level0 } = twoLevels();
  const router = open(`/diagrams/${top()}/outline`);
  await act(() => router.navigate(`/diagrams/${level0}/outline`));
  await expect.element(page.getByRole("heading", { level: 1, name: "Level 0" })).toBeInTheDocument();
  expect(document.activeElement?.tagName).not.toBe("H1");
});

// WCAG 2.1.1 and the radio pattern: one Tab stop, on the checked mode.
test("Tab into the colour switch lands on the checked mode", async () => {
  setColourMode("dark");
  // The choice is kept in this browser; later test files expect none.
  closers.push(() => {
    localStorage.removeItem("diagramble.colour-mode");
    delete document.documentElement.dataset.theme;
  });
  open(`/diagrams/${top()}`);
  const dark = page.getByRole("radio", { name: "Dark" });
  await expect.element(dark).toBeChecked();
  // The pencil comes just before the colour switch in the top bar.
  (page.getByRole("button", { name: "Rename project" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Tab}");
  await expect.element(dark).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(page.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("light");
});
