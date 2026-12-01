// A launch from the platform opens Diagramble in the browser's own tab on the student's
// project for that course, signed in (SPEC.md section 1 "Canvas launch" and 3.9).
import { expect, test } from "@playwright/test";
import { APP_URL } from "./stack.ts";
import { launch } from "./launch.ts";

test("a launch opens the student's project in this tab, signed in", async ({ page, context }) => {
  const course = await launch(page, { person: "una", course: "is301" });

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
