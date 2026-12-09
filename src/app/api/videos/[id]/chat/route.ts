import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, withUser } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getAiProvider } from "@/lib/ai";
import { prisma } from "@/lib/db/prisma";
import { videoIdParam } from "@/lib/validation/video";
import { answerQuestion, clearChat, listChatMessages, type ChatEvent } from "@/services/chat/answer";
import { getUserVideo } from "@/services/video/access";

type Ctx = { params: Promise<{ id: string }> };

const askSchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  currentMs: z.number().int().min(0).max(12 * 3_600_000).nullable().optional(),
});

export const GET = withUser(async (user, _req: Request, ctx: Ctx) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  await getUserVideo(prisma, user.id, id.data);
  return NextResponse.json({ messages: await listChatMessages(prisma, user.id, id.data) });
});

/**
 * Ask a question. Responds with newline-delimited JSON events (ChatEvent):
 * start → delta* → done | error. Validation failures are ordinary JSON errors.
 */
export const POST = withUser(async (user, req: Request, ctx: Ctx) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  const body = askSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_INPUT", 400);
  if (!rateLimit(`chat:${user.id}`, 20, 10 * 60_000).ok) return apiError("RATE_LIMITED", 429);

  const events = answerQuestion({
    db: prisma,
    ai: getAiProvider,
    userId: user.id,
    videoId: id.data,
    question: body.data.message,
    currentMs: body.data.currentMs ?? null,
    signal: req.signal,
  });
  // Run up to the first event here so access/status errors become normal JSON responses.
  const first = await events.next();
  const encoder = new TextEncoder();
  const line = (e: ChatEvent) => encoder.encode(`${JSON.stringify(e)}\n`);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (!first.done) controller.enqueue(line(first.value));
        for await (const e of events) controller.enqueue(line(e));
      } catch (err) {
        console.error("[chat] stream failed", err);
        controller.enqueue(line({ type: "error", code: "PROCESSING_FAILED" }));
      } finally {
        controller.close();
      }
    },
    cancel() {
      void events.return(undefined);
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
});

export const DELETE = withUser(async (user, _req: Request, ctx: Ctx) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  await clearChat(prisma, user.id, id.data);
  return new NextResponse(null, { status: 204 });
});
