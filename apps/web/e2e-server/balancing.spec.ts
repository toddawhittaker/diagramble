// A parent process and its child diagram balance only when the data entering and leaving
// match (SPEC.md section 5.5, rule BAL-01), and every finding names what is wrong, why it
// matters and how to fix it (section 5.1). The student builds the problem by hand in the
// outline and the findings list shows it, in the project the server saved.
import { expect, test } from "@playwright/test";
import { addFlow, addItem, focusItems, focusRow, openOutline, renameFocusedRow } from "../e2e/outline.ts";
import { launch, nextSave } from "./launch.ts";

test("a child diagram missing a parent's flow shows a BAL-01 finding with its reason and fix", async ({ page: mock }) => {
  const { tab: page } = await launch(mock, { person: "sam", course: "is420" });
  await openOutline(page);
  await focusItems(page);
  await renameFocusedRow(page, "Order Processing");
  await addItem(page, "Customer");
  await addFlow(page, "Order", "Customer", "0 Order Processing");

  const findings = page.getByRole("complementary", { name: /^Findings/ });
  const balancing = findings.getByRole("listitem").filter({ hasText: "BAL-01" });

  // Expanding the process carries its flow down to the child diagram, so the two balance.
  await focusRow(page, /^Items/, /^Process 0 /);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Expand" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Level 0", exact: true })).toBeVisible();
  await expect(page.getByRole("grid", { name: /^Flows/ }).getByRole("row", { name: /^Data flow Order, from/ })).toBeVisible();
  await expect(balancing).toHaveCount(0);

  // Removing that flow from the child leaves the parent's input missing from it.
  await focusRow(page, /^Flows/, /^Data flow Order, from/);
  const saved = nextSave(page);
  await page.keyboard.press("Delete");
  await expect(page.getByRole("status")).toContainText("Deleted the flow Order.");
  await saved;

  await expect(balancing).toHaveCount(1);
  await expect(balancing).toContainText("Error");
  await expect(balancing).toContainText(
    `"Order" enters "Order Processing" on the parent diagram but does not fully enter this diagram. Missing: "Order".`,
  );
  await expect(balancing).toContainText(
    "A child diagram is a closer look at one process, so the same data must cross its edge.",
  );
  await expect(balancing).toContainText("Add a flow carrying the missing data, or remove it from the parent.");

  // The saved project gives the same finding when it is opened again.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Level 0", exact: true })).toBeVisible();
  await expect(balancing).toHaveCount(1);
});
