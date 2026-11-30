// The project's name is renamed from the pencil in the top bar (SPEC.md sections 3.7 and
// 4.1, renameProject).
import { expect, test } from "@playwright/test";

test("the pencil renames the project and the top bar shows the new name", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByRole("banner");
  await expect(bar.getByText("Untitled project")).toBeVisible();

  await page.getByRole("button", { name: "Rename project" }).click();
  const field = page.getByRole("textbox", { name: "Project name" });
  await expect(field).toBeFocused();
  await page.keyboard.type("Library loans");
  await page.keyboard.press("Enter");

  await expect(bar.getByText("Library loans", { exact: true })).toBeVisible();
  await expect(bar.getByText("Untitled project")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Project name" })).toHaveCount(0);
  // Focus goes back to the pencil.
  await expect(page.getByRole("button", { name: "Rename project" })).toBeFocused();
  // The window's title names the diagram, the view and the product (WCAG 2.4.2), and is
  // still that after a rename.
  await expect(page).toHaveTitle("Context diagram · Canvas · Diagramble");
});
