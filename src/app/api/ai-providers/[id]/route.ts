import { NextResponse } from "next/server";
import { withOwner } from "@/lib/api";
import { prisma } from "@/lib/db/prisma";
import { deleteProvider, updateProvider } from "@/services/ai-providers/repository";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withOwner(async (_user, req: Request, ctx: Ctx) => {
  const provider = await updateProvider(prisma, (await ctx.params).id, await req.json().catch(() => null));
  return NextResponse.json({ provider });
});

export const DELETE = withOwner(async (_user, _req: Request, ctx: Ctx) => {
  await deleteProvider(prisma, (await ctx.params).id);
  return new NextResponse(null, { status: 204 });
});
