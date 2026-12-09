# Running and deploying

YouTube Learner is a personal tool. It has two processes and one database:

| Process | Command | Role |
|---|---|---|
| Web app | `npm start` (after `npm run build`) | Pages, API routes, chat streaming |
| Worker | `npm run worker` | Runs analyses from the Postgres job queue (`Job` table) |
| PostgreSQL 14+ | — | Everything: users, videos, transcripts, analyses, notes, chat, jobs, AI provider settings |

There is no Redis, no object storage and no cron. Rate limiters are in memory, which is correct for one web process.

## Option A0 — Arch Linux, step by step (no Docker)

Install Node.js, npm, PostgreSQL and git:

```bash
sudo pacman -S --needed nodejs npm postgresql git openssl
```

Create the database cluster (first time only), then start Postgres now and on boot:

```bash
sudo -iu postgres initdb --locale=C.UTF-8 --encoding=UTF8 -D /var/lib/postgres/data
```

```bash
sudo systemctl enable --now postgresql
```

Create the database user and database (pick your own password and use it in `DATABASE_URL`):

```bash
sudo -iu postgres psql -c "CREATE ROLE ytl WITH LOGIN PASSWORD 'ytl' CREATEDB;"
```

```bash
sudo -iu postgres createdb -O ytl ytl
```

Get the code and install dependencies:

```bash
git clone https://github.com/rezaabdollahi7/youtube-learner.git && cd youtube-learner
```

```bash
git checkout claude/wizardly-babbage-2ifxnf
```

```bash
npm ci
```

Configure:

```bash
cp .env.example .env
```

```bash
openssl rand -base64 32
```

Put that value in `AUTH_SECRET` in `.env`. Run `openssl rand -base64 32` again and put the new value in `AI_KEYS_SECRET`. Then add your AI keys:
- `TOKENHARBOR_API_KEY` and/or `HMS_API_KEY`, for providers you will add in the manager;
- and/or `AI_API_KEY`, for the FreeModel .env provider.

If your database password is not `ytl`, edit `DATABASE_URL` too. Then apply the migrations:

```bash
npm run db:deploy
```

Register the providers (or do it in the browser later, at **هوش مصنوعی**):

```bash
npm run ai:providers -- add --name TokenHarbor --base-url https://tokenharbor.ai/v1 --model deepseek-v4.1-flash:free --key-env TOKENHARBOR_API_KEY
```

```bash
npm run ai:providers -- add --name 100MillionSeek --base-url https://100milionseek.top/v1 --model deepseek-v4.1-flash-free --key-env HMS_API_KEY
```

Check them (real requests, harmless prompts):

```bash
npm run ai:providers -- compare TokenHarbor 100MillionSeek --repeat 2
```

Start the web app and the worker together (development mode):

```bash
npm run dev:all
```

Open http://localhost:3000/register and create your account (the first account is the owner). The AI provider manager is at http://localhost:3000/settings/ai. For a production build instead, run `npm run build && npm start` and, in a second terminal, `npm run worker`.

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

Fill in `AUTH_SECRET`, `AI_KEYS_SECRET` and your AI keys (`AI_API_KEY` and/or provider keys such as `TOKENHARBOR_API_KEY`; see [`ENVIRONMENT.md`](ENVIRONMENT.md)), then:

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
   - `AUTH_URL=https://your-domain`, a fresh `AUTH_SECRET` and `AI_KEYS_SECRET`.
   - Provider keys you reference by name (`TOKENHARBOR_API_KEY`, …) must be in the environment of **both** the web app and the worker.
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

Everything worth keeping is in Postgres. A nightly `pg_dump -Fc ytl > ytl-$(date +%F).dump` is enough. Analyses can be regenerated, but notes and chat history cannot. Saved provider keys in a dump are encrypted: keep `AI_KEYS_SECRET` (or `AUTH_SECRET`) in a safe place too, or be ready to enter the keys again after a restore.

## Option C — a platform (Render, Railway, Fly.io, …)

Create a managed Postgres, a **web service** (`npm run build` / `npm start`) and a **background worker** (`npm run worker`) from the same repository and environment variables. Run `npm run db:deploy` as the release or pre-deploy command.

**Serverless-only hosting (e.g. Vercel alone) is not a good fit**: the worker is a long-running process, and an analysis takes 1–5 minutes, longer than typical function limits. `QUEUE_DRIVER=inline` there would lose jobs. If you host the web app on Vercel, run the worker somewhere else against the same database.

## Behind an HTTP proxy

Node's `fetch` ignores `HTTPS_PROXY`. Start both processes with `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21) so AI, YouTube and Supadata calls use the proxy.

## Operational checks

- **An analysis stays at «در صف پردازش است…»**: the worker is not running. The video page says so after 30 seconds.
- **`npm run ai:smoke`** verifies the AI setup end to end exactly as the app uses it (the provider chain, with fallback).
- **`npm run ai:providers -- test <name>`** or «آزمون» in the manager checks one provider; each provider card shows its success rate and latency over the last 7 days and its latest errors.
- **Worker logs** print `[ai] X failed (CODE): falling back to Y` when a provider fails over.
- **Worker logs** print one line per job start, finish, retry and failure with the error code; the `Job` table keeps `lastError` for failed jobs.
- **Costs**: every new video uses about 3 AI requests (short videos) or 2 per 12k characters of transcript + 2 (long videos); each chat question is one streamed request. Re-opening a video costs nothing. A failed request is retried on the same provider and then sent to the next one, never to two at once; calls of an analysis that already succeeded are not repeated when it is retried.
