import type { ChainConfig } from "@/lib/ai/registry";
import type { AiProviderDto, EnvProviderDto } from "@/services/ai-providers/repository";
import type { ProviderStats } from "@/services/ai-providers/stats";

export interface ManagerData {
  providers: AiProviderDto[];
  envProvider: EnvProviderDto;
  stats: Record<string, ProviderStats>;
  chain: { source: ChainConfig["source"]; order: string[]; skipped: ChainConfig["skipped"] };
}

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly issues: string[] = [],
  ) {
    super(message);
  }
}

/** JSON request to the provider API; throws ApiFailure with the server's Persian message. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/ai-providers${path}`, {
    method: init.method ?? "GET",
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { message?: string; issues?: string[] } } | null;
  if (!res.ok) throw new ApiFailure(data?.error?.message ?? "درخواست ناموفق بود.", data?.error?.issues ?? []);
  return data as T;
}

export const errorText = (err: unknown) =>
  err instanceof ApiFailure ? [err.message, ...err.issues].join(" — ") : "ارتباط با سرور برقرار نشد.";
