import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { staticFiles } from "./static.ts";

// The web build's deep-link fallback (SPEC.md section 3.9): a page address the server
// has no file for gets index.html, so the router can read it. These tests run without the
// guard, which refuses a signed-out request before it reaches this handler.

const INDEX = "<!doctype html><title>Web build</title>";
const HTML = { accept: "text/html,application/xhtml+xml" };

let app: FastifyInstance;

beforeAll(async () => {
  const root = mkdtempSync(path.join(tmpdir(), "diagramble-static-test-"));
  writeFileSync(path.join(root, "index.html"), INDEX);
  mkdirSync(path.join(root, "assets"));
  writeFileSync(path.join(root, "assets", "app.js"), "console.log('app');");
  app = Fastify();
  app.get("/api/known", async () => "known");
  await staticFiles(app, root);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("the deep-link fallback", () => {
  test("a page address that accepts HTML gets index.html as a 200 with its headers", async () => {
    const root = await app.inject({ url: "/", headers: HTML });
    const deep = await app.inject({ url: "/courses/abc/diagrams/x", headers: HTML });
    expect(deep.statusCode).toBe(200);
    expect(deep.body).toBe(INDEX);
    for (const name of ["content-type", "cache-control", "content-length"]) {
      expect(deep.headers[name]).toBe(root.headers[name]);
    }
  });

  test("a query string does not change the answer", async () => {
    const deep = await app.inject({ url: "/courses/abc/?x=1", headers: HTML });
    expect(deep.statusCode).toBe(200);
    expect(deep.body).toBe(INDEX);
  });

  test("HEAD gets the headers and no body", async () => {
    const deep = await app.inject({ method: "HEAD", url: "/courses/abc/", headers: HTML });
    expect(deep.statusCode).toBe(200);
    expect(deep.headers["content-type"]).toContain("text/html");
    expect(deep.body).toBe("");
  });

  test.each(["/api/whatever", "/api", "/lti/whatever", "/lti"])("%s is never index.html", async (url) => {
    const response = await app.inject({ url, headers: HTML });
    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain("Web build");
  });

  test.each(["/API/x", "/Api/x", "/API%2Fx", "/api%2fx", "/%61pi/x", "/LTI/x", "/Lti", "/lti%2Flaunch", "/ASSETS/x.js", "/Assets/app.js", "/assets%2Fx.js"])(
    "%s is never index.html, whatever its case or escapes",
    async (url) => {
      const response = await app.inject({ url, headers: HTML });
      expect(response.statusCode).toBe(404);
      expect(response.body).not.toContain("Web build");
    },
  );

  // Fastify refuses an undecodable path with its own 400 before routing, so the fallback
  // never sees one; the test pins that no such path is answered with index.html.
  test("a path that does not decode is never index.html", async () => {
    for (const url of ["/%E0", "/courses/%E0%A4/", "/%"]) {
      const response = await app.inject({ url, headers: HTML });
      expect(response.statusCode, url).toBeGreaterThanOrEqual(400);
      expect(response.body).not.toContain("Web build");
    }
  });

  test("an escaped page address that decodes to no API path still gets index.html", async () => {
    const response = await app.inject({ url: "/courses/a%20b/", headers: HTML });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX);
  });

  test("a missing asset is 404, even when the browser asks for HTML", async () => {
    for (const headers of [{}, { accept: "*/*" }, { accept: "application/javascript" }, HTML]) {
      const response = await app.inject({ url: "/assets/x.js", headers });
      expect(response.statusCode).toBe(404);
    }
    expect((await app.inject({ url: "/assets/app.js" })).statusCode).toBe(200);
  });

  test("a request that does not accept HTML is 404", async () => {
    expect((await app.inject({ url: "/courses/abc/" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/courses/abc/", headers: { accept: "application/json" } })).statusCode).toBe(
      404,
    );
  });

  test("only GET and HEAD fall back", async () => {
    const response = await app.inject({ method: "POST", url: "/courses/abc/", headers: HTML });
    expect(response.statusCode).toBe(404);
  });

  test("a known route still answers as itself", async () => {
    expect((await app.inject({ url: "/api/known", headers: HTML })).body).toBe("known");
  });
});
