// A launch from the platform opens Diagramble in a tab of its own on the student's
// project for that course, signed in (SPEC.md section 1 "Canvas launch" and 3.9).
import { expect, test } from "@playwright/test";
import { APP_URL, MOCK_URL } from "./stack.ts";
import { launch } from "./launch.ts";

test("a launch opens the student's project in a new tab, signed in", async ({ page: mock, context }) => {
  const { tab: page, course } = await launch(mock, { person: "una", course: "is301" });

  // The platform's page stays where it was, as Canvas's does.
  expect(new URL(mock.url()).origin).toBe(MOCK_URL);

  expect(new URL(page.url()).origin).toBe(APP_URL);
  await expect(page.getByText(/^Saved /)).toBeVisible();
  // A Canvas student has no password, so there is nothing to sign out of; the session is the cookie.
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  const [session] = (await context.cookies(APP_URL)).filter((c) => c.name === "diagramble-session");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  // The course stays in the address when the student moves around, so a reload opens the same project.
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/courses/${course}/diagrams/`));
  await expect(page.getByRole("heading", { level: 1, name: "Context diagram" })).toBeVisible();
});
