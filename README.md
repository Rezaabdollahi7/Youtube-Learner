# YouTube Learner · یوتیوب‌لرنر

A personal, Persian-first (RTL) tool for learning from English YouTube videos. Paste a link and get a study workspace: a Persian summary, accurate chapters, curated vocabulary and expressions, the interactive English transcript, your notes, and a chat tutor that answers from the video with clickable timestamps.

> **Status: all five phases complete.** Built for one user, the owner. The QA report, including what still needs checking on a real machine, is in [`docs/QA-REPORT.md`](docs/QA-REPORT.md).

| Doc | Contents |
|---|---|
| [`docs/QA-REPORT.md`](docs/QA-REPORT.md) | Phase 5 audit: findings, fixes, test results, readiness, limitations, future work |
| [`docs/TESTING.md`](docs/TESTING.md) | How to run every test suite, and the full manual checklist (including the real YouTube player) |
| [`docs/AI-PROVIDERS.md`](docs/AI-PROVIDERS.md) | AI provider manager: adding providers, keys, testing, fallback |
| [`docs/PROVIDER-COMPARISON.md`](docs/PROVIDER-COMPARISON.md) | Measured comparison of TokenHarbor, 100MillionSeek and FreeModel, and the recommendation |
| [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) | Every environment variable |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Running locally, on a server or on a platform; updates, backups |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, schema, pipeline, AI layer, chat, workspace, security |
| [`docs/TRANSCRIPTS.md`](docs/TRANSCRIPTS.md) | Transcript sources: Supadata, subtitle upload, validation |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) · [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) · [`docs/ROADMAP.md`](docs/ROADMAP.md) | Scope and decisions, design tokens and RTL rules, phases |

## Requirements

- Node.js ≥ 20.9 (developed on 22)
- PostgreSQL 14+ (or Docker for the bundled `docker-compose.yml`)
- An API key for at least one OpenAI-compatible AI endpoint (for example TokenHarbor, 100MillionSeek or [FreeModel](https://freemodel.in), all serving DeepSeek)
- Optional: a [Supadata](https://supadata.ai) key for automatic transcripts. Without it you upload the video's English `.srt`/`.vtt` file.

## Quick start

```bash
npm install
```

```bash
cp .env.example .env
```

Set at least `AUTH_SECRET` (`openssl rand -base64 32`) in `.env`. AI keys go either in `.env` (`AI_API_KEY`, or a provider key such as `TOKENHARBOR_API_KEY`) or into the AI provider manager after sign-up. All variables: [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md).

```bash
docker compose up -d db
```

```bash
npm run db:migrate
```

```bash
npm run dev:all
```

Open http://localhost:3000/register and create your account. **Sign-up closes after this first account**: the app is yours alone (set `ALLOW_REGISTRATION="true"` to open it again).

`npm run dev:all` runs the web app and the job worker together. Analyses only progress while the worker runs; if one stays «در صف», the video page tells you to start it.

Production, on a server or a platform: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Using it

1. **Add a video.** Paste a YouTube link (`watch?v=`, `youtu.be/`, `shorts/`, `m.` links all work) on the dashboard and press «تحلیل کن». The video page shows the steps: دریافت اطلاعات → استخراج زیرنویس → تحلیل → آماده. A typical 10-minute video takes 1–2 minutes; a 45-minute lecture 5–15 minutes with the free development AI provider, which sometimes needs retries (they happen automatically). You can leave the page.
2. **If there are no automatic subtitles** (no Supadata key, a video without captions, a busy service), the page offers «بارگذاری زیرنویس انگلیسی». Upload the English `.srt` or `.vtt` (≤ 1 MB) and the analysis continues with it.
3. **Study.** The workspace has the player and five tabs:
   - **خلاصه**: what the video is about, its learning goal, main ideas, concepts, examples, key takeaways and conclusion, in Persian.
   - **فصل‌ها**: chapters covering the whole video; the one playing is highlighted.
   - **واژه‌ها**: up to 40 words, idioms, expressions and technical terms with Persian meaning, simple definition, example, how the speaker uses it, and pronunciation. Filter by type and level, or search in either language.
   - **متن کامل**: the transcript follows the video; click any line to play from there; search; vocabulary is underlined with its meaning on hover.
   - **یادداشت‌ها**: notes pinned to the current time.
   Every timestamp (`12:34`) plays the video from that moment.
4. **Ask the video.** The chat (side rail on a laptop, «پرسش از ویدیو» button on a phone) answers in Persian from the transcript, with clickable timestamps. You can name a time («دقیقهٔ ۱۵ چه گفت؟») or ask about «همین قسمت» and it uses where you are in the video. Anything not from the video is set apart under «دانش عمومی».
5. **Come back later.** Everything is saved; re-opening a video costs nothing.

If an analysis fails, the page says why in Persian and offers «تلاش دوباره» (for temporary problems) or the subtitle upload (for transcript problems).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:all` | `next dev` + worker (development) |
| `npm run dev` / `npm run worker` | Each process on its own |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:migrate` | Create/apply migrations (development) |
| `npm run db:deploy` | Apply committed migrations (production) |
| `npm run db:studio` | Browse the database |
| `npm run user:password -- you@example.com` | Set a new password for your account (there is no reset e-mail) |
| `npm run ai:smoke` | Check the AI setup the app uses (chain with fallback) with one structured and one streamed request |
| `npm run ai:providers -- …` | Manage, test and compare AI providers from the terminal (see [`docs/AI-PROVIDERS.md`](docs/AI-PROVIDERS.md)) |
| `npm run typecheck` · `npm run lint` | Static checks |
| `npm test` | Unit tests (no database) |
| `npm run test:integration` | Integration tests against `ytl_test` (see [`docs/TESTING.md`](docs/TESTING.md)) |
| `npm run test:e2e` | Browser tests (Playwright) against `ytl_e2e`; run `npx playwright install chromium` once |

## AI providers

Open **هوش مصنوعی** in the menu (`/settings/ai`; owner only). There you can:

- add any OpenAI-compatible endpoint (base URL, model, key, timeout) without code changes; presets fill in TokenHarbor, 100MillionSeek and FreeModel;
- keep each key either saved in the app (encrypted on the server, never shown again) or in `.env`, referenced by name (e.g. `TOKENHARBOR_API_KEY`);
- enable, disable and order providers. The first enabled one is the default; when it fails, requests move to the next;
- test a provider: connectivity, English, Persian, long answers, streaming, a simulated analysis and chat, an unknown model, a timeout. You see each response and error;
- compare providers on identical prompts, repeated, with success rate and min/avg/max response times;
- see reliability over the last 7 days, from real use and from tests.

Until a provider is enabled there, the app uses the **.env provider** (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`). Details: [`docs/AI-PROVIDERS.md`](docs/AI-PROVIDERS.md). Measured results and the recommendation: [`docs/PROVIDER-COMPARISON.md`](docs/PROVIDER-COMPARISON.md).

Requests are streamed (gateways cut long silent requests) and retried on rate limits and network errors. Every structured reply is validated with Zod, with up to two repair round-trips. A long analysis that fails part-way resumes without repeating the calls that already succeeded, even on another provider. Nothing is ever faked: with no usable provider, analysis fails with a clear «سرویس هوش مصنوعی پیکربندی نشده…» message.

> Free providers are fine for a personal tool, but check their limits and data-use terms. Transcripts and your chat questions are sent to the provider. The built-in tests send only synthetic, harmless prompts.

## YouTube and transcripts

- **Player:** YouTube's official IFrame API in privacy-enhanced mode (`youtube-nocookie.com`). Videos whose owner disabled embedding show a «مشاهده در یوتیوب» link.
- **Metadata:** oEmbed (no key) or the YouTube Data API with `YOUTUBE_API_KEY` (adds duration and live checks before analysis).
- **Transcripts:** Supadata, a licensed transcript API, or your uploaded `.srt`/`.vtt` file. **No unofficial YouTube endpoints, no audio or video downloads.** Details: [`docs/TRANSCRIPTS.md`](docs/TRANSCRIPTS.md).

## Known limitations

- **Supadata has only been tested with recorded responses** (no key yet). Until you add one, every video needs a subtitle upload; check the Supadata items in [`docs/TESTING.md`](docs/TESTING.md) when you do.
- **Real YouTube playback was not testable in the development sandbox** (its network blocks `youtube-nocookie.com`). The player code was reviewed and tested against a stand-in with the same API; run the player checklist in [`docs/TESTING.md`](docs/TESTING.md) on your machine.
- **AI quality and reliability depend on the provider.** All three free DeepSeek providers are third-party resellers with no service guarantee; see [`docs/PROVIDER-COMPARISON.md`](docs/PROVIDER-COMPARISON.md). Timestamps are verified by code, failed calls are retried and fall back to the next provider, so a long video can take a few extra minutes and, rarely, fail with «تلاش دوباره».
- English videos only. Non-English transcripts fail with a clear message.
- Without `YOUTUBE_API_KEY`, the 2-hour limit can only be checked once the transcript arrives.
- Chat on videos longer than about 30 minutes sees selected excerpts (named times, your playback position, matching chapters), not the whole transcript; naming a time or chapter helps.
- Single owner by design: no e-mail verification or sharing. A forgotten password is reset from the terminal with `npm run user:password -- you@example.com`.
- Rate limiters are in memory (correct for one web process).
- No dark mode (tokens are ready for it).

More, with recommended next steps: [`docs/QA-REPORT.md`](docs/QA-REPORT.md#known-limitations-and-recommended-improvements).
