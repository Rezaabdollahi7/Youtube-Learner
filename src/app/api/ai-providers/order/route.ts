import { NextResponse } from "next/server";
import { withOwner } from "@/lib/api";
import { prisma } from "@/lib/db/prisma";
import { reorderProviders } from "@/services/ai-providers/repository";

/** { ids: [...] } — the new priority order; the first enabled provider is the default. */
export const POST = withOwner(async (_user, req: Request) => {
  const providers = await reorderProviders(prisma, await req.json().catch(() => null));
  return NextResponse.json({ providers });
});
