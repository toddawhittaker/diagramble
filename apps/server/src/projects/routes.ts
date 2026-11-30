// The save routes of SPEC.md sections 3.6 and 3.9: open a project, save one command,
// and run the editing lease. JSON under /api/, so they never meet the static files or
// the fixed /lti/* routes. The guard (guard.ts) already answers 401 when signed out and
// 403 for a cross-origin POST; these routes add nothing to its exemptions.

import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "../db/schema.ts";
import { heartbeat, release } from "./editing.ts";
import { createSaveLimiter } from "./save-limit.ts";
import { MAX_DOCUMENT_BYTES, openProject, ownsProject, saveCommand, takeOverProject } from "./store.ts";

/** The largest command body; a larger one is refused with 413 before it is read (SPEC.md section 3.6). */
export const MAX_COMMAND_BODY_BYTES = 256 * 1024;

/** Open and editing bodies hold a few ids; anything near this is not one. */
const SMALL_BODY_BYTES = 4 * 1024;

// The server makes these ids in base64url; nothing else names a session.
const editSessionId = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);

const openBody = z.object({ courseId: z.string().max(64).nullable() });

const commandBody = z.object({
  editSessionId,
  seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  // The model's own schemas judge the arguments; only the envelope is checked here.
  command: z.object({ type: z.string().min(1).max(100), args: z.unknown().optional() }),
});

const editingBody = z.object({
  editSessionId,
  action: z.enum(["heartbeat", "takeOver", "release"]),
});

const NO_COURSE_PROJECT = "This course has no project for you.";
const NO_PROJECT = "That project was not found.";
const TAKEN_OVER = "Another tab took over editing this project.";
const BAD_REQUEST = "That request was not in the form the server expects.";
const BODY_TOO_LARGE = `That change is larger than ${MAX_COMMAND_BODY_BYTES / 1024} KB, so it was not saved.`;
const SMALL_BODY_TOO_LARGE = `That request is larger than ${SMALL_BODY_BYTES / 1024} KB, so the server did not read it.`;
const SERVER_ERROR = "Something went wrong on the server. Your work is held in this tab and will be sent again.";
const TOO_MANY = "Changes are arriving faster than the server takes them, so this one will be sent again in a moment.";
const DOCUMENT_TOO_LARGE = `That change would make the project larger than ${MAX_DOCUMENT_BYTES / (1024 * 1024)} MB, so it was not saved.`;

function outOfOrder(seq: number, expected: number): string {
  return `That change is numbered ${seq}, but the project is waiting for number ${expected}.`;
}

/** The guard lets no signed-out request reach these routes. */
function accountOf(request: FastifyRequest): string {
  if (request.signedIn === null) throw new Error("A signed-out request reached a project route.");
  return request.signedIn.accountId;
}

function notFound(reply: FastifyReply, message: string): FastifyReply {
  return reply.code(404).send({ code: "notFound", message });
}

function badRequest(reply: FastifyReply): FastifyReply {
  return reply.code(400).send({ code: "invalid", message: BAD_REQUEST });
}

export function projectRoutes(
  app: FastifyInstance,
  { db, now }: { db: Kysely<Database>; now: () => number },
): void {
  const limiter = createSaveLimiter({ now });

  /** Refuse the request with 429 when the account has spent its allowance; opening, saves and the lease share it. */
  async function limited(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
    const check = limiter.take(accountOf(request));
    if (check.allowed) return undefined;
    return reply
      .code(429)
      .header("retry-after", String(check.retryAfterSeconds))
      .send({ code: "tooMany", message: TOO_MANY });
  }

  // Its own scope, so the error handler below answers these routes only.
  void app.register(async (scope) => {
    scope.setErrorHandler((error: FastifyError, request, reply) => {
      const status = typeof error.statusCode === "number" ? error.statusCode : 500;
      if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
        const small = request.routeOptions.bodyLimit === SMALL_BODY_BYTES;
        return reply.code(413).send({ code: "tooLarge", message: small ? SMALL_BODY_TOO_LARGE : BODY_TOO_LARGE });
      }
      if (status >= 400 && status < 500) return badRequest(reply.code(status));
      // The internal error is logged, never sent: it may name tables or hold a student's text.
      request.log.error(error);
      return reply.code(500).send({ code: "serverError", message: SERVER_ERROR });
    });

    scope.post("/api/projects/open", { bodyLimit: SMALL_BODY_BYTES, preHandler: limited }, async (request, reply) => {
      const body = openBody.safeParse(request.body);
      if (!body.success) return badRequest(reply);
      const opened = await openProject(db, accountOf(request), body.data.courseId, new Date(now()));
      if (opened === undefined) return notFound(reply, NO_COURSE_PROJECT);
      return {
        projectId: opened.projectId,
        editSessionId: opened.editSessionId,
        editing: opened.editing,
        version: opened.version,
        savedAt: opened.savedAt.toISOString(),
        document: opened.document,
      };
    });

    scope.post<{ Params: { projectId: string } }>(
      "/api/projects/:projectId/commands",
      { bodyLimit: MAX_COMMAND_BODY_BYTES, preHandler: limited },
      async (request, reply) => {
        const body = commandBody.safeParse(request.body);
        if (!body.success) return badRequest(reply);
        const result = await saveCommand(
          db,
          {
            accountId: accountOf(request),
            projectId: request.params.projectId,
            editSessionId: body.data.editSessionId,
            seq: body.data.seq,
            command: body.data.command,
          },
          new Date(now()),
        );
        if (result.ok) return { seq: result.seq, savedAt: result.savedAt.toISOString() };
        switch (result.code) {
          case "notFound":
            return notFound(reply, NO_PROJECT);
          case "notEditing":
            return reply.code(409).send({ code: "notEditing", message: TAKEN_OVER });
          case "outOfOrder":
            return reply.code(409).send({
              code: "outOfOrder",
              expected: result.expected,
              message: outOfOrder(body.data.seq, result.expected),
            });
          case "tooLarge":
            return reply.code(413).send({ code: "tooLarge", message: DOCUMENT_TOO_LARGE });
          case "idInUse":
            return reply
              .code(422)
              .send({ code: "idInUse", ids: result.ids ?? [], message: result.message });
          default:
            return reply.code(422).send({ code: result.code, message: result.message });
        }
      },
    );

    scope.post<{ Params: { projectId: string } }>(
      "/api/projects/:projectId/editing",
      { bodyLimit: SMALL_BODY_BYTES, preHandler: limited },
      async (request, reply) => {
        const body = editingBody.safeParse(request.body);
        if (!body.success) return badRequest(reply);
        const { projectId } = request.params;
        const accountId = accountOf(request);
        const { editSessionId: session, action } = body.data;
        const at = new Date(now());
        if (action === "takeOver") {
          const taken = await takeOverProject(db, accountId, projectId, at);
          if (taken === undefined) return notFound(reply, NO_PROJECT);
          return {
            editing: true,
            editSessionId: taken.editSessionId,
            version: taken.version,
            savedAt: taken.savedAt.toISOString(),
            document: taken.document,
          };
        }

        // The lease functions check no owner, so ownership is settled here, cheaply: a
        // heartbeat comes every 20 seconds and must not read the document.
        if (!(await ownsProject(db, accountId, projectId))) return notFound(reply, NO_PROJECT);
        if (action === "release") {
          await release(db, projectId, session);
          return reply.code(204).send();
        }
        const beat = await heartbeat(db, projectId, session, at);
        return beat ?? notFound(reply, NO_PROJECT);
      },
    );
  });
}
