// An element shown on two diagrams is renamed once and both diagrams follow (SPEC.md
// sections 3.1 and 3.5; section 2 items 4 and 5).
// The whole path is by keyboard, as the outline is meant to allow.
import { expect, test } from "@playwright/test";
import {
  addFlow, addItem, focusItems, focusRow, openCanvas, openDiagram, openOutline, renameFocusedRow, openNewProject,
} from "./outline.ts";

test("renaming an external entity once changes its name on the context diagram and on level 0", async ({ page }) => {
  await openNewProject(page);
  await openOutline(page);
  await focusItems(page);
  await addItem(page, "Client");
  // A new project is made on the server with an empty name, which process 0 shares.
  await addFlow(page, "Booking", "Client", "0 Unnamed process");

  // Expand process 0: the keyboard opens the new level 0 diagram in the outline.
  await focusRow(page, /^Items/, /^Process 0 /);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Expand" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Level 0", exact: true })).toBeVisible();
  await expect(page.getByRole("grid", { name: /^Items/ }).getByRole("row", { name: /^External entity Client,/ })).toBeVisible();

  // Back on the context diagram, rename the entity once.
  await openDiagram(page, "Context diagram");
  await focusRow(page, /^Items/, /^External entity Client,/);
  await renameFocusedRow(page, "Customer");
  await expect(page.getByRole("grid", { name: /^Items/ }).getByRole("row", { name: /^External entity Client,/ })).toHaveCount(0);

  // Level 0 shows the new name in its outline, in its flow and on its canvas, and not the old one.
  await openDiagram(page, "Level 0");
  const items = page.getByRole("grid", { name: /^Items/ });
  await expect(items.getByRole("row", { name: /^External entity Customer,/ })).toBeVisible();
  await expect(items.getByRole("row", { name: /^External entity Client,/ })).toHaveCount(0);
  await expect(
    page.getByRole("grid", { name: /^Flows/ }).getByRole("row", { name: /^Data flow Booking, from Customer to / }),
  ).toBeVisible();

  await openCanvas(page);
  const canvas = page.getByRole("region", { name: "Diagram canvas" });
  await expect(canvas.getByRole("group", { name: "External entity Customer", exact: true })).toBeVisible();
  await expect(canvas.getByRole("group", { name: "External entity Client", exact: true })).toHaveCount(0);
  await expect(canvas.getByRole("group", { name: /^Data flow Booking: from External entity Customer to / })).toBeVisible();
});
