# Transcript integration

How the app gets the English transcript of a video, and how to add another source.

```
            ┌───────────────────────────── TranscriptProvider ──────────────────────────────┐
 worker ──► │ SupadataTranscriptProvider (real API, or the fixture-backed mock)   …future… │ ─┐
            └───────────────────────────────────────────────────────────────────────────────┘  │ RawCue[]
 user ────► POST /api/videos/[id]/transcript (SRT / VTT) ── parseSubtitles() ──────────────────┤
                                                                                               ▼
                         normalizeTranscript()  →  assertUsableTranscript()  →  storeTranscript()
                                                                                               │
                                                     TranscriptSegment rows (index, startMs, endMs, text)
                                                                                               ▼
                                          AI analysis engine (reads segments only; knows nothing about sources)
```

Both sources end as the same `TranscriptSegment[]` (`src/lib/transcript/types.ts`). The AI engine
(`src/services/analysis/engine.ts`) takes segments as input and never sees a provider or a file.

## Rules
- Only official, documented APIs and files supplied by the user. **No** unofficial YouTube endpoints
  (timedtext, innertube), **no** downloading of YouTube audio or video, **no** bypassing access restrictions.
- Keys are server-only (`src/config/env.ts`, guarded by `server-only`), sent in a header, never logged.
- Every source is validated and normalised before anything is stored; nothing partial is saved.

## Choosing the source (`TRANSCRIPT_PROVIDER`)

| Value | Behaviour |
|---|---|
| *(empty)* | `supadata` when `SUPADATA_API_KEY` is set, otherwise `none` |
| `supadata` | Real Supadata API. Without a key it behaves like `none` |
| `supadata-mock` | The same adapter, talking to a fake `fetch` that serves recorded, documented-format responses. **Development and tests only — refused when `NODE_ENV=production`.** Every video gets the same synthetic transcript, and the UI shows a warning banner on such analyses |
| `none` | No automatic transcripts. Analyses stop at the transcript step with a message that offers the subtitle upload |

## Supadata adapter (`src/lib/transcript/providers/supadata.ts`)

Built from the official OpenAPI spec (docs.supadata.ai, API v1.3.0, inspected 2026-12-09).

- `GET {SUPADATA_BASE_URL}/transcript?url=https://www.youtube.com/watch?v={id}&lang=en&text=false&mode={native|auto}`,
  header `x-api-key`. The video id is validated (`^[A-Za-z0-9_-]{11}$`) before any request.
- **200** `{content:[{text, offset, duration, lang}], lang, availableLangs}` → cues (`offset`/`duration` are ms).
- **202** `{jobId}` → poll `GET /transcript/{jobId}` (starting every 1 s, backing off to 15 s on 429/5xx/network
  errors) until `completed` or `failed`, bounded by `SUPADATA_JOB_TIMEOUT_MS`.
- Every body is validated with Zod; anything unexpected (HTML, wrong shape) is `TRANSCRIPT_SERVICE_ERROR`,
  never a crash or a silently empty transcript.
- `SUPADATA_MODE=native` (default) uses existing captions only. `auto` lets Supadata generate a transcript
  when none exists, which costs more credits.

### Error mapping

| Supadata | App code | Retried automatically | User can |
|---|---|---|---|
| 206 `transcript-unavailable`, job `failed` with it, empty content | `NO_TRANSCRIPT` | no | upload SRT/VTT |
| `lang` of the result is not English | `NON_ENGLISH_TRANSCRIPT` | no | upload SRT/VTT |
| 403 `forbidden` | `VIDEO_PRIVATE` | no | — |
| 404 `not-found` | `VIDEO_NOT_FOUND` | no | — |
| 429 `limit-exceeded` (rate limit) | `TRANSCRIPT_SERVICE_BUSY` | yes (queue backoff) | retry, upload |
| 429 with `upgradeUrl` (monthly credits used up), 402 | `TRANSCRIPT_QUOTA_EXCEEDED` | no | retry later, upload |
| 500 / 502 / 503, network error, request timeout, job timeout | `TRANSCRIPT_SERVICE_BUSY` | yes | retry, upload |
| 401, 400, unknown code, invalid body | `TRANSCRIPT_SERVICE_ERROR` | no | retry, upload |

A transcript that is stored is reused when an analysis is retried (e.g. after an AI failure), so a retry
does not spend another credit.

### Mock and fixtures
`src/lib/transcript/providers/fixtures/supadata/*.json` hold the documented response bodies; the
fixture transcript is an original synthetic lesson, not any real video's. `SUPADATA_MOCK_SCENARIO`
picks the response: `transcript`, `async` (202 → queued → active → completed), `unavailable`,
`rate-limit`, `quota`, `non-english`, `server-error`, `invalid`.

## Subtitle upload (`POST /api/videos/[id]/transcript`)

`multipart/form-data` with one `file` field. Offered in the UI, and accepted by the API, **only** for the
user's own video whose analysis failed with `NO_TRANSCRIPT`, `TRANSCRIPT_SOURCE_NOT_CONFIGURED`,
`TRANSCRIPT_SERVICE_*`, `TRANSCRIPT_QUOTA_EXCEEDED`, `NON_ENGLISH_TRANSCRIPT` or `TRANSCRIPT_TOO_SHORT`
(otherwise `409 UPLOAD_NOT_ALLOWED`). Another user's video is `404`. Rate limit: 10 per minute per user.

Validation, in order (all failures are `4xx` with Persian messages; malformed content lists up to 8
line-numbered issues):
1. Size: `Content-Length` checked before reading; file ≤ 1 MB (`413 SUBTITLE_FILE_TOO_LARGE`).
2. Extension `.srt` or `.vtt`; not empty.
3. Encoding: UTF-8 (BOM allowed) or UTF-16 with BOM; binary content and broken encodings are rejected.
4. Format: VTT needs the `WEBVTT` header; SRT blocks need a numeric index; timings `hh:mm:ss,mmm`
   (`.` tolerated) with minutes/seconds ≤ 59, end after start, ≤ 12 h; at least 3 cues; at most 20 000;
   files that go badly backwards in time are rejected (small local disorder is sorted).
5. Content: at least 40 words of speech after cleaning, and English (≥ 80 % Latin letters).
6. Timing: the subtitles may not run more than 60 s past the video's known duration (usually the wrong file),
   nor past the maximum video length.

Then the segments are stored (`Video.transcriptSource = "upload:srt" | "upload:vtt"`,
`Video.transcriptUploadedById` = uploader), the failed analysis is claimed atomically (two concurrent
uploads cannot both restart it) and re-queued. Analyses built on uploaded subtitles are shared like any
other analysis, and the video page says so.

## Normalisation (`src/lib/transcript/normalize.ts`)
Shared by every source: strip markup, karaoke and speaker tags, decode entities, drop `[Music]`-style
sound tags, remove the rolling duplication of auto-generated captions, sort, and merge cues into
segments of about 4–15 s (split at sentence ends and silences over 2.5 s) that never overlap.

## Adding a provider
1. Implement `TranscriptProvider` (`fetch(youtubeId, {language, signal})` → `RawTranscript`), throwing the
   `AppError` codes listed in `types.ts`. Use only an official or licensed API.
2. Add its name to `TRANSCRIPT_PROVIDER` in `src/config/env.ts` and return it from `getTranscriptProvider()`
   (`src/lib/transcript/index.ts`).
3. Add fixture-based tests like `providers/supadata.test.ts`. Nothing else changes: normalisation,
   storage, the pipeline and the AI engine are source-independent.
