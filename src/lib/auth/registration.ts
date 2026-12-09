import "server-only";
import type { PrismaClient } from "@prisma/client";
import { env } from "@/config/env";

/**
 * Sign-up is open only until the owner's account exists (or when ALLOW_REGISTRATION=true).
 * This is a single-user tool: a deployed instance must not let strangers spend its AI credits.
 */
export async function registrationOpen(db: PrismaClient): Promise<boolean> {
  if (env().ALLOW_REGISTRATION) return true;
  return (await db.user.count()) === 0;
}
