import { z } from "zod";
import { apiError, withOwner } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db/prisma";
import { specFor } from "@/services/ai-providers/repository";
import { runComparison, type ComparisonEvent } from "@/services/ai-providers/runner";
import { CASE_IDS } from "@/services/ai-providers/catalog";

const bodySchema = z.object({
  providerIds: z.array(z.string().min(1)).min(1).max(6),
  caseIds: z.array(z.enum(CASE_IDS)).min(1).max(CASE_IDS.length),
  repeat: z.number().int().min(1).max(5).default(1),
});

export type CompareStreamEvent = ComparisonEvent | { type: "done" } | { type: "error"; message: string };

/**
 * Runs the same cases on several providers and streams each result as a line of JSON
 * (application/x-ndjson), so the page can show results as they arrive. Sends real requests:
 * providers × cases × repeat of them.
 */
export const POST = withOwner(async (user, req: Request) => {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_INPUT", 400);
  if (!rateLimit(`ai-compare:${user.id}`, 6, 10 * 60_000).ok) return apiError("RATE_LIMITED", 429);
  const specs = await Promise.all([...new Set(body.data.providerIds)].map((id) => specFor(prisma, id)));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: CompareStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          /* the page was closed; the run stops at the next case (req.signal) */
        }
      };
      try {
        await runComparison(specs, [...new Set(body.data.caseIds)], body.data.repeat, send, { db: prisma, signal: req.signal });
        send({ type: "done" });
      } catch (err) {
        if (!req.signal.aborted) {
          console.error("[ai-compare] failed", err);
          send({ type: "error", message: "comparison failed" });
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
});
