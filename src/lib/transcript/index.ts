import "server-only";
import { env } from "@/config/env";
import { AppError } from "@/lib/errors";
import { SupadataTranscriptProvider } from "./providers/supadata";
import { supadataMockConfig } from "./providers/supadata-mock";
import type { TranscriptProvider } from "./types";

/** Used when no transcript service is configured: fails clearly, so users can upload subtitles. */
export class UnconfiguredTranscriptProvider implements TranscriptProvider {
  readonly id = "none";
  async fetch(): Promise<never> {
    throw new AppError("TRANSCRIPT_SOURCE_NOT_CONFIGURED", { status: 503 });
  }
}

/**
 * The transcript source is configuration only. To add a provider: implement
 * TranscriptProvider, add its name to TRANSCRIPT_PROVIDER in config/env.ts, and return it here.
 */
export function getTranscriptProvider(): TranscriptProvider {
  const e = env();
  const choice = e.TRANSCRIPT_PROVIDER ?? (e.SUPADATA_API_KEY ? "supadata" : "none");
  const base = {
    apiKey: e.SUPADATA_API_KEY ?? "",
    baseUrl: e.SUPADATA_BASE_URL,
    mode: e.SUPADATA_MODE,
    requestTimeoutMs: e.SUPADATA_TIMEOUT_MS,
    jobTimeoutMs: e.SUPADATA_JOB_TIMEOUT_MS,
  };
  switch (choice) {
    case "supadata":
      return e.SUPADATA_API_KEY ? new SupadataTranscriptProvider(base) : new UnconfiguredTranscriptProvider();
    case "supadata-mock":
      if (e.NODE_ENV === "production") throw new Error("TRANSCRIPT_PROVIDER=supadata-mock is not allowed in production");
      return new SupadataTranscriptProvider({ ...base, ...supadataMockConfig(e.SUPADATA_MOCK_SCENARIO) });
    case "none":
      return new UnconfiguredTranscriptProvider();
  }
}

export const isMockTranscriptSource = (source: string | null | undefined) => source === "supadata-mock";
