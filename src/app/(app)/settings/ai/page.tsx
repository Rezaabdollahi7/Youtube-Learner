import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AiProviderManager } from "@/components/ai-providers/manager";
import { PageHeader } from "@/components/layout/page-header";
import { loadChainConfig } from "@/lib/ai/registry";
import { isOwner } from "@/lib/auth/owner";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { envProviderDto, listProviders } from "@/services/ai-providers/repository";
import { providerStats } from "@/services/ai-providers/stats";

export const metadata: Metadata = { title: "ارائه‌دهندگان هوش مصنوعی" };

/** AI provider manager (owner only). Keys never reach this page: DTOs carry only their source. */
export default async function AiSettingsPage() {
  const user = await requireUser();
  if (!(await isOwner(prisma, user.id))) notFound();
  const [providers, envProvider, stats, chain] = await Promise.all([listProviders(prisma), envProviderDto(prisma), providerStats(prisma), loadChainConfig(prisma)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ارائه‌دهندگان هوش مصنوعی"
        description="هر سرویس سازگار با OpenAI را اضافه کنید، بیازمایید و ترتیب استفاده را تعیین کنید. اگر اولی خطا بدهد، برنامه خودکار سراغ بعدی می‌رود."
      />
      <AiProviderManager
        initial={{ providers, envProvider, stats, chain: { source: chain.source, order: chain.specs.map((s) => s.key), skipped: chain.skipped } }}
      />
    </div>
  );
}
