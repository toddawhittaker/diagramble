import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyRequest } from "fastify";

/** Paths that are never a page: the API, the Canvas launch, and the built files. */
const NOT_PAGES = ["/api", "/lti", "/assets"];

/** The path as a client reads it: decoded and lower-cased, or null when it does not decode. */
function readPath(request: FastifyRequest): string | null {
  try {
    return decodeURIComponent(request.url.split("?")[0] ?? "").toLowerCase();
  } catch {
    return null;
  }
}

function isPageRequest(request: FastifyRequest): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (!(request.headers.accept?.includes("text/html") ?? false)) return false;
  // `/API%2Fx` and `/Api/x` name the API to a client, so neither is a page.
  const pathname = readPath(request);
  if (pathname === null) return false;
  return !NOT_PAGES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * The web build at `/`, reached only signed in because the guard runs first. A page
 * address with no file, such as a deep link `/courses/<id>/`, gets `index.html` so the
 * router can read it; a missing asset, the API and the launch still answer 404
 * (SPEC.md section 3.9).
 */
export async function staticFiles(app: FastifyInstance, root: string): Promise<void> {
  // A dotfile such as `.env` is never served (SPEC.md section 1, "Sign-in").
  await app.register(fastifyStatic, { root, prefix: "/", dotfiles: "deny" });
  app.setNotFoundHandler((request, reply) => {
    if (isPageRequest(request)) return reply.sendFile("index.html");
    // What Fastify's own 404 sends.
    return reply.code(404).send({
      message: `Route ${request.method}:${request.url} not found`,
      error: "Not Found",
      statusCode: 404,
    });
  });
}
