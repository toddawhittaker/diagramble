// A student draws a data flow with a single pointer and no dragging: a press on a symbol's
// connection dot, then a press on the symbol the flow goes to (SPEC.md section 3.5;
// WCAG 2.5.7, dragging movements). The Carries dialog then names the data.
import { expect, test } from "@playwright/test";
import { addItem, focusItems, openCanvas, openOutline, openNewProject } from "./outline.ts";

test("clicking a connection dot and then another symbol adds a data flow", async ({ page }) => {
  await openNewProject(page);
  await openOutline(page);
  await focusItems(page);
  await addItem(page, "Customer");
  await openCanvas(page);

  const canvas = page.getByRole("region", { name: "Diagram canvas" });
  const customer = canvas.getByRole("group", { name: "External entity Customer", exact: true });
  const process = canvas.getByRole("group", { name: /^Process 0 / });
  await expect(customer).toBeVisible();
  await expect(process).toBeVisible();

  // The dots show while the symbol is hovered; press the entity's, and the canvas says what
  // to do next.
  const dot = canvas.getByRole("button", { name: "Draw a data flow from Customer" }).first();
  await customer.hover();
  await dot.click();
  await expect(dot).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Click the symbol this flow goes to, or focus it and press Enter. Escape cancels.")).toBeVisible();

  // Click the process: the Add a data flow dialog opens on the Carries field.
  await process.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Add a data flow" })).toBeVisible();
  const carries = dialog.getByRole("combobox", { name: "Carries" });
  await expect(carries).toBeFocused();
  await carries.fill("Order request");
  await dialog.getByRole("button", { name: "Add flow" }).click();
  await expect(dialog).toHaveCount(0);

  // The flow is on the canvas, from the entity to the process, under its accessible name.
  await expect(canvas.getByRole("group", { name: /^Data flow Order request: from External entity Customer to Process 0/ })).toBeVisible();

  // And it is a row in the outline.
  await openOutline(page);
  await expect(
    page.getByRole("grid", { name: /^Flows/ }).getByRole("row", { name: /^Data flow Order request, from Customer to / }),
  ).toBeVisible();
});
