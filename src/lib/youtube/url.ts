/**
 * Parse a user-supplied YouTube URL into an 11-character video ID.
 * Pure function: used on the client for inline validation and re-run on the server,
 * which never trusts a client-supplied ID.
 */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

const WATCH_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const PATH_PREFIXES = ["/shorts/", "/embed/", "/live/", "/v/"];

export type ParseResult = { ok: true; videoId: string } | { ok: false; reason: "EMPTY" | "NOT_URL" | "NOT_YOUTUBE" | "NO_VIDEO_ID" };

export function parseYouTubeUrl(input: string): ParseResult {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: "EMPTY" };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { ok: false, reason: "NOT_URL" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "NOT_URL" };

  const host = url.hostname.toLowerCase();
  let candidate: string | undefined;

  if (SHORT_HOSTS.has(host)) {
    candidate = url.pathname.split("/")[1];
  } else if (WATCH_HOSTS.has(host)) {
    if (url.pathname === "/watch") candidate = url.searchParams.get("v") ?? undefined;
    else {
      const prefix = PATH_PREFIXES.find((p) => url.pathname.startsWith(p));
      if (prefix) candidate = url.pathname.slice(prefix.length).split("/")[0];
    }
  } else {
    return { ok: false, reason: "NOT_YOUTUBE" };
  }

  return candidate && YOUTUBE_ID.test(candidate) ? { ok: true, videoId: candidate } : { ok: false, reason: "NO_VIDEO_ID" };
}

export const URL_ERROR_FA: Record<Exclude<ParseResult, { ok: true }>["reason"], string> = {
  EMPTY: "لینک ویدیو را وارد کنید.",
  NOT_URL: "این یک لینک معتبر نیست.",
  NOT_YOUTUBE: "فقط لینک‌های یوتیوب پشتیبانی می‌شوند.",
  NO_VIDEO_ID: "شناسهٔ ویدیو در این لینک پیدا نشد.",
};
