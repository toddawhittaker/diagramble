// Stands in for the server-backed specs when `DATABASE_URL` is not set, so a local run
// reports them skipped instead of failing (the config prints how to start PostgreSQL).
import { test } from "@playwright/test";

test("the server-backed specs need a PostgreSQL database", () => {
  test.skip(true, "DATABASE_URL is not set");
});
