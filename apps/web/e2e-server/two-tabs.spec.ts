// One tab edits a project at a time (SPEC.md section 3.9). A second tab of the same
// project is read-only and says so; taking over, after a confirmation, makes it the one
// that edits, and the first tab then loses editing.
import { expect, type Page, test } from "@playwright/test";
import { launch, nextSave } from "./launch.ts";

// The notice's own sentence; a hidden live region says nearly the same, so the match is exact.
const notice = (page: Page) => page.getByText("This project is open in another tab.", { exact: true });

test("a second tab is read-only until it takes over editing, and the first tab then loses it", async ({ context }) => {
  const mock = await context.newPage();
  const { tab: first } = await launch(mock, { person: "lee", course: "is301" });
  await expect(notice(first)).toHaveCount(0);

  const { tab: second } = await launch(mock, { person: "lee", course: "is301" });
  await expect(notice(second)).toBeVisible();
  await expect(second.getByText("Read-only in this tab")).toBeVisible();

  // Read-only means a change is refused in words, not lost quietly.
  await second.getByRole("button", { name: "Rename project" }).click();
  await second.getByRole("textbox", { name: "Project name" }).fill("Not allowed");
  await second.getByRole("button", { name: "Save", exact: true }).click();
  await expect(second.getByRole("alert")).toHaveText("This tab is read-only, so the change was not made.");
  await second.getByRole("button", { name: "Cancel" }).click();

  // Taking over asks first, since the other tab's unsaved changes would be lost.
  await second.getByRole("button", { name: "Take over editing" }).click();
  const question = second.getByRole("dialog", { name: "Take over editing?" });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Take over editing" }).click();
  await expect(notice(second)).toHaveCount(0);

  // The tab that took over edits and saves.
  const name = `Takeover ${crypto.randomUUID().slice(0, 8)}`;
  await second.getByRole("button", { name: "Rename project" }).click();
  await second.getByRole("textbox", { name: "Project name" }).fill(name);
  const saved = nextSave(second);
  await second.getByRole("button", { name: "Save", exact: true }).click();
  await saved;
  await expect(second.getByText(name)).toBeVisible();

  // The first tab learns on its next heartbeat, at most 20 seconds on.
  await expect(notice(first)).toBeVisible({ timeout: 35_000 });
  await expect(first.getByText("Read-only in this tab")).toBeVisible();
});
