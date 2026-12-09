import "server-only";
import type { PrismaClient } from "@prisma/client";

/**
 * The owner is the first account created on this instance (sign-up closes after it unless
 * ALLOW_REGISTRATION=true). Instance-wide settings such as AI providers are owner-only.
 */
export async function isOwner(db: PrismaClient, userId: string): Promise<boolean> {
  const first = await db.user.findFirst({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  return first?.id === userId;
}
