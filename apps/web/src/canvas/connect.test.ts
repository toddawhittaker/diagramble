import { expect, test } from "vitest";
import { dotName, LINK_CANCELLED, LINK_PROMPT, pressDot } from "./connect.ts";

test("a dot is named for the symbol's name, or its full label when it has none", () => {
  expect(dotName({ name: "Customer", label: "External entity Customer" })).toBe("Draw a data flow from Customer");
  expect(dotName({ name: "", label: "Process 3 unnamed" })).toBe("Draw a data flow from Process 3 unnamed");
});

// WCAG 2.5.7: press a dot, then the symbol the flow goes to.
test("a press with nothing waiting starts a flow from that symbol and asks for its target", () => {
  expect(pressDot(null, "a")).toEqual({ from: "a", message: LINK_PROMPT });
});

test("a press on another symbol's dot ends the waiting flow there", () => {
  expect(pressDot("a", "b")).toEqual({ from: null, connect: { source: "a", target: "b" } });
});

test("a press on the waiting symbol's own dot cancels it", () => {
  expect(pressDot("a", "a")).toEqual({ from: null, message: LINK_CANCELLED });
});
