import { NextResponse } from "next/server";
import { withOwner } from "@/lib/api";
import { loadChainConfig } from "@/lib/ai/registry";
import { prisma } from "@/lib/db/prisma";
import { createProvider, envProviderDto, listProviders } from "@/services/ai-providers/repository";
import { providerStats } from "@/services/ai-providers/stats";

/** Everything the AI provider manager shows. Never includes an API key. */
export const GET = withOwner(async (_user, _req: Request) => {
  const [providers, envProvider, stats, chain] = await Promise.all([listProviders(prisma), envProviderDto(prisma), providerStats(prisma), loadChainConfig(prisma)]);
  return NextResponse.json(
    { providers, envProvider, stats, chain: { source: chain.source, order: chain.specs.map((s) => s.key), skipped: chain.skipped } },
    { headers: { "cache-control": "no-store" } },
  );
});

export const POST = withOwner(async (_user, req: Request) => {
  const provider = await createProvider(prisma, await req.json().catch(() => null));
  return NextResponse.json({ provider }, { status: 201 });
});
