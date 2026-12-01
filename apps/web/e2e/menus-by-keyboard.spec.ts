// The canvas menus are reachable without a pointer: Shift+F10 on the focused canvas opens
// the background menu, and the Menu key on a focused symbol opens that symbol's menu (SPEC.md
// sections 3.5 and 4.1; WCAG 2.1.1). Nothing here uses the mouse.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openCanvas, openOutline, tabTo, openNewProject } from "./outline.ts";

test("a keyboard-only student adds an external entity and renames it from the canvas menus", async ({ page }) => {
  await openNewProject(page);
  await expect(page.getByRole("heading", { level: 1, name: "Context diagram" })).toBeVisible();
  await openCanvas(page);

  const canvas = page.getByRole("region", { name: "Diagram canvas" });
  await tabTo(page, canvas);
  await expect(canvas).toBeFocused();

  // Shift+F10 on the canvas opens the background menu; its first item has focus.
  await page.keyboard.press("Shift+F10");
  const background = page.getByRole("menu", { name: "Canvas actions" });
  await expect(background).toBeVisible();
  const addEntity = background.getByRole("menuitem", { name: "Add external entity here" });
  await focusItem(page, addEntity);
  await page.keyboard.press("Enter");

  const addDialog = page.getByRole("dialog");
  await expect(addDialog.getByRole("button", { name: "Add external entity" })).toBeVisible();
  await expect(addDialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type("Clerk");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Added the external entity Clerk.");

  // Focus lands on the new symbol; the Menu key opens its menu.
  const clerk = canvas.getByRole("group", { name: "External entity Clerk", exact: true });
  await expect(clerk).toBeVisible();
  await expect(clerk).toBeFocused();
  await page.keyboard.press("ContextMenu");
  const symbolMenu = page.getByRole("menu", { name: /^Actions for / });
  await expect(symbolMenu).toBeVisible();
  await focusItem(page, symbolMenu.getByRole("menuitem", { name: "Rename", exact: true }));
  await page.keyboard.press("Enter");

  const renameDialog = page.getByRole("dialog");
  await expect(renameDialog.getByRole("heading", { name: /^Rename / })).toBeVisible();
  await expect(renameDialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type("Auditor");
  await page.keyboard.press("Enter");

  // The new name is on the canvas and in the outline; the old one is gone.
  await expect(canvas.getByRole("group", { name: "External entity Auditor", exact: true })).toBeVisible();
  await expect(canvas.getByRole("group", { name: "External entity Clerk", exact: true })).toHaveCount(0);
  await openOutline(page);
  const items = page.getByRole("grid", { name: /^Items/ });
  await expect(items.getByRole("row", { name: /^External entity Auditor,/ })).toBeVisible();
  await expect(items.getByRole("row", { name: /^External entity Clerk,/ })).toHaveCount(0);
});

/** Moves down the open menu with the arrow keys until the item has focus. */
async function focusItem(page: Page, item: Locator): Promise<void> {
  for (let presses = 0; presses < 10; presses += 1) {
    if (await item.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("ArrowDown");
  }
  throw new Error("Arrow keys never reached the menu item");
}
