// The browser's side of the save routes (docs/SPEC.md sections 3.9 and 4.1). The
// server's schemas are the truth; these types repeat them by hand, because the web
// app and the server never import each other.
import type { Command, ProjectDocument } from "@diagramble/model";

export type OpenReply = {
  projectId: string;
  editSessionId: string;
  editing: boolean;
  version: number;
  savedAt: string;
  document: ProjectDocument;
};

export type SaveBody = { editSessionId: string; seq: number; command: Command };

/** Every way the server, or the network, can answer one request. */
type Failure =
  | { kind: "notFound" }
  | { kind: "signedOut" }
  | { kind: "retry" }
  | { kind: "unexpected"; status: number };

export type OpenResult = { kind: "opened"; reply: OpenReply } | Failure;

export type SaveResult =
  | { kind: "saved"; seq: number; savedAt: string }
  | { kind: "notEditing" }
  | { kind: "outOfOrder"; expected: number }
  | { kind: "idInUse"; ids: string[] }
  | { kind: "mismatch" }
  | { kind: "tooLarge" }
  | Failure;

export type HeartbeatResult = { kind: "ok"; editing: boolean; version: number } | Failure;

export type TakeOverReply = {
  editSessionId: string;
  version: number;
  savedAt: string;
  document: ProjectDocument;
};

export type TakeOverResult = { kind: "ok"; reply: TakeOverReply } | Failure;

export type SaveApi = {
  open(courseId: string | null): Promise<OpenResult>;
  save(projectId: string, body: SaveBody): Promise<SaveResult>;
  heartbeat(projectId: string, editSessionId: string): Promise<HeartbeatResult>;
  takeOver(projectId: string, editSessionId: string): Promise<TakeOverResult>;
  /**
   * Gives up the lease. It is sent with keepalive, so it still goes as the page goes away;
   * it resolves once answered or failed, for a caller that must wait for it.
   */
  release(projectId: string, editSessionId: string): Promise<void>;
};

type Reply = { status: number; body: Record<string, unknown> };

export function createSaveApi(fetchFn: typeof fetch): SaveApi {
  async function post(path: string, body: unknown): Promise<Reply | "network"> {
    let response: Response;
    try {
      response = await fetchFn(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      return "network";
    }
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      // A reply with no JSON body, such as a 413 or a proxy's error page.
    }
    const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
    return { status: response.status, body: record };
  }

  function failure(reply: Reply | "network"): Failure {
    // A 429 asks the browser to slow down, so it is held and sent again like a 5xx.
    if (reply === "network" || reply.status >= 500 || reply.status === 429) return { kind: "retry" };
    if (reply.status === 401) return { kind: "signedOut" };
    if (reply.status === 404) return { kind: "notFound" };
    return { kind: "unexpected", status: reply.status };
  }

  function projectPath(projectId: string, rest: string): string {
    return `/api/projects/${encodeURIComponent(projectId)}/${rest}`;
  }

  return {
    async open(courseId) {
      const reply = await post("/api/projects/open", { courseId });
      if (reply !== "network" && reply.status === 200) {
        return { kind: "opened", reply: reply.body as OpenReply };
      }
      return failure(reply);
    },

    async save(projectId, body) {
      const reply = await post(projectPath(projectId, "commands"), body);
      if (reply === "network") return failure(reply);
      const { status, body: answer } = reply;
      if (status === 200) {
        return { kind: "saved", seq: answer.seq as number, savedAt: answer.savedAt as string };
      }
      if (status === 409 && answer.code === "notEditing") return { kind: "notEditing" };
      if (status === 409 && answer.code === "outOfOrder") {
        return { kind: "outOfOrder", expected: answer.expected as number };
      }
      if (status === 422 && answer.code === "idInUse" && Array.isArray(answer.ids)) {
        return { kind: "idInUse", ids: answer.ids.filter((id): id is string => typeof id === "string") };
      }
      if (status === 422 && (answer.code === "invalid" || answer.code === "refused")) {
        return { kind: "mismatch" };
      }
      if (status === 413) return { kind: "tooLarge" };
      return failure(reply);
    },

    async heartbeat(projectId, editSessionId) {
      const reply = await post(projectPath(projectId, "editing"), { editSessionId, action: "heartbeat" });
      if (reply !== "network" && reply.status === 200) {
        return { kind: "ok", editing: reply.body.editing === true, version: reply.body.version as number };
      }
      return failure(reply);
    },

    async takeOver(projectId, editSessionId) {
      const reply = await post(projectPath(projectId, "editing"), { editSessionId, action: "takeOver" });
      if (reply !== "network" && reply.status === 200) {
        return { kind: "ok", reply: reply.body as TakeOverReply };
      }
      return failure(reply);
    },

    release(projectId, editSessionId) {
      return fetchFn(projectPath(projectId, "editing"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ editSessionId, action: "release" }),
        keepalive: true,
      }).then(
        () => undefined,
        () => {
          // The lease lapses on its own within a minute (SPEC.md section 3.9).
        },
      );
    },
  };
}
