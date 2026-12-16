import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Load local env for CLI usage (drizzle-kit does not read .env.local by itself).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
