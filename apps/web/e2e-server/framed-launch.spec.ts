// Diagramble always opens in a tab of its own. A launch that arrives inside the platform's
// frame is refused with one sentence, sets no cookie, and the sentence itself may be shown
// in that frame (SPEC.md section 1, "Canvas launch" and "Sign-in").
import { expect, test } from "@playwright/test";
import { startLaunch } from "./launch.ts";
import { APP_URL } from "./stack.ts";

const SENTENCE = "Diagramble opens in its own tab. Ask your instructor to set this tool to open in a new tab.";

test("a launch inside the platform's frame shows one sentence and signs nobody in", async ({ page: mock, context }) => {
  const refused = context.waitForEvent("response", (r) => new URL(r.url()).pathname === "/lti/login");
  const page = await startLaunch(mock, { person: "sam", course: "is301", frame: true });
  expect((await refused).status()).toBe(400);

  const frame = page.frameLocator('iframe[title="Diagramble"]');
  await expect(frame.getByText(SENTENCE, { exact: true })).toBeVisible();
  // Nothing of the app is in the frame: no project, no form to post.
  await expect(frame.getByRole("heading", { level: 1, name: "Context diagram" })).toHaveCount(0);
  await expect(frame.locator("form")).toHaveCount(0);

  // The refusal stores nothing in the browser.
  expect(await context.cookies(APP_URL)).toEqual([]);
});
