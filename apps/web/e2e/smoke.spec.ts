import { expect, test } from "@playwright/test";

test("the built app loads and shows its main landmark", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("main")).toBeAttached();
});
