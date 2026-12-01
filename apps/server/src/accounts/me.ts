// `GET /api/me`: who the session belongs to, for the name in the top bar (SPEC.md
// section 1, "Sign-in" and "Canvas launch"). The guard (guard.ts) answers a request
// with no session before this route runs.

import type { FastifyInstance } from "fastify";
import type { Kysely } from "kysely";
import type { Database } from "../db/schema.ts";
import { findProfile } from "./store.ts";

export function meRoutes(app: FastifyInstance, db: Kysely<Database>): void {
  app.get("/api/me", async (request, reply) => {
    if (request.signedIn === null) throw new Error("A signed-out request reached /api/me.");
    const profile = await findProfile(db, request.signedIn.accountId);
    return reply.header("cache-control", "no-store").send({ name: profile.displayName, login: profile.login });
  });
}
