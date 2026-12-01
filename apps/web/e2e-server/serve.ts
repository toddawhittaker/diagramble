// Starts the built server on a database made for this run, and drops it on the way out, so
// one run never sees another's projects. The server migrates the database itself at
// start-up (SPEC.md section 1, "Deployment").
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

// `pg` is the server workspace's dependency, so it is found as that workspace finds it.
const require = createRequire(new URL("../../server/package.json", import.meta.url));
const pg: typeof import("pg") = require("pg");

const shared = process.env["DATABASE_URL"];
if (shared === undefined) throw new Error("DATABASE_URL is not set");

const name = `diagramble_e2e_${process.pid}`;
const own = new URL(shared);
own.pathname = `/${name}`;

async function onSharedServer(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: shared });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

await onSharedServer(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await onSharedServer(`CREATE DATABASE "${name}"`);

const server = spawn(process.execPath, ["apps/server/src/main.ts"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: own.toString() },
});

let stopping = false;
function stop(): void {
  if (stopping) return;
  stopping = true;
  server.kill("SIGTERM");
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

server.on("exit", (code) => {
  void onSharedServer(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).finally(() => {
    process.exit(stopping ? 0 : (code ?? 1));
  });
});
