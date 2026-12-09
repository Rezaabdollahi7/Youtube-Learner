import { AppError } from "@/lib/errors";
import { FetchFailed, fetchWithTimeout } from "@/lib/http";
import { YOUTUBE_ID } from "./url";

export interface VideoMetadata {
  youtubeId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  /** Unknown with oEmbed; filled from the transcript later. */
  durationSec: number | null;
  isLive: boolean;
  /** Which provider answered, for logs. */
  source: "oembed" | "data-api";
}

export interface MetadataProvider {
  readonly id: string;
  /** Throws AppError: VIDEO_NOT_FOUND | VIDEO_PRIVATE | METADATA_UNAVAILABLE (transient). */
  get(youtubeId: string): Promise<VideoMetadata>;
}

const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

function assertId(id: string) {
  if (!YOUTUBE_ID.test(id)) throw new AppError("INVALID_URL", { detail: `bad id ${id}` });
}

function transient(err: unknown, where: string): AppError {
  return new AppError("METADATA_UNAVAILABLE", { transient: true, status: 502, detail: `${where}: ${(err as Error).message}`, cause: err });
}

/**
 * YouTube oEmbed — public, keyless, documented. 200 = public & embeddable,
 * 401/403 = private or embedding disabled, 404/400 = deleted or never existed.
 */
export class OEmbedMetadataProvider implements MetadataProvider {
  readonly id = "oembed";
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async get(youtubeId: string): Promise<VideoMetadata> {
    assertId(youtubeId);
    const target = `https://www.youtube.com/watch?v=${youtubeId}`;
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target)}`;
    let res: Response;
    try {
      res = await fetchWithTimeout(url, { timeoutMs: 8_000, fetchImpl: this.fetchImpl });
    } catch (err) {
      if (err instanceof FetchFailed) throw transient(err, "oembed");
      throw err;
    }
    if (res.status === 401 || res.status === 403) throw new AppError("VIDEO_PRIVATE", { status: 422 });
    if (res.status === 404 || res.status === 400) throw new AppError("VIDEO_NOT_FOUND", { status: 422 });
    if (!res.ok) throw transient(new Error(`HTTP ${res.status}`), "oembed");
    const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return {
      youtubeId,
      title: data.title?.trim() || youtubeId,
      channelTitle: data.author_name ?? null,
      thumbnailUrl: data.thumbnail_url ?? thumb(youtubeId),
      durationSec: null,
      isLive: false,
      source: "oembed",
    };
  }
}

/** ISO-8601 duration (PT1H2M3S) → seconds. */
export function parseIsoDuration(iso: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return null;
  const [, d = "0", h = "0", min = "0", s = "0"] = m;
  return Number(d) * 86_400 + Number(h) * 3_600 + Number(min) * 60 + Number(s);
}

/** YouTube Data API v3 `videos.list` — official; adds duration, privacy and live status. */
export class DataApiMetadataProvider implements MetadataProvider {
  readonly id = "data-api";
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async get(youtubeId: string): Promise<VideoMetadata> {
    assertId(youtubeId);
    const url =
      "https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=" + youtubeId;
    let res: Response;
    try {
      res = await fetchWithTimeout(url, { timeoutMs: 8_000, fetchImpl: this.fetchImpl, headers: { "x-goog-api-key": this.apiKey } });
    } catch (err) {
      if (err instanceof FetchFailed) throw transient(err, "data-api");
      throw err;
    }
    if (!res.ok) throw transient(new Error(`HTTP ${res.status}`), "data-api");
    const data = (await res.json()) as {
      items?: {
        snippet?: { title?: string; channelTitle?: string; liveBroadcastContent?: string; thumbnails?: Record<string, { url?: string }> };
        contentDetails?: { duration?: string };
        status?: { privacyStatus?: string; embeddable?: boolean; uploadStatus?: string };
      }[];
    };
    const item = data.items?.[0];
    if (!item) throw new AppError("VIDEO_NOT_FOUND", { status: 422 });
    if (item.status?.privacyStatus === "private" || item.status?.embeddable === false) {
      throw new AppError("VIDEO_PRIVATE", { status: 422 });
    }
    const live = item.snippet?.liveBroadcastContent;
    const t = item.snippet?.thumbnails ?? {};
    return {
      youtubeId,
      title: item.snippet?.title?.trim() || youtubeId,
      channelTitle: item.snippet?.channelTitle ?? null,
      thumbnailUrl: t.maxres?.url ?? t.high?.url ?? t.medium?.url ?? thumb(youtubeId),
      durationSec: item.contentDetails?.duration ? parseIsoDuration(item.contentDetails.duration) : null,
      isLive: live === "live" || live === "upcoming",
      source: "data-api",
    };
  }
}
