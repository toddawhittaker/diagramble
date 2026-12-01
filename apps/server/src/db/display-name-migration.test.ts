import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type TestDb, createTestDb } from "./testing.ts";

let testDb: TestDb;
beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.drop();
});

describe("0004_display_name: accounts", () => {
  test("a new account's display name is empty, and null is refused", async () => {
    const row = await testDb.db
      .insertInto("accounts")
      .values({ login: "someone" })
      .returning("display_name")
      .executeTakeFirstOrThrow();
    expect(row.display_name).toBe("");
    await expect(
      testDb.db.insertInto("accounts").values({ login: "nobody", display_name: null as unknown as string }).execute(),
    ).rejects.toThrow();
  });
});
