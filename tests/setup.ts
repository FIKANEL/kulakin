// Runs before every test file: point the app at the TEST database, never the demo database.
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL; // the database tests then stop with "DATABASE_URL is not set"
process.env.AUTH_SECRET ||= "test-secret-at-least-16-chars";
