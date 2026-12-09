import { NextResponse } from "next/server";
import { apiError, withOwner } from "@/lib/api";
import { env } from "@/config/env";
import { prisma } from "@/lib/db/prisma";
import { importEnvProvider } from "@/services/ai-providers/repository";

/** Adds the .env provider to the manager (the key stays in .env: the row references AI_API_KEY). */
export const POST = withOwner(async () => {
  if (!env().AI_API_KEY) return apiError("AI_NOT_CONFIGURED", 400);
  const provider = await importEnvProvider(prisma);
  return NextResponse.json({ provider }, { status: 201 });
});
