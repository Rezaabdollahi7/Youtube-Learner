/**
 * Provider-independent transcript model.
 *
 *   TranscriptProvider (Supadata, future providers) ─┐
 *                                                     ├─► RawCue[] ─► normalizeTranscript() ─► TranscriptSegment[]
 *   Subtitle upload (SRT / VTT parser) ──────────────┘
 *
 * Everything downstream (storage, AI analysis, the transcript tab) only sees the
 * normalised segments, never a provider's wire format.
 */

/** One caption cue as delivered by a source, before normalisation. */
export interface RawCue {
  startMs: number;
  endMs: number;
  text: string;
}

/** A source's transcript, still in cues. */
export interface RawTranscript {
  /** ISO 639-1 language of the transcript, if the source knows it. */
  language: string | null;
  /** Stored on Video.transcriptSource, e.g. "supadata", "supadata-mock", "upload:srt". */
  source: string;
  cues: RawCue[];
}

/** Normalised segment, the unit stored in TranscriptSegment and shown/seeked in the UI. */
export interface TranscriptSegment {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface NormalizedTranscript {
  language: string | null;
  source: string;
  segments: TranscriptSegment[];
  /** End of the last segment. */
  durationMs: number;
}

export interface FetchTranscriptOptions {
  /** Preferred language (ISO 639-1). */
  language: string;
  signal?: AbortSignal;
}

/**
 * Fetches a transcript for a YouTube video from an external service.
 * Implementations throw AppError with one of:
 *   NO_TRANSCRIPT, VIDEO_PRIVATE, VIDEO_NOT_FOUND           — permanent
 *   TRANSCRIPT_SERVICE_BUSY (transient: true)                — rate limit, 5xx, timeout
 *   TRANSCRIPT_QUOTA_EXCEEDED, TRANSCRIPT_SERVICE_ERROR      — needs attention; user may retry or upload
 *   TRANSCRIPT_SOURCE_NOT_CONFIGURED                         — no provider
 */
export interface TranscriptProvider {
  readonly id: string;
  fetch(youtubeId: string, opts: FetchTranscriptOptions): Promise<RawTranscript>;
}
