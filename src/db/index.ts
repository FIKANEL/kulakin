// Single database client for the whole app.
// Why postgres.js: works with both the homelab Postgres (dev) and Neon (production) with no code change.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Reuse the connection across hot reloads in dev. In production this file is loaded once per server instance.
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };
const client =
  globalForDb.pg ??
  postgres(url, {
    max: 5,
    prepare: false, // required by connection poolers such as Neon's pgbouncer
    idle_timeout: 20,
  });
if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
