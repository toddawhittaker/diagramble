// A student who cannot use a pointer builds a context diagram in the outline (SPEC.md
// section 2 items 4 and 5; VISION.md section 5, "Accessibility and keyboard modeling").
// Nothing here clicks or uses the mouse: focus comes from Tab and everything else is a key.
import { expect, test } from "@playwright/test";
import { addFlow, addItem, focusItems, openCanvas, openOutline, renameFocusedRow, openNewProject } from "./outline.ts";

test("a keyboard-only student builds a context diagram in the outline", async ({ page }) => {
  await openNewProject(page);
  await expect(page.getByRole("heading", { level: 1, name: "Context diagram" })).toBeVisible();
  await openOutline(page);

  // The new project already has process 0; the student names it.
  const items = page.getByRole("grid", { name: /^Items/ });
  await focusItems(page);
  await renameFocusedRow(page, "Order Processing");
  await expect(items.getByRole("row", { name: /^Process 0 Order Processing/ })).toBeVisible();

  await addItem(page, "Customer");
  await addItem(page, "Supplier");

  await addFlow(page, "Order", "Customer", "0 Order Processing");
  await addFlow(page, "Receipt", "0 Order Processing", "Customer");
  await addFlow(page, "Stock list", "Supplier", "0 Order Processing");

  // The outline's rows say each item and flow in words.
  await expect(items.getByRole("row")).toHaveCount(3);
  await expect(items.getByRole("row", { name: "External entity Customer, 1 flow in, 1 flow out" })).toBeVisible();
  await expect(items.getByRole("row", { name: "External entity Supplier, 0 flows in, 1 flow out" })).toBeVisible();
  await expect(items.getByRole("row", { name: "Process 0 Order Processing, 2 flows in, 1 flow out" })).toBeVisible();
  const flows = page.getByRole("grid", { name: /^Flows/ });
  await expect(flows.getByRole("row")).toHaveCount(3);
  await expect(flows.getByRole("row", { name: "Data flow Order, from Customer to 0 Order Processing" })).toBeVisible();
  await expect(flows.getByRole("row", { name: "Data flow Receipt, from 0 Order Processing to Customer" })).toBeVisible();
  await expect(flows.getByRole("row", { name: "Data flow Stock list, from Supplier to 0 Order Processing" })).toBeVisible();

  // The canvas shows the same model: each symbol and each flow has an accessible name.
  await openCanvas(page);
  const canvas = page.getByRole("region", { name: "Diagram canvas" });
  await expect(canvas.getByRole("group", { name: "Process 0 Order Processing", exact: true })).toBeVisible();
  await expect(canvas.getByRole("group", { name: "External entity Customer", exact: true })).toBeVisible();
  await expect(canvas.getByRole("group", { name: "External entity Supplier", exact: true })).toBeVisible();
  await expect(canvas.getByRole("group", { name: /^Data flow Order: from External entity Customer to Process 0/ })).toBeVisible();
  await expect(canvas.getByRole("group", { name: /^Data flow Receipt: from Process 0 .* to External entity Customer/ })).toBeVisible();
  await expect(canvas.getByRole("group", { name: /^Data flow Stock list: from External entity Supplier to Process 0/ })).toBeVisible();
});
