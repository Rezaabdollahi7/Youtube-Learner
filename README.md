# YouTube Learner · یوتیوب‌لرنر

A Persian-first, RTL learning platform. It turns English educational YouTube videos into a structured learning workspace: a Persian summary, a clickable timeline, vocabulary, the transcript, notes, and an AI tutor grounded in the video.

> **Status: Phases 1–4 of 5 complete.** A personal tool (one user). Paste an English YouTube link and study it in Persian: summary, chapters, vocabulary, an interactive transcript, notes, and a chat tutor that answers from the video with clickable timestamps. Transcripts come from Supadata (so far tested with mocked responses) or an SRT/VTT file you upload. Phase 5 (QA and final docs) is next. See [`docs/ROADMAP.md`](docs/ROADMAP.md).

| Doc | Contents |
|---|---|
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Scope, user flows, error handling, product decisions |
| [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) | Tokens, typography (Peyda/Rokh), RTL rules, components |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, schema, pipeline, AI layer, YouTube integration |
| [`docs/TRANSCRIPTS.md`](docs/TRANSCRIPTS.md) | Transcript sources: Supadata adapter and mock, subtitle upload, validation, error mapping |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Phases and decisions |
| [`docs/TESTING.md`](docs/TESTING.md) | What has been tested, and how |

## Requirements
- Node.js ≥ 20.9 (developed on 22)
- PostgreSQL 14+ (or Docker)
- An API key for an OpenAI-compatible endpoint (development default: [FreeModel](https://freemodel.in) serving DeepSeek), or a Gemini key

## Setup

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `.env`:

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `AUTH_SECRET` | yes | `openssl rand -base64 32` |
| `AUTH_URL` | prod | Public URL of the app |
| `AI_PROVIDER` | no | `openai-compatible` (default) or `gemini` |
| `AI_BASE_URL` | no | Default `https://freemodel.in/v1` |
| `AI_API_KEY` | for AI | **Server-only.** Never prefix with `NEXT_PUBLIC_` |
| `AI_MODEL` | no | Default `deepseek-v4.1-flash-1017` |
| `AI_STRUCTURED_OUTPUT` | no | `json_schema` (default) or `json_object` |
| `AI_TIMEOUT_MS` | no | Per-request deadline, default `120000` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | if `AI_PROVIDER=gemini` | Default model `gemini-flash-latest` |
| `YOUTUBE_API_KEY` | no | Adds duration, privacy and live checks; without it, oEmbed is used |
| `TRANSCRIPT_PROVIDER` | no | `supadata`, `supadata-mock` (dev only) or `none`; empty = `supadata` if a key is set |
| `SUPADATA_API_KEY` | for auto transcripts | **Server-only.** Without it, users can still upload SRT/VTT |
| `SUPADATA_MODE` | no | `native` (default, existing captions) or `auto` (AI-generated fallback, more credits) |
| `SUPADATA_TIMEOUT_MS` / `SUPADATA_JOB_TIMEOUT_MS` | no | Defaults `30000` / `180000` |
| `SUPADATA_MOCK_SCENARIO` | no | Only with `supadata-mock`; default `transcript` |
| `QUEUE_DRIVER` | no | `postgres` (default, needs the worker) or `inline` (dev only) |
| `MAX_VIDEO_DURATION_MIN` | no | Default `120` |
| `DAILY_ANALYSIS_LIMIT` | no | Per user, default `20` |

`.env` and `.env.*` are gitignored. Only `.env.example` is committed, and it contains no keys.

### Database

Start Postgres (skip this if you already have one):

```bash
docker compose up -d db
```

Apply the migrations (development):

```bash
npm run db:migrate
```

In production, apply the committed migrations without creating new ones:

```bash
npm run db:deploy
```

## Run

Development: the web app at http://localhost:3000 plus the job worker:

```bash
npm run dev:all
```

Or run them separately, in two terminals:

```bash
npm run dev
```

```bash
npm run worker
```

With `QUEUE_DRIVER=inline`, `npm run dev` alone is enough: jobs run inside the web process. That mode is for development only.

Production (run the worker as its own process; you can run several):

```bash
npm run build
```

```bash
npm start
```

```bash
npm run worker
```

> **Behind an HTTP proxy?** Node's built-in `fetch` ignores `HTTPS_PROXY`. On Node ≥ 22.21, start the web app and the worker with `NODE_USE_ENV_PROXY=1` so outbound calls (AI, YouTube) use the proxy.

The internal component showcase is at `/design` (development only, requires sign-in).

## AI provider

The app talks to AI only through `getAiProvider()` (`src/lib/ai`). Switching providers is configuration only:

- **OpenAI-compatible (default):** `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`. The development default is FreeModel serving `deepseek-v4.1-flash-1017`. Any OpenAI-compatible endpoint works (OpenAI, OpenRouter, Groq, vLLM, Ollama, …).
- **Gemini:** `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and optionally `GEMINI_MODEL`.

Structured output is requested natively (`json_schema`), the schema is also written into the prompt, and every reply is validated with Zod (one automatic repair attempt). If an endpoint rejects `json_schema`, the adapter switches to `json_object` by itself.

Check that your key and model work end to end (one structured request, one streamed request):

```bash
npm run ai:smoke
```

> Free tiers and third-party resellers are for development and testing only. Check the provider's limits and data-use terms before sending real user content, and use a paid, contracted provider in production.

Without a key, the app still runs. The dashboard shows «هوش مصنوعی پیکربندی نشده», and analysis will fail with a clear `AI_NOT_CONFIGURED` state instead of showing fake output.

## Quality checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

Integration tests need a disposable database whose name contains `test` (default `postgresql://ytl:ytl@localhost:5432/ytl_test`; override with `TEST_DATABASE_URL`):

```bash
npm run test:integration
```

## YouTube integration
- **Metadata** uses official sources only: oEmbed (keyless; title, channel, thumbnail, plus private/deleted detection) or the YouTube Data API when `YOUTUBE_API_KEY` is set (adds duration and live status).
- **No unofficial YouTube endpoints and no audio/video downloads.**

## Transcripts

Details: [`docs/TRANSCRIPTS.md`](docs/TRANSCRIPTS.md).

- **Supadata** (licensed transcript API): set `SUPADATA_API_KEY`. `TRANSCRIPT_PROVIDER` may stay empty.
- **Without a key, for development:** `TRANSCRIPT_PROVIDER=supadata-mock` runs the real adapter against recorded responses in the documented format. Every video then gets the same synthetic lesson transcript, and the video page shows a «آزمایشی» banner. Pick a response with `SUPADATA_MOCK_SCENARIO` (`transcript`, `async`, `unavailable`, `rate-limit`, `quota`, `non-english`, `server-error`, `invalid`). Refused in production.
- **Subtitle upload:** when automatic extraction fails (no captions, no source configured, service down, quota used up), the video page offers an English `.srt`/`.vtt` upload (≤ 1 MB). The analysis then runs on that file.

The worker reads `TRANSCRIPT_PROVIDER` when it processes a job, so restart `npm run worker` after changing it.

## Known limitations (after Phase 4)
- **Supadata has only been exercised with mocked responses** (no key yet). See the checklist in [`docs/TESTING.md`](docs/TESTING.md) for what must be checked with a real key.
- Without `YOUTUBE_API_KEY`, the duration is unknown until the transcript arrives, so the length limit can only be checked then.
- This is a single-user personal tool. Login exists, but there is nothing for managing several users; an uploaded subtitle file is trusted as the video's transcript.
- Real YouTube playback was not verifiable in the development sandbox (its network blocks `youtube-nocookie.com`); the player logic was tested with a stand-in player.
- Chat context for videos longer than about 30 minutes is a selection of excerpts (by time references, playback position and matching chapters), so a question about a part that is not selected may get «not covered» — naming a time or chapter helps.
- Only English videos are supported (non-English transcripts fail with a clear message).
- Rate limiters (login, submit, retry, upload, chat) are in memory. That is fine for one server instance; they need Redis or the DB when scaled out.
- There is no email verification or password reset (MVP decision).
- Dark mode is not implemented. Tokens are ready for it.
