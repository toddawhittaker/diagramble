// Exit criterion: a second launch opens the work saved by the first (SPEC.md section 3.9
// and docs/EPICS.md section 2). The change is made in one tab, the app says it is saved,
// and a later launch from the platform, as the same person for the same course, finds it.
import { expect, test } from "@playwright/test";
import { launch, nextSave } from "./launch.ts";

test("a second launch opens the work the first launch saved", async ({ context }) => {
  const name = `Clinic booking ${crypto.randomUUID().slice(0, 8)}`;

  const first = await context.newPage();
  const course = await launch(first, { person: "sam", course: "is301" });
  await first.getByRole("button", { name: "Rename project" }).click();
  await first.getByRole("textbox", { name: "Project name" }).fill(name);
  const saved = nextSave(first);
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await expect(first.getByText(name)).toBeVisible();
  await saved;
  await expect(first.getByText(/^Saved \d/)).toBeVisible();
  await first.close();

  const second = await context.newPage();
  expect(await launch(second, { person: "sam", course: "is301" })).toBe(course);
  await expect(second.getByText(name)).toBeVisible();
  await expect(second.getByText(/^Saved \d/)).toBeVisible();
  // The first tab was closed, so this one holds the editing and is not read-only.
  await expect(second.getByRole("button", { name: "Take over editing" })).toHaveCount(0);
});
