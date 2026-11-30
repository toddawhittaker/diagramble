import { Id } from "@diagramble/model";
import { afterEach, describe, expect, test, vi } from "vitest";
import { newId } from "./ids.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

// SPEC.md 3.2: 10 characters of lowercase letters and digits from crypto.getRandomValues.
describe("newId", () => {
  test("is 10 characters of a-z and 0-9", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(newId()).toMatch(/^[a-z0-9]{10}$/);
    }
  });

  test("is accepted as a model identifier", () => {
    expect(Id.safeParse(newId()).success).toBe(true);
  });

  test("draws from crypto.getRandomValues and never Math.random", () => {
    const random = vi.spyOn(Math, "random");
    const draw = vi.spyOn(crypto, "getRandomValues");
    newId();
    expect(draw).toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
  });

  test("maps random bytes evenly: bytes of 252 and above are redrawn", () => {
    // 36 does not divide 256, so a plain remainder would favour the first four letters.
    const draw = vi.spyOn(crypto, "getRandomValues");
    draw.mockImplementationOnce((bytes) => {
      (bytes as Uint8Array).fill(255);
      return bytes;
    });
    draw.mockImplementationOnce((bytes) => {
      (bytes as Uint8Array).fill(35);
      return bytes;
    });
    expect(newId()).toBe("9999999999");
    expect(draw.mock.calls.length).toBe(2);
  });

  test("makes different identifiers", () => {
    const seen = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(seen.size).toBe(1000);
  });
});
