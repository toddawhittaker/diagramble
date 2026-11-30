import { expect, test, vi } from "vitest";
import { LayoutUnavailable, runLayout } from "./elk.ts";

// The library is fetched on the first tidy; a failed fetch is told apart from a failed
// layout, because only a reload brings the library back.
vi.mock("elkjs/lib/elk.bundled.js", () => {
  throw new Error("The network is down.");
});

test("a library that cannot be fetched rejects as LayoutUnavailable", async () => {
  await expect(runLayout({ id: "diagram", children: [] })).rejects.toBeInstanceOf(LayoutUnavailable);
});
