// The Canvas launch through the server (SPEC.md section 1, "Canvas launch", "Sign-in",
// "Host names"; section 3.9): login, launch, the cookies, framing, and the refusals.

import { CLIENT_ID, COURSES, PEOPLE } from "@diagramble/mock-lti";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { endSession } from "../accounts/sessions.ts";
import { findLtiMethod, setDisabled } from "../accounts/store.ts";
import { createTestDb, type TestDb } from "../db/testing.ts";
import {
  cookieOf,
  HTTPS_COOKIE,
  HTTPS_ORIGIN,
  makeAccounts,
  makeSettings,
  makeStaticDir,
  PASSWORD,
  sessionToken,
  setCookieLines,
  signIn,
} from "../security/harness.ts";
import { buildServer } from "../server.ts";
import { FRAMED_SENTENCE, REFUSAL_SENTENCE, renderRefusalPage } from "./pages.ts";
import { stateCookieName } from "./state.ts";
import { AUTH_URL, LAUNCH_ORIGINS, makeLtiSettings, makePlatform, PLATFORM, postLaunch, runLaunch } from "./testing.ts";

const STATE_COOKIE = stateCookieName({ appOrigin: HTTPS_ORIGIN });
const ivy = PEOPLE.find((p) => p.key === "ivy")!;
const sam = PEOPLE.find((p) => p.key === "sam")!;
const lee = PEOPLE.find((p) => p.key === "lee")!;
const una = PEOPLE.find((p) => p.key === "una")!;
const course = COURSES[0]!;

let testDb: TestDb;
let app: FastifyInstance;
let unset: FastifyInstance;
let platform: Awaited<ReturnType<typeof makePlatform>>;
const logLines: string[] = [];

beforeAll(async () => {
  testDb = await createTestDb();
  platform = await makePlatform();
  const staticDir = makeStaticDir();
  app = await buildServer({
    db: testDb.db,
    settings: makeSettings(HTTPS_ORIGIN, staticDir, 0, makeLtiSettings()),
    ltiKeys: platform.keys,
    logger: { stream: { write: (line: string) => void logLines.push(line) } },
  });
  unset = await buildServer({ db: testDb.db, settings: makeSettings(HTTPS_ORIGIN, staticDir) });
});

afterAll(async () => {
  await app.close();
  await unset.close();
  await testDb.drop();
});

const launch = (options: Parameters<typeof runLaunch>[3] = {}) =>
  runLaunch(app, platform.signer, HTTPS_ORIGIN, options);

async function membership(accountId: string) {
  return testDb.db
    .selectFrom("course_members")
    .innerJoin("courses", "courses.id", "course_members.course_id")
    .select(["courses.id", "courses.context_id", "course_members.role"])
    .where("account_id", "=", accountId)
    .execute();
}

function expectRefused(response: Awaited<ReturnType<typeof postLaunch>>, status: number) {
  expect(response.statusCode).toBe(status);
  expect(response.headers["content-type"]).toMatch(/^text\/html/);
  expect(response.body).toContain(REFUSAL_SENTENCE);
  expect(cookieOf(response, HTTPS_COOKIE)).toBeUndefined();
}

describe("the login", () => {
  test("stores a state, sets the state cookie and redirects to the platform", async () => {
    const { login } = await launch({ person: sam });
    expect(login.statusCode).toBe(303);
    const to = new URL(login.headers.location as string);
    expect(`${to.origin}${to.pathname}`).toBe(AUTH_URL);
    expect(to.searchParams.get("redirect_uri")).toBe(`${HTTPS_ORIGIN}/lti/launch`);
    const line = setCookieLines(login).find((l) => l.startsWith(`${STATE_COOKIE}=`))!;
    expect(line).toMatch(/; Secure/);
    expect(line).toMatch(/; HttpOnly/);
    expect(line).toMatch(/; SameSite=None/);
    expect(line).not.toMatch(/Partitioned/);
    expect(line).toMatch(/; Path=\/(;|$)/);
    expect(line).toMatch(/; Max-Age=600/);
  });

  test("POST is exempt from the app's Origin check and answers 303", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/lti/login",
      headers: { origin: PLATFORM, "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({ iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/` }).toString(),
    });
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toMatch(new RegExp(`^${AUTH_URL}\\?`));
  });

  test("a request with no Sec-Fetch-Dest header is a normal login", async () => {
    const response = await app.inject({
      url: "/lti/login",
      query: { iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/` },
    });
    expect(response.statusCode).toBe(303);
  });

  test("a login inside a legacy frame element is refused as framed too", async () => {
    const response = await app.inject({
      url: "/lti/login",
      query: { iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/`, client_id: CLIENT_ID },
      headers: { "sec-fetch-dest": "frame" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain(FRAMED_SENTENCE);
    expect(setCookieLines(response)).toEqual([]);
  });

  test("a login inside a frame answers the framed page, stores no state, sets no cookie, and logs framed", async () => {
    const before = await testDb.db.selectFrom("lti_login_states").select("state_hash").execute();
    logLines.length = 0;
    const response = await app.inject({
      url: "/lti/login",
      query: { iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/`, client_id: CLIENT_ID },
      headers: { "sec-fetch-dest": "iframe" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.headers["content-type"]).toMatch(/^text\/html/);
    expect(response.body).toContain(FRAMED_SENTENCE);
    expect(response.body).not.toContain(REFUSAL_SENTENCE);
    expect(response.headers.location).toBeUndefined();
    expect(setCookieLines(response)).toEqual([]);
    expect(await testDb.db.selectFrom("lti_login_states").select("state_hash").execute()).toEqual(before);
    const logged = logLines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.reason);
    expect(logged?.reason).toBe("framed");
  });

  test("a POSTed login inside a frame is refused the same way", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/lti/login",
      headers: { origin: PLATFORM, "content-type": "application/x-www-form-urlencoded", "sec-fetch-dest": "iframe" },
      payload: new URLSearchParams({ iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/` }).toString(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain(FRAMED_SENTENCE);
    expect(setCookieLines(response)).toEqual([]);
  });

  test("a request that is not a navigation is refused", async () => {
    const response = await app.inject({
      url: "/lti/login",
      query: { iss: PLATFORM, login_hint: sam.sub },
      headers: { "sec-fetch-dest": "script" },
    });
    expectRefused(response, 400);
  });
});

describe("a good launch", () => {
  test("signs a new person in and redirects to our course ID", async () => {
    const { launch: response } = await launch({ person: sam, course });
    expect(response.statusCode).toBe(303);
    const method = await findLtiMethod(testDb.db, PLATFORM, sam.sub);
    expect(method).toBeDefined();
    const rows = await membership(method!.accountId);
    expect(rows).toEqual([{ id: expect.any(String), context_id: course.id, role: "student" }]);
    expect(response.headers.location).toBe(`/?course=${rows[0]!.id}`);

    const session = cookieOf(response, HTTPS_COOKIE)!;
    const page = await app.inject({ url: "/", headers: { cookie: `${HTTPS_COOKIE}=${session.value}` } });
    expect(page.statusCode).toBe(200);
  });

  test("the launch session cookie is Secure, HttpOnly, SameSite=Lax, not Partitioned, Path=/, and the only one of its name", async () => {
    const { launch: response } = await launch({ person: sam });
    const line = setCookieLines(response).find((l) => l.startsWith(`${HTTPS_COOKIE}=`))!;
    expect(line).toMatch(/; Secure/);
    expect(line).toMatch(/; HttpOnly/);
    expect(line).toMatch(/; SameSite=Lax/);
    expect(line).not.toMatch(/Partitioned/);
    expect(line).toMatch(/; Path=\/(;|$)/);
    expect(line).not.toMatch(/Domain=/i);
    expect(setCookieLines(response).filter((l) => l.startsWith(`${HTTPS_COOKIE}=`))).toHaveLength(1);
    // The state cookie is cleared, with the attributes it was set with.
    const state = setCookieLines(response).find((l) => l.startsWith(`${STATE_COOKIE}=;`))!;
    expect(state).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(state).toMatch(/; SameSite=None/);
    expect(state).not.toMatch(/Partitioned/);
  });

  test("a second launch reuses the account and refreshes the role", async () => {
    await launch({ person: ivy, role: "Learner" });
    const first = await findLtiMethod(testDb.db, PLATFORM, ivy.sub);
    expect((await membership(first!.accountId))[0]!.role).toBe("student");
    await launch({ person: ivy, role: "Instructor" });
    const second = await findLtiMethod(testDb.db, PLATFORM, ivy.sub);
    expect(second).toEqual(first);
    expect((await membership(first!.accountId))[0]!.role).toBe("instructor");
  });

  describe("the display name", () => {
    async function storedName(person: typeof sam): Promise<string> {
      const method = await findLtiMethod(testDb.db, PLATFORM, person.sub);
      const row = await testDb.db
        .selectFrom("accounts")
        .select("display_name")
        .where("id", "=", method!.accountId)
        .executeTakeFirstOrThrow();
      return row.display_name;
    }

    test("is stored on the first launch and follows a change in Canvas on the next", async () => {
      await launch({ person: lee });
      expect(await storedName(lee)).toBe(`${lee.givenName} ${lee.familyName}`);
      await launch({ person: { ...lee, givenName: "Leigh", familyName: "Renamed" } });
      expect(await storedName(lee)).toBe("Leigh Renamed");
    });

    test("is kept when a later launch carries no name", async () => {
      await launch({ person: lee });
      await launch({ person: { ...lee, givenName: "", familyName: "" } });
      expect(await storedName(lee)).toBe(`${lee.givenName} ${lee.familyName}`);
    });

    test("stays empty when the first launch carries no name", async () => {
      await launch({ person: { ...una, givenName: "", familyName: "" } });
      expect(await storedName(una)).toBe("");
    });
  });

  // A real browser sends no Lax session cookie on the platform's cross-site POST, so a
  // launch cannot end the session it replaces; that session ends at its 24-hour limit.
  test("makes a new session and leaves the one the browser sent to end at its limit", async () => {
    const accounts = await makeAccounts(testDb.db, ["sentbefore"]);
    const old = await sessionToken(testDb.db, accounts.sentbefore!, Date.now());
    const response = await runLaunchWithSession(old);
    expect(response.statusCode).toBe(303);
    expect(cookieOf(response, HTTPS_COOKIE)!.value).not.toBe(old);
    const reuse = await app.inject({ url: "/", headers: { cookie: `${HTTPS_COOKIE}=${old}` } });
    expect(reuse.statusCode).toBe(200);
    await endSession(testDb.db, old);
  });
});

/** A launch that also sends a session cookie beside the state cookie. */
async function runLaunchWithSession(token: string) {
  const login = await app.inject({
    url: "/lti/login",
    query: { iss: PLATFORM, login_hint: sam.sub, target_link_uri: `${HTTPS_ORIGIN}/` },
  });
  const redirect = new URL(login.headers.location as string);
  const state = redirect.searchParams.get("state")!;
  const stateCookie = `${STATE_COOKIE}=${cookieOf(login, STATE_COOKIE)!.value}`;
  const { launchClaims, signLaunch } = await import("@diagramble/mock-lti");
  const claims = launchClaims({
    issuer: PLATFORM,
    toolUrl: HTTPS_ORIGIN,
    person: sam,
    course,
    role: sam.role,
    nonce: redirect.searchParams.get("nonce")!,
    now: Math.floor(Date.now() / 1000),
  });
  return postLaunch(app, { state, id_token: await signLaunch(platform.signer, claims) }, stateCookie, {
    cookie: `${stateCookie}; ${HTTPS_COOKIE}=${token}`,
  });
}

describe("the launch's Origin", () => {
  test.each([
    ["missing", undefined],
    ["null", "null"],
    ["the app's own", HTTPS_ORIGIN],
    ["another site", "https://evil.example"],
    ["a Canvas host's other port", "https://school.instructure.com:8443"],
  ])("%s is refused with 403", async (_name, origin) => {
    const run = await launch({ person: sam });
    const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded", cookie: run.stateCookie };
    if (origin !== undefined) headers.origin = origin;
    const response = await app.inject({
      method: "POST",
      url: "/lti/launch",
      headers,
      payload: new URLSearchParams(run.form).toString(),
    });
    expectRefused(response, 403);
  });
});

describe("the launch's accepted Origins", () => {
  test.each([
    ["the platform's", PLATFORM],
    ["a listed launch origin", LAUNCH_ORIGINS[1]!],
  ])("%s is accepted", async (_name, origin) => {
    const { launch: response } = await launch({ person: sam, headers: { origin } });
    expect(response.statusCode).toBe(303);
  });
});

/** The line that clears the state cookie, if the reply has one. */
const stateCleared = (response: Awaited<ReturnType<typeof postLaunch>>) =>
  setCookieLines(response).find((l) => l.startsWith(`${STATE_COOKIE}=;`) && /Max-Age=0|Expires=Thu, 01 Jan 1970/.test(l));

describe("refusals", () => {
  test("the refusal page states its sentence once, with no live region", async () => {
    const { launch: response } = await launch({ person: sam, defect: "expired" });
    expect(response.body).toContain(REFUSAL_SENTENCE);
    expect(response.body).not.toContain('role="alert"');
  });

  test("a refused launch clears the state cookie", async () => {
    const run = await launch({ person: sam, defect: "bad_signature" });
    expectRefused(run.launch, 401);
    expect(stateCleared(run.launch)).not.toMatch(/Partitioned/);
    const first = await launch({ person: sam });
    const other = await launch({ person: sam });
    expect(stateCleared(await postLaunch(app, first.form, other.stateCookie))).toBeDefined();
  });

  test("a replayed launch, same token and state, is refused at the state step", async () => {
    const run = await launch({ person: sam });
    expect(run.launch.statusCode).toBe(303);
    logLines.length = 0;
    const again = await postLaunch(app, run.form, run.stateCookie);
    expectRefused(again, 401);
    const logged = logLines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.reason);
    expect(logged?.reason).toBe("state_unknown");
  });

  test("a state cookie that does not match the form is refused", async () => {
    const run = await launch({ person: sam });
    const other = await launch({ person: sam });
    expectRefused(await postLaunch(app, run.form, other.stateCookie), 401);
  });

  test("a disabled account is refused", async () => {
    const tom = PEOPLE.find((p) => p.key === "tom")!;
    await launch({ person: tom });
    const method = await findLtiMethod(testDb.db, PLATFORM, tom.sub);
    await setDisabled(testDb.db, method!.accountId, true);
    const { launch: response } = await launch({ person: tom });
    expectRefused(response, 403);
  });

  test("a launch with no course is refused", async () => {
    const { launch: response } = await launch({ person: sam, defect: "missing_context" });
    expectRefused(response, 401);
  });

  test("a bad token is refused, and the log holds no token, cookie or body", async () => {
    logLines.length = 0;
    const run = await launch({ person: sam, defect: "bad_signature" });
    expectRefused(run.launch, 401);
    const log = logLines.join("\n");
    expect(log).toContain("Canvas launch refused");
    expect(log).not.toContain(run.form.id_token);
    expect(log).not.toContain(run.form.state);
    expect(log).not.toContain(run.stateCookie.split("=")[1]!);
  });
});

describe("framing", () => {
  const ancestors = (policy: unknown) =>
    String(policy)
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("frame-ancestors"));

  test("the app's pages are never framed, even with the launch set up", async () => {
    const { launch: response } = await launch({ person: sam });
    const session = cookieOf(response, HTTPS_COOKIE)!.value;
    const page = await app.inject({ url: "/", headers: { cookie: `${HTTPS_COOKIE}=${session}` } });
    expect(ancestors(page.headers["content-security-policy"])).toBe("frame-ancestors 'none'");
    expect(page.headers["x-frame-options"]).toBeUndefined();
  });

  test("the refusal page is never framed", async () => {
    const { launch: response } = await launch({ person: sam, defect: "expired" });
    expect(ancestors(response.headers["content-security-policy"])).toBe("frame-ancestors 'none'");
  });

  test("only the framed-launch page may be framed, and it has no form, script or cookie", async () => {
    const response = await app.inject({
      url: "/lti/login",
      query: { iss: PLATFORM },
      headers: { "sec-fetch-dest": "iframe" },
    });
    expect(response.headers["content-security-policy"]).toBe(
      "default-src 'none'; style-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors *",
    );
    expect(response.body).not.toMatch(/<form|<script|<iframe/i);
    expect(setCookieLines(response)).toEqual([]);
  });

  test.each(["/sign-in", "/lti/jwks"])("%s is never framed", async (url) => {
    const response = await app.inject({ url });
    expect(response.statusCode).toBe(200);
    expect(ancestors(response.headers["content-security-policy"])).toBe("frame-ancestors 'none'");
    expect(response.headers["x-frame-options"]).toBeUndefined();
  });

  test("without LTI the app's pages are never framed", async () => {
    const page = await unset.inject({ url: "/sign-in" });
    expect(ancestors(page.headers["content-security-policy"])).toBe("frame-ancestors 'none'");
  });
});

describe("the tool's key set", () => {
  test("publishes only public members", async () => {
    const response = await app.inject({ url: "/lti/jwks" });
    const { keys } = response.json() as { keys: Record<string, unknown>[] };
    expect(keys).toHaveLength(1);
    for (const name of ["d", "p", "q", "dp", "dq", "qi"]) expect(keys[0]).not.toHaveProperty(name);
  });
});

describe("with no LTI settings", () => {
  test.each([
    ["GET", "/lti/login"],
    ["GET", "/lti/jwks"],
    ["POST", "/lti/login"],
    ["POST", "/lti/launch"],
  ])("%s %s answers 404 to a signed-in person", async (method, url) => {
    const name = `unset${method}${url.replaceAll("/", "")}`;
    const accounts = await makeAccounts(testDb.db, [name]);
    const token = await sessionToken(testDb.db, accounts[name]!, Date.now());
    const response = await unset.inject({
      method: method as "GET" | "POST",
      url,
      headers: { origin: HTTPS_ORIGIN, cookie: `${HTTPS_COOKIE}=${token}` },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("sign-out", () => {
  test("clears the one session cookie, SameSite=Lax and not Partitioned", async () => {
    const response = await app.inject({ method: "POST", url: "/sign-out", headers: { origin: HTTPS_ORIGIN } });
    expect(response.statusCode).toBe(303);
    const lines = setCookieLines(response).filter((l) => l.startsWith(`${HTTPS_COOKIE}=;`));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/Max-Age=0/);
    expect(lines[0]).toMatch(/; SameSite=Lax/);
    expect(lines[0]).not.toMatch(/Partitioned/);
  });
});

describe("a password sign-in beside a launch", () => {
  test("sets one SameSite=Lax cookie, not Partitioned, and nothing else of its name", async () => {
    await makeAccounts(testDb.db, ["pwperson"]);
    const response = await signIn(app, HTTPS_ORIGIN, { username: "pwperson", password: PASSWORD });
    expect(response.statusCode).toBe(303);
    const lines = setCookieLines(response).filter((l) => l.startsWith(`${HTTPS_COOKIE}=`));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/; SameSite=Lax/);
    expect(lines[0]).not.toMatch(/Partitioned/);
  });
});

describe("when the platform's key set cannot be fetched", () => {
  test("the launch answers 503 with the same refusal page, logs why, and makes no session", async () => {
    const lines: string[] = [];
    const down = await buildServer({
      db: testDb.db,
      settings: makeSettings(HTTPS_ORIGIN, makeStaticDir(), 0, makeLtiSettings()),
      ltiKeys: () => Promise.reject(new Error("network down")),
      logger: { stream: { write: (line: string) => void lines.push(line) } },
    });
    try {
      const run = await runLaunch(down, platform.signer, HTTPS_ORIGIN, { person: sam });
      expect(run.launch.statusCode).toBe(503);
      expect(run.launch.body).toBe(renderRefusalPage());
      expect(cookieOf(run.launch, HTTPS_COOKIE)).toBeUndefined();
      const reasons = lines
        .map((line) => JSON.parse(line) as { msg?: string; reason?: string; statusCode?: number })
        .filter((entry) => entry.msg === "Canvas launch refused");
      expect(reasons).toEqual([expect.objectContaining({ reason: "keyset_unavailable", statusCode: 503 })]);
      expect(lines.join("\n")).not.toContain(run.form.id_token);
    } finally {
      await down.close();
    }
  });
});
