// `GET /api/me` (SPEC.md section 1, "Sign-in" and "Canvas launch"): the login and display
// name of whoever holds the session, and nothing for anyone else.

import { PEOPLE } from "@diagramble/mock-lti";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestDb, type TestDb } from "../db/testing.ts";
import { makeLtiSettings, makePlatform, runLaunch } from "../lti/testing.ts";
import {
  cookieOf,
  HTTPS_COOKIE,
  HTTPS_ORIGIN,
  makeAccounts,
  makeSettings,
  makeStaticDir,
  sessionToken,
} from "../security/harness.ts";
import { buildServer } from "../server.ts";

const sam = PEOPLE.find((p) => p.key === "sam")!;

let testDb: TestDb;
let app: FastifyInstance;
let platform: Awaited<ReturnType<typeof makePlatform>>;

beforeAll(async () => {
  testDb = await createTestDb();
  platform = await makePlatform();
  app = await buildServer({
    db: testDb.db,
    settings: makeSettings(HTTPS_ORIGIN, makeStaticDir(), 0, makeLtiSettings()),
    ltiKeys: platform.keys,
  });
});

afterAll(async () => {
  await app.close();
  await testDb.drop();
});

const me = (token?: string, headers: Record<string, string> = {}) =>
  app.inject({
    url: "/api/me",
    headers: { ...(token === undefined ? {} : { cookie: `${HTTPS_COOKIE}=${token}` }), ...headers },
  });

describe("GET /api/me", () => {
  test("answers a Canvas session with the display name and the login", async () => {
    const { launch } = await runLaunch(app, platform.signer, HTTPS_ORIGIN, { person: sam });
    const response = await me(cookieOf(launch, HTTPS_COOKIE)!.value);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json/);
    expect(response.json()).toEqual({ name: `${sam.givenName} ${sam.familyName}`, login: sam.loginId });
  });

  test("answers a password session with an empty name", async () => {
    const { pam } = await makeAccounts(testDb.db, ["pam"]);
    const response = await me(await sessionToken(testDb.db, pam!, Date.now()));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ name: "", login: "pam" });
  });

  test("is never cached", async () => {
    const { quinn } = await makeAccounts(testDb.db, ["quinn"]);
    const response = await me(await sessionToken(testDb.db, quinn!, Date.now()));
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  test("answers 401 without a session, and as a sign-in redirect to a browser", async () => {
    const plain = await me();
    expect(plain.statusCode).toBe(401);
    expect(plain.body).not.toContain("login");
    expect(plain.headers["cache-control"]).toBeUndefined();
    const page = await me(undefined, { accept: "text/html" });
    expect(page.statusCode).toBe(303);
    expect(page.headers.location).toBe("/sign-in");
  });

  test("answers 401 for a session token the server does not know", async () => {
    expect((await me("not-a-session")).statusCode).toBe(401);
  });
});
