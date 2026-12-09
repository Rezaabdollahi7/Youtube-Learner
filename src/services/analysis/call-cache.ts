import { createHash } from "node:crypto";
import type { AiProvider, GenerateObjectOptions } from "@/lib/ai/types";
import type { z } from "zod";

/**
 * Remembers successful structured AI calls per video, in the worker's memory, so a retried
 * analysis job resumes where the previous attempt failed instead of paying for (and risking)
 * every call again. A long video makes ~10 calls; without this, one flaky call late in the
 * run throws away all the others.
 *
 * Keys are the call name plus a hash of the exact system prompt and prompt, so a changed
 * transcript, title or prompt version never reuses a stale result. Memory only: a worker
 * restart starts the analysis fresh, which is always correct.
 */
const MAX_VIDEOS = 20;
const store = new Map<string, Map<string, unknown>>();

function cacheFor(videoId: string): Map<string, unknown> {
  let calls = store.get(videoId);
  if (calls) {
    store.delete(videoId); // re-insert to mark as most recently used
  } else {
    calls = new Map();
  }
  store.set(videoId, calls);
  while (store.size > MAX_VIDEOS) store.delete(store.keys().next().value!);
  return calls;
}

/** Drops a video's remembered calls once its analysis has completed. A failed analysis keeps
 * them, so a manual retry resumes too; the store is bounded to the most recent videos. */
export function forgetAnalysisCalls(videoId: string) {
  store.delete(videoId);
}

function keyOf(opts: GenerateObjectOptions<z.ZodType>): string {
  const hash = createHash("sha256")
    .update(opts.system)
    .update("\u0000")
    .update(typeof opts.prompt === "string" ? opts.prompt : JSON.stringify(opts.prompt))
    .digest("hex");
  return `${opts.name}:${hash}`;
}

/** Wraps a provider so its structured calls for this video are remembered across job attempts. */
export function withAnalysisCallCache(ai: AiProvider, videoId: string): AiProvider {
  const calls = cacheFor(videoId);
  return {
    id: ai.id,
    // Read through: with fallback, the models that answered are only known after the calls.
    get model() {
      return ai.model;
    },
    async generateObject<T extends z.ZodType>(opts: GenerateObjectOptions<T>) {
      const key = keyOf(opts);
      if (calls.has(key)) return { object: structuredClone(calls.get(key)) as z.infer<T>, usage: {} };
      const result = await ai.generateObject(opts);
      calls.set(key, structuredClone(result.object));
      return result;
    },
    generateText: (opts) => ai.generateText(opts),
    streamText: (opts) => ai.streamText(opts),
  };
}
