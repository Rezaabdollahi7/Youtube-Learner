# YouTube Learner — Roadmap

Each phase ends with a working, committed state and a short report of what was verified (and what wasn't).

## Phase 0 — Inspection & planning ✅
- [x] Inspect the repository (empty apart from Claude skills)
- [x] Inspect the 4 reference images → `docs/DESIGN-SYSTEM.md §1`
- [x] Inspect the fonts (Peyda 300–900, Rokh 400–800; both cover Latin and Persian digits) → copied to `public/fonts/`
- [x] Design tokens, components, RTL rules → `DESIGN-SYSTEM.md`
- [x] Schema, pipeline, AI, transcript and queue design → `ARCHITECTURE.md`
- [x] Review gate (decisions recorded below)

## Phase 1 — Foundation & design system ✅
- Next.js 16 + TS strict + Tailwind v4 + ESLint/Prettier; `config/env.ts`
- `next/font/local` for Peyda and Rokh; tokens in `globals.css`; `dir="rtl"`, `DirectionProvider`
- UI kit: Button, Input, Textarea, Card, Badge/StatusBadge, Tabs, Accordion, Skeleton, Empty/ErrorState, Timestamp, IconTile, Dialog, Dropdown, Toast, Sheet
- `/design` internal page that renders every component (visual QA, removed from nav in prod)
- Prisma schema + first migration; `docker-compose.yml` for Postgres
- Auth.js credentials: register, login, logout, middleware-protected `(app)` group
- AppShell: sidebar, top bar, mobile nav
- AI layer: `AiProvider` + Gemini adapter (default) + OpenAI-compatible adapter, Zod-validated structured output, timeouts, retries
- ✅ Exit: a user can register, log in, see an empty dashboard shell; Playwright RTL screenshot at 390 / 1280 — **met**, see `docs/TESTING.md`

## Phase 2 — Dashboard & video management ✅
- URL parser + tests (all formats, edge cases)
- MetadataProvider (oEmbed + Data API)
- `POST /api/videos`, history list, status route, retry route
- JobQueue (Postgres driver) + `worker/` process + inline driver for tests
- Dashboard: UrlComposer, recent analyses grid, status chips, ProcessingStepper, empty, error and loading states
- Video status page `/videos/[id]` with live stepper, progress, error and retry; skeleton loading states
- ✅ Exit: submitting a URL creates records, the worker advances to EXTRACTING_TRANSCRIPT, and the UI reflects it — **met**, see `docs/TESTING.md`

## Phase 3 — Transcripts & analysis engine ✅ (Supadata verified with mocks only)
- [x] Provider-independent `TranscriptProvider` + Supadata adapter (sync 200 and async 202 → job polling) → `docs/TRANSCRIPTS.md`
- [x] Fixture-backed Supadata mock in the documented response format (`TRANSCRIPT_PROVIDER=supadata-mock`, dev/tests only)
- [x] SRT/VTT upload as an alternative source, with size, format, encoding, timestamp and content validation
- [x] One normalisation path for every source; segment storage; transcript reused on retry
- [x] Error handling: rate limits, unavailable transcripts, invalid responses, timeouts, temporary failures, quota
- [x] Analysis engine: prompts v1 (document, timeline, vocabulary, chunk notes for long transcripts), map/reduce over ~24k-char chunks
- [x] Post-validation: timestamps snapped to segments, contiguous chapters, vocabulary verified against the transcript
- [x] Completed-analysis summary on the video page; mock and upload sources disclosed
- ✅ Exit (adjusted): the full pipeline reaches COMPLETED with the real AI provider on (a) the Supadata mock and (b) an uploaded SRT — **met**, see `docs/TESTING.md`
- ⏳ Still open: the original exit (3 real videos, short / 20 min / 60 min, timestamps spot-checked against YouTube) needs a real `SUPADATA_API_KEY`

## Phase 4 — Learning workspace ✅
- [x] Player (IFrame API, `youtube-nocookie`), PlayerContext with `seekTo` and a subscribable current time; fallback link when the player cannot load
- [x] Tabs: Overview, Timeline (click-to-seek, current chapter highlight), Vocabulary (category + difficulty filters, search, pronunciation), Transcript (search, active line follow, click-to-seek, vocabulary highlighted), Notes (CRUD, timestamp anchor)
- [x] Chat rail: conversation storage, deterministic retrieval (time references, playback position, chapter matching), streaming, validated citation chips, suggested prompts, general-knowledge separation
- [x] Mobile: sticky player, chat sheet
- ✅ Exit: the full study flow works on desktop and mobile — **met** with a stand-in player in the test browser (the sandbox blocks `youtube-nocookie.com`); real playback to be confirmed on a normal network, see `docs/TESTING.md`

## Phase 5 — QA and final documentation ✅
- [x] Review of the whole app against `PRODUCT.md`, `DESIGN-SYSTEM.md` and `ARCHITECTURE.md`; 34 defects found and fixed, mostly reliability (see `QA-REPORT.md`)
- [x] Long-video analysis made reliable with the development AI provider: streamed completions, concurrency limit, balanced ~12-minute parts, shorter timeline replies, trimming over-long lists, repair rounds, retries of dropped streams and in-stream errors, retried jobs resume from the AI calls that already succeeded
- [x] Worker: lock heartbeat, survives database errors, one job at a time by default
- [x] Player: seeks before the player is ready are applied, time sampled while paused, retry after a load failure
- [x] Owner-only registration (`ALLOW_REGISTRATION` to override) and `npm run user:password`
- [x] Committed Playwright suite (`npm run test:e2e`): auth, dashboard, status states, the whole study flow on desktop and mobile, with a stand-in YouTube player and no external services
- [x] README, `ENVIRONMENT.md`, `DEPLOYMENT.md`, updated `ARCHITECTURE.md`, `QA-REPORT.md`, manual checklists in `TESTING.md`
- ⏳ Manual, on your machine: the real YouTube player and real phones (`TESTING.md`), and a real Supadata key (open since Phase 3)

## After Phase 5 — AI provider manager ✅
- Gemini adapter and its settings removed; one OpenAI-compatible adapter
- Providers managed in the app (`/settings/ai`, `npm run ai:providers`): encrypted keys or env-var references, enable/disable, priority order, fallback chain with cooldown, resume across providers
- Built-in test suite and side-by-side comparison; 7-day reliability stats per provider
- TokenHarbor and 100MillionSeek evaluated against FreeModel: [`PROVIDER-COMPARISON.md`](PROVIDER-COMPARISON.md)

## Decisions

| # | Decision | Status |
|---|---|---|
| 1 | Transcript source: **Supadata** (licensed API) behind `TranscriptProvider`, plus user SRT/VTT upload; no unofficial YouTube endpoints, no audio/video download | **Decided by product owner.** Built against the official API docs and tested with mocked responses; a real key will be provided later |
| 2 | AI providers: **any OpenAI-compatible endpoint, managed in the app** (AI provider manager) with priority order and automatic fallback; FreeModel via `.env` remains the default until one is enabled. Gemini was removed | **Decided by product owner** (FreeModel after Phase 1; manager, TokenHarbor / 100MillionSeek evaluation and Gemini removal after Phase 5) |
| 3 | Analysis cached per video and shared across users; notes and chat per user | Accepted (recommended default) |
| 4 | Palette: reference colours used as-is | Accepted (recommended default; easy to shift via tokens) |
| 5 | Auth: email + password only, no verification or reset in the MVP | Accepted (recommended default). Phase 5: registration closes once the owner account exists; passwords are reset with `npm run user:password` |

Decisions 3, 4 and 5 follow the Phase 0 recommendations, because the product owner approved continuing with the roadmap. Each one is a configuration or token change if you want something different.
