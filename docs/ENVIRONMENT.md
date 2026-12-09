# Environment variables

All configuration comes from environment variables. `npm run dev`, `npm start` and `npm run worker` read `.env` in the project root; variables already set in the environment win over `.env`. Copy [`.env.example`](../.env.example) to `.env` to start.

Server variables are validated with Zod in `src/config/env.ts` when first used, so a typo such as `QUEUE_DRIVER=postgress` fails loudly with the variable's name. **No variable is exposed to the browser**: there are no `NEXT_PUBLIC_` variables, and `env.ts` is `server-only`.

`.env` and `.env.*` are gitignored; only `.env.example` (no keys) is committed.

## Minimum for personal use

```bash
DATABASE_URL="postgresql://ytl:ytl@localhost:5432/ytl?schema=public"
AUTH_SECRET="…"            # openssl rand -base64 32
AI_API_KEY="…"             # your FreeModel (or other OpenAI-compatible) key
```

Without `SUPADATA_API_KEY`, every video asks you for an English `.srt`/`.vtt` file once automatic extraction reports «دریافت خودکار زیرنویس پیکربندی نشده است». That works; a Supadata key only saves the upload step.

## Reference

### Database and auth

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | — (**required**) | Postgres connection string. Used by the web app, the worker and `prisma migrate` |
| `AUTH_SECRET` | — (**required in production**) | Signs session cookies. `openssl rand -base64 32`. Changing it signs you out |
| `AUTH_URL` | inferred from the request | Public URL of the app, e.g. `https://learn.example.com`. Set it in production |
| `ALLOW_REGISTRATION` | `false` | Sign-up is open only until the first account (yours) exists. `true` re-opens it, e.g. to create a second account; set it back afterwards |

### AI

| Variable | Default | Notes |
|---|---|---|
| `AI_PROVIDER` | `openai-compatible` | `openai-compatible` or `gemini` |
| `AI_BASE_URL` | `https://freemodel.in/v1` | Any OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, vLLM, Ollama…) |
| `AI_API_KEY` | — | **Secret.** Without it, analysis fails with `AI_NOT_CONFIGURED` and chat shows the same message. Never prefix with `NEXT_PUBLIC_` |
| `AI_MODEL` | `deepseek-v4.1-flash-1017` | |
| `AI_STRUCTURED_OUTPUT` | `json_schema` | `json_schema` or `json_object`. The adapter falls back to `json_object` by itself if the endpoint rejects `json_schema` |
| `AI_TIMEOUT_MS` | `120000` | Deadline per AI request, including the whole streamed reply |
| `AI_MAX_CONCURRENCY` | `3` | AI requests in flight at once **per process** (web app and worker each). FreeModel allows 3 per account; lower it to `2` if chat answers fail with «سرویس هوش مصنوعی موقتاً در دسترس نیست» while an analysis runs |
| `GEMINI_API_KEY` | — | **Secret.** Only with `AI_PROVIDER=gemini` |
| `GEMINI_MODEL` | `gemini-flash-latest` | |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | |

### YouTube and transcripts

| Variable | Default | Notes |
|---|---|---|
| `YOUTUBE_API_KEY` | — | Optional YouTube Data API v3 key. Adds duration, privacy and live checks **before** analysis. Without it, metadata comes from oEmbed and the duration is known only once the transcript arrives |
| `TRANSCRIPT_PROVIDER` | `supadata` if `SUPADATA_API_KEY` is set, else `none` | `supadata`, `supadata-mock` (development only, refused in production) or `none` (upload only) |
| `SUPADATA_API_KEY` | — | **Secret.** Licensed transcript API ([supadata.ai](https://supadata.ai)) |
| `SUPADATA_BASE_URL` | `https://api.supadata.ai/v1` | |
| `SUPADATA_MODE` | `native` | `native`: existing captions only (1 credit). `auto`: falls back to AI-generated transcripts (more credits) |
| `SUPADATA_TIMEOUT_MS` | `30000` | Per request |
| `SUPADATA_JOB_TIMEOUT_MS` | `180000` | Total wait for an asynchronous transcript job |
| `SUPADATA_MOCK_SCENARIO` | `transcript` | Only with `supadata-mock`: `transcript`, `async`, `unavailable`, `rate-limit`, `quota`, `non-english`, `server-error`, `invalid` |

The worker reads `TRANSCRIPT_PROVIDER` when it processes a job: restart `npm run worker` after changing it.

### Processing and limits

| Variable | Default | Notes |
|---|---|---|
| `QUEUE_DRIVER` | `postgres` | `postgres`: jobs run in `npm run worker`. `inline`: jobs run inside the web process after the response (development only: no persistence, a restart loses running jobs) |
| `WORKER_CONCURRENCY` | `1` | Read by `npm run worker` only. Analyses processed at the same time. One long video already sends up to `AI_MAX_CONCURRENCY` requests; raise this only if your AI provider allows more |
| `MAX_VIDEO_DURATION_MIN` | `120` | Longer videos are rejected before analysis |
| `DAILY_ANALYSIS_LIMIT` | `20` | Videos you can add per 24 hours (a cost guard) |

### Runtime

| Variable | Notes |
|---|---|
| `NODE_USE_ENV_PROXY=1` | Only behind an HTTP proxy. Node's `fetch` ignores `HTTPS_PROXY` unless this is set (Node ≥ 22.21) |
| `NODE_ENV` | Set by Next.js (`development` for `next dev`, `production` for `next build`/`next start`). The worker treats an unset value as development |

### Tests only

| Variable | Default | Used by |
|---|---|---|
| `TEST_DATABASE_URL` | `postgresql://ytl:ytl@localhost:5432/ytl_test` | `npm run test:integration`. The name must contain `test`; tables are truncated |
| `E2E_DATABASE_URL` | `postgresql://ytl:ytl@localhost:5432/ytl_e2e` | `npm run test:e2e`. The name must contain `e2e` or `test`; it is emptied and re-seeded on every run |
| `E2E_PROD` | unset | `E2E_PROD=1 npm run test:e2e` runs the suite against a production build instead of `next dev` |

## Secrets checklist

- `AUTH_SECRET`, `AI_API_KEY`, `GEMINI_API_KEY`, `SUPADATA_API_KEY` and `YOUTUBE_API_KEY` belong only in `.env` or your host's secret store.
- They are read only on the server (`src/config/env.ts`) and sent to providers in request headers, never in URLs or to the browser.
- If a key leaks, revoke it at the provider and replace it. For `AUTH_SECRET`, replacing it signs out every session.
