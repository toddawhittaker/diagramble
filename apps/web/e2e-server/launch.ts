// Starts a launch as the mock LTI platform's page does, as a person at the keyboard would:
// choose a person and a course, press the button, and let the browser follow the platform's
// posts to the tool (SPEC.md section 1, "Canvas launch").
import { expect, type Page } from "@playwright/test";
import { COURSES, PEOPLE } from "../../../packages/mock-lti/src/seed.ts";
import { MOCK_URL } from "./stack.ts";

export type PersonKey = (typeof PEOPLE)[number]["key"];
export type CourseKey = (typeof COURSES)[number]["key"];

/** Fills in the mock's launch form and submits it; the page ends wherever the launch sends the browser. */
export async function startLaunch(
  page: Page,
  who: { person: PersonKey; course: CourseKey; frame?: boolean },
): Promise<void> {
  await page.goto(`${MOCK_URL}/`);
  await page.getByLabel("Person", { exact: true }).selectOption(who.person);
  await page.getByLabel("Course", { exact: true }).selectOption(who.course);
  if (who.frame === true) await page.getByLabel("Open inside the course page's frame").check();
  await page.getByRole("button", { name: "Launch Diagramble" }).click();
}

const COURSE_PATH = /^\/courses\/([0-9a-f-]{36})\/diagrams\//;

/**
 * A launch that opens the app: waits for the course's own address and the project on
 * screen. Returns the course's id, which the server makes from the platform's course.
 */
export async function launch(page: Page, who: { person: PersonKey; course: CourseKey }): Promise<string> {
  await startLaunch(page, who);
  await expect.poll(() => COURSE_PATH.test(new URL(page.url()).pathname)).toBe(true);
  await expect(page.getByRole("heading", { level: 1, name: "Context diagram" })).toBeVisible();
  return COURSE_PATH.exec(new URL(page.url()).pathname)?.[1] ?? "";
}

/** Starts waiting for the server to accept a saved change, so a test can say "the server has it" without guessing a time. */
export function nextSave(page: Page): Promise<unknown> {
  return page.waitForResponse((r) => /\/api\/projects\/[^/]+\/commands$/.test(r.url()) && r.status() === 200);
}
