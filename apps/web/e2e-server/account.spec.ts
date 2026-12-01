// The account button at the end of the top bar names the person Canvas launched, from
// the display name the launch carried (SPEC.md section 1, "Canvas launch").
import { expect, test } from "@playwright/test";
import { PEOPLE } from "../../../packages/mock-lti/src/seed.ts";
import { launch } from "./launch.ts";

// A person and course no other spec launches, so no other spec's tab holds this project's editing.
const ada = PEOPLE.find((person) => person.key === "ada");
if (ada === undefined) throw new Error("The mock platform has no person ada.");
const fullName = `${ada.givenName} ${ada.familyName}`;
const letters = `${ada.givenName[0] ?? ""}${ada.familyName[0] ?? ""}`.toUpperCase();

test("after a launch the account button shows the person's initials, and its menu their full name", async ({ page: mock }) => {
  const { tab } = await launch(mock, { person: "ada", course: "is420" });
  const account = tab.getByRole("banner").getByRole("button", { name: `Account: ${fullName}` });
  await expect(account).toHaveText(letters);
  await account.click();
  await expect(tab.getByRole("menu", { name: `Account: ${fullName}` })).toBeVisible();
  await expect(tab.getByText(fullName, { exact: true })).toBeVisible();
  await tab.keyboard.press("Escape");
  await expect(account).toBeFocused();
});
