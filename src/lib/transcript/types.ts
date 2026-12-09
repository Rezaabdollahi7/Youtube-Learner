import { AppError } from "@/lib/errors";

export interface RawCaption {
  startMs: number;
  durationMs: number;
  text: string;
}

export interface Transcript {
  language: string;
  /** e.g. "youtube-captions:manual", "supadata", "stt:whisper" */
  source: string;
  captions: RawCaption[];
}

/**
 * Where transcripts come from. Implementations are chosen by configuration; the pipeline
 * only sees this interface. Throws AppError: NO_TRANSCRIPT | TRANSCRIPT_SOURCE_NOT_CONFIGURED,
 * or a transient AppError for network failures.
 */
export interface TranscriptProvider {
  readonly id: string;
  fetch(youtubeId: string, opts: { preferLanguages: string[] }): Promise<Transcript>;
}

/**
 * Placeholder used until a transcript source is chosen (docs/ARCHITECTURE.md §8). It fails
 * clearly instead of producing anything fake.
 */
export class UnconfiguredTranscriptProvider implements TranscriptProvider {
  readonly id = "none";
  async fetch(): Promise<Transcript> {
    throw new AppError("TRANSCRIPT_SOURCE_NOT_CONFIGURED", { status: 503 });
  }
}

export function getTranscriptProvider(): TranscriptProvider {
  return new UnconfiguredTranscriptProvider();
}
