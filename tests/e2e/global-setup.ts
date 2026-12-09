import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL } from "./env";
import { seed } from "./seed";

/** Applies migrations to the disposable E2E database and seeds it. Never touches DATABASE_URL. */
export default async function globalSetup() {
  if (!/e2e|test/i.test(new URL(E2E_DATABASE_URL).pathname)) {
    throw new Error("E2E_DATABASE_URL must point at a database whose name contains 'e2e' or 'test'");
  }
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL } });
  const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await seed(db);
  } finally {
    await db.$disconnect();
  }
}
