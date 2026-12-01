// The headers every reply carries (SPEC.md section 1, "Host names" and "Sign-in"): a
// Referrer-Policy that keeps a same-origin form's Origin header, and a policy that stops
// the app being framed.

import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestDb, type TestDb } from "../db/testing.ts";
import { makeLtiSettings, PLATFORM } from "../lti/testing.ts";
import { buildServer } from "../server.ts";
import {
  HTTPS_COOKIE,
  HTTPS_ORIGIN,
  makeAccounts,
  makeSettings,
  makeStaticDir,
  PASSWORD,
  sessionToken,
  signIn,
} from "./harness.ts";

const PAGE_POLICY = [
  "default-src 'none'",
  "style-src 'self'",
  "img-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
];

// What every reply carries unless it sets its own: scripts only from the app's own origin
// (SPEC.md section 1, "Host names").
const DEFAULT_POLICY = [
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
];

let testDb: TestDb;
let app: FastifyInstance;
let ltiApp: FastifyInstance;
let token: string;

beforeAll(async () => {
  testDb = await createTestDb();
  const accounts = await makeAccounts(testDb.db, ["ada"]);
  app = await buildServer({
    db: testDb.db,
    settings: makeSettings(HTTPS_ORIGIN, makeStaticDir()),
  });
  ltiApp = await buildServer({
    db: testDb.db,
    settings: makeSettings(HTTPS_ORIGIN, makeStaticDir(), 0, makeLtiSettings()),
  });
  token = await sessionToken(testDb.db, accounts.ada!, Date.now());
});

afterAll(async () => {
  await app.close();
  await ltiApp.close();
  await testDb.drop();
});

const directives = (response: LightMyRequestResponse): string[] =>
  String(response.headers["content-security-policy"] ?? "")
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);

const replies: [string, () => Promise<LightMyRequestResponse>, number][] = [
  ["the sign-in page", () => app.inject({ url: "/sign-in" }), 200],
  ["the sign-in stylesheet", () => app.inject({ url: "/sign-in.css" }), 200],
  ["the health check", () => app.inject({ url: "/health" }), 200],
  [
    "a static file",
    () => app.inject({ url: "/app.js", headers: { cookie: `${HTTPS_COOKIE}=${token}` } }),
    200,
  ],
  [
    "the app's page",
    () => app.inject({ url: "/", headers: { cookie: `${HTTPS_COOKIE}=${token}` } }),
    200,
  ],
  ["a 401", () => app.inject({ url: "/app.js" }), 401],
  [
    "a 303 to the sign-in page",
    () => app.inject({ url: "/", headers: { accept: "text/html" } }),
    303,
  ],
  [
    "a 403",
    () => app.inject({ method: "POST", url: "/sign-in", headers: { origin: "null" } }),
    403,
  ],
  [
    "a 404",
    () =>
      app.inject({ url: "/no/such/page", headers: { cookie: `${HTTPS_COOKIE}=${token}` } }),
    404,
  ],
  [
    "a failed sign-in",
    () => signIn(app, HTTPS_ORIGIN, { username: "ada", password: `${PASSWORD}!` }),
    401,
  ],
  [
    "a sign-out",
    () => app.inject({ method: "POST", url: "/sign-out", headers: { origin: HTTPS_ORIGIN } }),
    303,
  ],
];

describe("every reply", () => {
  test.each(replies)("%s carries the referrer policy and refuses framing", async (_name, send, status) => {
    const response = await send();
    expect(response.statusCode).toBe(status);
    expect(response.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(directives(response)).toContain("frame-ancestors 'none'");
  });
});

describe("with the Canvas launch set up", () => {
  const frameAncestors = (response: LightMyRequestResponse) =>
    directives(response).find((d) => d.startsWith("frame-ancestors"));
  const cookie = () => ({ cookie: `${HTTPS_COOKIE}=${token}` });
  const login = { iss: PLATFORM, login_hint: "x", target_link_uri: `${HTTPS_ORIGIN}/` };

  const refused: [string, () => Promise<LightMyRequestResponse>][] = [
    ["the app's page", () => ltiApp.inject({ url: "/", headers: cookie() })],
    ["the sign-in page", () => ltiApp.inject({ url: "/sign-in" })],
    ["a 401", () => ltiApp.inject({ url: "/app.js" })],
    ["the key set", () => ltiApp.inject({ url: "/lti/jwks" })],
    ["a login", () => ltiApp.inject({ url: "/lti/login", query: login, headers: { "sec-fetch-dest": "document" } })],
    ["a login that is not a navigation", () => ltiApp.inject({ url: "/lti/login", query: login, headers: { "sec-fetch-dest": "script" } })],
    [
      "a launch from the wrong origin",
      () => ltiApp.inject({ method: "POST", url: "/lti/launch", headers: { origin: "https://evil.example" } }),
    ],
  ];

  test.each(refused)("%s refuses framing", async (_name, send) => {
    expect(frameAncestors(await send())).toBe("frame-ancestors 'none'");
  });

  test("only the framed-launch page may be framed", async () => {
    const response = await ltiApp.inject({
      url: "/lti/login",
      query: login,
      headers: { "sec-fetch-dest": "iframe" },
    });
    expect(response.statusCode).toBe(400);
    expect(frameAncestors(response)).toBe("frame-ancestors *");
    expect(directives(response)).toEqual([
      "default-src 'none'",
      "style-src 'self'",
      "form-action 'none'",
      "base-uri 'none'",
      "frame-ancestors *",
    ]);
  });
});

describe("the default policy", () => {
  const cookie = () => ({ cookie: `${HTTPS_COOKIE}=${token}` });
  const defaults: [string, () => Promise<LightMyRequestResponse>][] = [
    ["a static file", () => app.inject({ url: "/app.js", headers: cookie() })],
    ["the app's page", () => app.inject({ url: "/", headers: cookie() })],
    ["a 401", () => app.inject({ url: "/app.js" })],
    [
      "a 403",
      () => app.inject({ method: "POST", url: "/sign-in", headers: { origin: "null" } }),
    ],
    ["a 404", () => app.inject({ url: "/no/such/page", headers: cookie() })],
  ];

  test.each(defaults)("%s limits scripts to the app's own origin", async (_name, send) => {
    expect(directives(await send()).sort()).toEqual([...DEFAULT_POLICY].sort());
  });
});

describe("the sign-in page's policy", () => {
  test("is exactly its own stylesheet and form, nothing else", async () => {
    const response = await app.inject({ url: "/sign-in" });
    expect(directives(response).sort()).toEqual([...PAGE_POLICY].sort());
  });

  test("a failed sign-in, which shows the same page, carries the same policy", async () => {
    const response = await signIn(app, HTTPS_ORIGIN, { username: "ada", password: "wrong" });
    expect(directives(response).sort()).toEqual([...PAGE_POLICY].sort());
  });
});
