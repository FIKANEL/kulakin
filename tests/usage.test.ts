import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": "203.0.113.7" }) }));

describe.skipIf(!process.env.DATABASE_URL)("hourly limits", async () => {
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const { allowUse } = await import("@/lib/usage");

  beforeAll(() => migrate(db, { migrationsFolder: "drizzle" }));
  beforeEach(async () => void (await db.delete(s.usageLog)));
  afterAll(async () => void (await db.delete(s.usageLog)));

  it("requests arriving together cannot pass the limit", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => allowUse("login")));
    expect(results.filter(Boolean)).toHaveLength(20);
  });

  it("logins and tasks are counted apart", async () => {
    for (let i = 0; i < 21; i++) await allowUse("login");
    expect(await allowUse("run")).toBe(true);
  });
});
