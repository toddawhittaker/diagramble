import type { Kysely } from "kysely";
import { sql } from "kysely";

/**
 * The name a person is shown by: the Canvas launch sets it, a password account keeps
 * it empty (SPEC.md section 1, "Canvas launch").
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table accounts add column display_name text not null default ''`.execute(db);
}
