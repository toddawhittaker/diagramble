// The account button's initials and the person behind them, from `GET /api/me`.
import { expect, test } from "vitest";
import { displayName, fetchPerson, initials } from "./person.ts";

test("a name gives the first letters of its first and last words, upper-cased", () => {
  expect(initials({ name: "Sam Student", login: "sam.student" })).toBe("SS");
  expect(initials({ name: "maria de la cruz", login: "" })).toBe("MC");
  expect(initials({ name: "  Una   Unnamed  ", login: "" })).toBe("UU");
});

test("a one-word name gives one letter", () => {
  expect(initials({ name: "Prince", login: "p.r" })).toBe("P");
});

test("an empty name falls back to the login, split at anything that is not a letter", () => {
  expect(initials({ name: "", login: "sam.student" })).toBe("SS");
  expect(initials({ name: "   ", login: "jo_ann-lee2" })).toBe("JL");
  expect(initials({ name: "", login: "student42" })).toBe("S");
});

test("a word starts at its first letter, so punctuation and digits are passed over", () => {
  expect(initials({ name: "(Sam) 2nd", login: "" })).toBe("SN");
  expect(initials({ name: "Émile Zola", login: "" })).toBe("ÉZ");
});

test("no letters in either gives no initials", () => {
  expect(initials({ name: "", login: "" })).toBe("");
  expect(initials({ name: "42", login: "1234" })).toBe("");
});

test("the name shown is the display name, else the login", () => {
  expect(displayName({ name: "Sam Student", login: "sam.student" })).toBe("Sam Student");
  expect(displayName({ name: "", login: "sam.student" })).toBe("sam.student");
  expect(displayName({ name: "", login: "" })).toBe("");
});

function answering(status: number, body: string): typeof fetch {
  return (async () => new Response(body, { status })) as typeof fetch;
}

test("fetchPerson reads the name and the login from a 200", async () => {
  expect(await fetchPerson(answering(200, '{"name":"Sam Student","login":"sam.student","extra":1}'))).toEqual({
    name: "Sam Student",
    login: "sam.student",
  });
});

test("fetchPerson gives null for any answer it cannot use, and never throws", async () => {
  expect(await fetchPerson(answering(401, '{"code":"signedOut"}'))).toBeNull();
  expect(await fetchPerson(answering(200, "<!doctype html>"))).toBeNull();
  expect(await fetchPerson(answering(200, "null"))).toBeNull();
  expect(await fetchPerson(answering(200, '{"name":3,"login":"x"}'))).toBeNull();
  expect(await fetchPerson((async () => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch)).toBeNull();
});
