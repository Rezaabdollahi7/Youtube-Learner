# Running and deploying

YouTube Learner is a personal tool. It has two processes and one database:

| Process | Command | Role |
|---|---|---|
| Web app | `npm start` (after `npm run build`) | Pages, API routes, chat streaming |
| Worker | `npm run worker` | Runs analyses from the Postgres job queue (`Job` table) |
| PostgreSQL 14+ | — | Everything: users, videos, transcripts, analyses, notes, chat, jobs |

There is no Redis, no object storage and no cron. Rate limiters are in memory, which is correct for one web process.

## Option A — on your own computer (simplest)

```bash
docker compose up -d db
```

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `AUTH_SECRET` and `AI_API_KEY` (see [`ENVIRONMENT.md`](ENVIRONMENT.md)), then:

```bash
npm run db:deploy
```

```bash
npm run build && npm start
```

In a second terminal:

```bash
npm run worker
```

Open http://localhost:3000/register once to create your account; sign-up closes after that. For day-to-day development, `npm run dev:all` runs `next dev` and the worker together.

## Option B — a small server (VPS)

1. Install Node.js 22 LTS and PostgreSQL 16, or run Postgres with the provided `docker-compose.yml`. **Change the `ytl:ytl` password** and do not publish port 5432 to the internet.
2. Clone the repository, `npm ci`, create `.env` with production values:
   - `NODE_ENV` is set by `next start`; do not set `QUEUE_DRIVER=inline` or `TRANSCRIPT_PROVIDER=supadata-mock`.
   - `AUTH_URL=https://your-domain`, a fresh `AUTH_SECRET`.
3. `npm run db:deploy` (applies the committed migrations; never `db:migrate` in production).
4. `npm run build`.
5. Run both processes under a supervisor so they restart on crash and on boot. Example systemd units:

```ini
# /etc/systemd/system/ytl-web.service
[Unit]
Description=YouTube Learner web
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/youtube-learner
ExecStart=/usr/bin/npm start
Restart=always
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
```

```ini
# /etc/systemd/system/ytl-worker.service
[Unit]
Description=YouTube Learner worker
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/youtube-learner
ExecStart=/usr/bin/npm run worker
Restart=always
# Lets a running analysis finish on stop/restart.
KillSignal=SIGTERM
TimeoutStopSec=600

[Install]
WantedBy=multi-user.target
```

6. Put a TLS reverse proxy (Caddy, nginx) in front of port 3000. Chat answers are streamed: turn off response buffering for `/api/videos/*/chat` (nginx: `proxy_buffering off;`; Caddy streams by default), and allow at least 2 minutes of read timeout.

### Updating

```bash
git pull && npm ci && npm run db:deploy && npm run build
```

Then restart `ytl-web` and `ytl-worker`. The worker finishes its current job before exiting on SIGTERM; a job interrupted by a crash is re-queued automatically after 15 minutes without a heartbeat.

### Backups

Everything worth keeping is in Postgres. A nightly `pg_dump -Fc ytl > ytl-$(date +%F).dump` is enough. Analyses can be regenerated, but notes and chat history cannot.

## Option C — a platform (Render, Railway, Fly.io, …)

Create a managed Postgres, a **web service** (`npm run build` / `npm start`) and a **background worker** (`npm run worker`) from the same repository and environment variables. Run `npm run db:deploy` as the release or pre-deploy command.

**Serverless-only hosting (e.g. Vercel alone) is not a good fit**: the worker is a long-running process, and an analysis takes 1–5 minutes, longer than typical function limits. `QUEUE_DRIVER=inline` there would lose jobs. If you host the web app on Vercel, run the worker somewhere else against the same database.

## Behind an HTTP proxy

Node's `fetch` ignores `HTTPS_PROXY`. Start both processes with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21) so AI, YouTube and Supadata calls use the proxy.

## Operational checks

- **An analysis stays at «در صف پردازش است…»**: the worker is not running. The video page says so after 30 seconds.
- **`npm run ai:smoke`** verifies the AI key and model end to end (one structured and one streamed request).
- **Worker logs** print one line per job start, finish, retry and failure with the error code; the `Job` table keeps `lastError` for failed jobs.
- **Costs**: every new video uses about 3 AI requests (short videos) or 2 per 24k characters of transcript + 2 (long videos); each chat question is one streamed request. Re-opening a video costs nothing.
