# YouTube Learner · یوتیوب‌لرنر

A Persian-first, RTL learning platform. It turns English educational YouTube videos into a structured learning workspace: a Persian summary, a clickable timeline, vocabulary, the transcript, notes, and an AI tutor grounded in the video.

> **Status: Phase 1 of 5 complete** (foundation, design system, authentication, database, AI provider layer). Video submission, analysis and the learning workspace come in Phases 2–4. See [`docs/ROADMAP.md`](docs/ROADMAP.md).

| Doc | Contents |
|---|---|
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Scope, user flows, error handling, product decisions |
| [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) | Tokens, typography (Peyda/Rokh), RTL rules, components |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, schema, pipeline, AI layer, YouTube/transcript integration |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Phases and decisions |
| [`docs/TESTING.md`](docs/TESTING.md) | What has been tested, and how |

## Requirements
- Node.js ≥ 20.9 (developed on 22)
- PostgreSQL 14+ (or Docker)
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey), for AI features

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
| `AI_PROVIDER` | no | `gemini` (default) or `openai-compatible` |
| `GEMINI_API_KEY` | for AI | **Server-only.** Never prefix with `NEXT_PUBLIC_` |
| `GEMINI_MODEL` | no | Default `gemini-flash-latest` |
| `AI_TIMEOUT_MS` | no | Per-request deadline, default `60000` |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | if `AI_PROVIDER=openai-compatible` | Any OpenAI-compatible endpoint |
| `YOUTUBE_API_KEY` | no (Phase 2) | Falls back to oEmbed |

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

Development, at http://localhost:3000:

```bash
npm run dev
```

Production:

```bash
npm run build
```

```bash
npm start
```

The internal component showcase is at `/design` (development only, requires sign-in).

## AI provider

The app talks to AI only through `getAiProvider()` (`src/lib/ai`). Switching providers is configuration only:

- **Gemini (default):** set `GEMINI_API_KEY`, and optionally `GEMINI_MODEL`.
- **OpenAI-compatible:** set `AI_PROVIDER=openai-compatible`, `OPENAI_BASE_URL`, `OPENAI_API_KEY` and `OPENAI_MODEL`.

Check that your key and model work end to end (one structured request, one streamed request):

```bash
npm run ai:smoke
```

> Gemini's free tier is for development and testing only: low rate limits, prompts may be used by Google to improve its products, and it is not available in every country (the server's location is what counts). Use a paid tier, or another provider, in production.

Without a key, the app still runs. The dashboard shows «هوش مصنوعی پیکربندی نشده», and analysis (Phase 3) will fail with a clear `AI_NOT_CONFIGURED` state instead of showing fake output.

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

## YouTube transcripts
See [`docs/ARCHITECTURE.md §8`](docs/ARCHITECTURE.md). The integration lands in Phases 2–3.

## Known limitations (Phase 1)
- Pasting a URL validates it, but does not start an analysis yet (Phase 2).
- The login rate limiter is in memory. That is fine for one server instance; it needs Redis or the DB when scaled out.
- There is no email verification or password reset (MVP decision).
- Dark mode is not implemented. Tokens are ready for it.
