import { PrismaClient } from "@prisma/client";
import { vi } from "vitest";
import { AppError } from "@/lib/errors";
import type { JobQueue } from "@/lib/queue/types";
import type { MetadataProvider, VideoMetadata } from "@/lib/youtube/metadata";

export const db = new PrismaClient();

export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "AiCallLog","AiProvider","Job","ChatMessage","ChatConversation","VideoNote","VocabularyItem","VideoChapter","TranscriptSegment","VideoAnalysis","UserVideo","Video","User" CASCADE',
  );
}

let n = 0;
export async function makeUser(name = "u") {
  n += 1;
  return db.user.create({ data: { email: `${name}${n}-${Date.now()}@test.local`, name, passwordHash: "x" } });
}

export function fakeQueue(): JobQueue & { enqueue: ReturnType<typeof vi.fn> } {
  return { driver: "fake", enqueue: vi.fn(async () => {}) };
}

export function fakeMetadata(over: Partial<VideoMetadata> | AppError = {}): MetadataProvider & { get: ReturnType<typeof vi.fn> } {
  return {
    id: "fake",
    get: vi.fn(async (youtubeId: string) => {
      if (over instanceof AppError) throw over;
      return { youtubeId, title: "A talk", channelTitle: "Chan", thumbnailUrl: "t", durationSec: 600, isLive: false, source: "oembed" as const, ...over };
    }),
  };
}
