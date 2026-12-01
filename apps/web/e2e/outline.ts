// Keyboard-only helpers for the end-to-end tests: focus is reached with Tab and keys are
// pressed on what has it, as a student who cannot use a pointer would (WCAG 2.1.1).
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Opens a new project of its own, as a launch for a new course: the save routes make the
 * project on its first open (SPEC.md section 3.9), so no test sees another's work or its
 * editing lease, and the address moves the course into the path.
 */
export async function openNewProject(page: Page): Promise<void> {
  const course = crypto.randomUUID();
  await page.goto(`/?course=${course}`);
  await expect(page).toHaveURL(new RegExp(`/courses/${course}/diagrams/`));
}

/** Presses Tab until focus is on the target or inside it; a target Tab cannot reach fails the test. */
export async function tabTo(page: Page, target: Locator, limit = 80): Promise<void> {
  for (let presses = 0; presses <= limit; presses += 1) {
    const here = await target.evaluate((el) => el.contains(document.activeElement));
    if (here) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target} in ${limit} presses`);
}

/** Opens the Outline view of the diagram on screen from the page header's switch. */
export async function openOutline(page: Page): Promise<void> {
  const link = page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Outline" });
  await tabTo(page, link);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid", { name: /^Items/ })).toBeVisible();
}

/** Opens the Canvas view the same way. */
export async function openCanvas(page: Page): Promise<void> {
  const link = page.getByRole("navigation", { name: "View" }).getByRole("link", { name: "Canvas" });
  await tabTo(page, link);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Diagram canvas" })).toBeVisible();
}

/** Puts focus on the Items list, which holds the keyboard shortcuts for adding and renaming. */
export async function focusItems(page: Page): Promise<void> {
  await tabTo(page, page.getByRole("grid", { name: /^Items/ }));
}

/** Renames the item whose row is focused: Enter opens the form, typing replaces the selected name. */
export async function renameFocusedRow(page: Page, name: string): Promise<void> {
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(`Renamed to ${name}.`);
  await expect(page.getByRole("row", { name: `${name},` })).toBeFocused();
}

/** Adds an item with the N shortcut; the form opens on the Name field with the first kind chosen. */
export async function addItem(page: Page, name: string): Promise<void> {
  await page.keyboard.press("n");
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(`Added the external entity ${name}.`);
  // Focus lands on the new row, so the next shortcut works at once.
  await expect(page.getByRole("row", { name: new RegExp(`^External entity ${name},`) })).toBeFocused();
}

/** Adds a data flow with the F shortcut: names the data, then picks each end by typing its first letters. */
export async function addFlow(page: Page, data: string, from: string, to: string): Promise<void> {
  await page.keyboard.press("f");
  const form = page.getByRole("form", { name: "Add a data flow" });
  await expect(form.getByRole("combobox", { name: "Carries" })).toBeFocused();
  await page.keyboard.type(data);
  await chooseEnd(page, form.getByRole("combobox", { name: "From" }), from);
  await chooseEnd(page, form.getByRole("combobox", { name: "To" }), to);
  await tabTo(page, form.getByRole("button", { name: "Add flow" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(`Added the flow ${data}.`);
  await expect(page.getByRole("row", { name: new RegExp(`^Data flow ${data}, from`) })).toBeFocused();
}

async function chooseEnd(page: Page, select: Locator, label: string): Promise<void> {
  await tabTo(page, select);
  await page.keyboard.type(label);
  await expect(select).toHaveValue(/.+/);
  await expect(select.locator("option:checked")).toHaveText(label);
}

/** Opens a diagram from the navigator's tree, keeping the view that is open. */
export async function openDiagram(page: Page, title: string): Promise<void> {
  const link = page.getByRole("navigation", { name: "Diagrams" }).getByRole("link", { name: title, exact: true });
  await tabTo(page, link);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
}

/** Moves focus to the row of the list that has this name, from anywhere in the list, by arrow keys. */
export async function focusRow(page: Page, list: RegExp, row: string | RegExp): Promise<void> {
  const grid = page.getByRole("grid", { name: list });
  const target = grid.getByRole("row", { name: row });
  await tabTo(page, grid);
  for (let presses = 0; presses < 20; presses += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("ArrowDown");
  }
  throw new Error(`Arrow keys never reached the row ${row}`);
}
