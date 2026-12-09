import { execSync } from "node:child_process";

/** Integration tests run against TEST_DATABASE_URL (a disposable database), never DATABASE_URL.
 * Migrations are applied here; each test file empties the tables itself. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://ytl:ytl@localhost:5432/ytl_test?schema=public";
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL must point at a database whose name contains 'test'");
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });
}
