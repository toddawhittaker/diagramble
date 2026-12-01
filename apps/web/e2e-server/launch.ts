// Starts a launch as the mock LTI platform's page does, as a person at the keyboard would:
// choose a person and a course, press the button, and let the browser follow the platform's
// posts to the tool in the new tab the button opens (SPEC.md section 1, "Canvas launch").
import { expect, type Page } from "@playwright/test";
import { COURSES, PEOPLE } from "../../../packages/mock-lti/src/seed.ts";
import { MOCK_URL } from "./stack.ts";

export type PersonKey = (typeof PEOPLE)[number]["key"];
export type CourseKey = (typeof COURSES)[number]["key"];

/**
 * Fills in the mock's launch form in `mock` and submits it. Returns the new tab the button
 * opens, which ends wherever the launch sends the browser; `mock` stays on the launch page.
 */
export async function startLaunch(
  mock: Page,
  who: { person: PersonKey; course: CourseKey; frame?: boolean },
): Promise<Page> {
  await mock.goto(`${MOCK_URL}/`);
  await mock.getByLabel("Person", { exact: true }).selectOption(who.person);
  await mock.getByLabel("Course", { exact: true }).selectOption(who.course);
  if (who.frame === true) await mock.getByLabel("Open inside the course page's frame").check();
  const opened = mock.waitForEvent("popup");
  await mock.getByRole("button", { name: "Launch Diagramble" }).click();
  return opened;
}

const COURSE_PATH = /^\/courses\/([0-9a-f-]{36})\/diagrams\//;

/**
 * A launch that opens the app: waits, in the new tab, for the course's own address and the
 * project on screen. Returns that tab and the course's id, which the server makes from the
 * platform's course.
 */
export async function launch(
  mock: Page,
  who: { person: PersonKey; course: CourseKey },
): Promise<{ tab: Page; course: string }> {
  const tab = await startLaunch(mock, who);
  await expect.poll(() => COURSE_PATH.test(new URL(tab.url()).pathname)).toBe(true);
  await expect(tab.getByRole("heading", { level: 1, name: "Context diagram" })).toBeVisible();
  return { tab, course: COURSE_PATH.exec(new URL(tab.url()).pathname)?.[1] ?? "" };
}

/** Starts waiting for the server to accept a saved change, so a test can say "the server has it" without guessing a time. */
export function nextSave(page: Page): Promise<unknown> {
  return page.waitForResponse((r) => /\/api\/projects\/[^/]+\/commands$/.test(r.url()) && r.status() === 200);
}
