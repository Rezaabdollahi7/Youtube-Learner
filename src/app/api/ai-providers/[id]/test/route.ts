import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, withOwner } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db/prisma";
import { specFor } from "@/services/ai-providers/repository";
import { runCase } from "@/services/ai-providers/runner";
import { CASE_IDS } from "@/services/ai-providers/catalog";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ caseId: z.enum(CASE_IDS) });

/** Runs one test case against one provider (id or "env"), enabled or not. Sends real requests. */
export const POST = withOwner(async (user, req: Request, ctx: Ctx) => {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_INPUT", 400);
  if (!rateLimit(`ai-test:${user.id}`, 60, 10 * 60_000).ok) return apiError("RATE_LIMITED", 429);
  const spec = await specFor(prisma, (await ctx.params).id);
  const result = await runCase(spec, body.data.caseId, { db: prisma, signal: req.signal });
  return NextResponse.json({ result });
});
