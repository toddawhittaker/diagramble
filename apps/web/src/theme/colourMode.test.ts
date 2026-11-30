import { afterAll, expect, test } from "vitest";
import { colourMode, setColourMode } from "./colourMode.ts";
import "./index.ts";

// STYLES.md "Chosen": the app follows the system setting first, and the switch overrides it.

const paper = () => getComputedStyle(document.body).backgroundColor;
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

test("with no choice the page follows the system setting", () => {
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(colourMode()).toBe(systemDark() ? "dark" : "light");
  expect(paper()).toBe(systemDark() ? "rgb(26, 25, 23)" : "rgb(247, 243, 234)");
});

test("choosing dark shows the dark paper and is remembered", () => {
  setColourMode("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(paper()).toBe("rgb(26, 25, 23)");
  expect(localStorage.getItem("diagramble.colour-mode")).toBe("dark");
});

test("choosing light shows the light paper", () => {
  setColourMode("light");
  expect(colourMode()).toBe("light");
  expect(paper()).toBe("rgb(247, 243, 234)");
});

afterAll(() => {
  localStorage.removeItem("diagramble.colour-mode");
  delete document.documentElement.dataset.theme;
});
