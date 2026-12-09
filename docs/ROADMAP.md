# YouTube Learner — Roadmap

Each phase ends with a working, committed state and a short report of what was verified (and what wasn't).

## Phase 0 — Inspection & planning ✅
- [x] Inspect the repository (empty apart from Claude skills)
- [x] Inspect the 4 reference images → `docs/DESIGN-SYSTEM.md §1`
- [x] Inspect the fonts (Peyda 300–900, Rokh 400–800; both cover Latin and Persian digits) → copied to `public/fonts/`
- [x] Design tokens, components, RTL rules → `DESIGN-SYSTEM.md`
- [x] Schema, pipeline, AI, transcript and queue design → `ARCHITECTURE.md`
- [ ] **Review gate: open decisions below**

## Phase 1 — Foundation & design system
- Next.js 15 + TS strict + Tailwind v4 + ESLint/Prettier; `config/env.ts`
- `next/font/local` for Peyda and Rokh; tokens in `globals.css`; `dir="rtl"`, `DirectionProvider`
- UI kit: Button, Input, Textarea, Card, Badge/StatusBadge, Tabs, Accordion, Skeleton, Empty/ErrorState, Timestamp, IconTile, Dialog, Dropdown, Toast, Sheet
- `/design` internal page that renders every component (visual QA, removed from nav in prod)
- Prisma schema + first migration; `docker-compose.yml` for Postgres
- Auth.js credentials: register, login, logout, middleware-protected `(app)` group
- AppShell: sidebar, top bar, mobile nav
- ✅ Exit: a user can register, log in, see an empty dashboard shell; Playwright RTL screenshot at 390 / 1280

## Phase 2 — Dashboard & video management
- URL parser + tests (all formats, edge cases)
- MetadataProvider (oEmbed + Data API)
- `POST /api/videos`, history list, status route, retry route
- JobQueue (Postgres driver) + `worker/` process + inline driver for tests
- Dashboard: UrlComposer, recent analyses grid, status chips, ProcessingStepper, empty, error and loading states
- ✅ Exit: submitting a URL creates records, the worker advances to EXTRACTING_TRANSCRIPT, and the UI reflects it

## Phase 3 — Analysis engine
- TranscriptProvider (chosen driver) + normalisation + segment storage
- AiProvider (OpenAI-compatible) + retry + schema repair
- Prompts v1: chunk-map, overview/summary, timeline, vocabulary, takeaways
- Post-validation: chapter snapping, vocab occurrence verification
- ✅ Exit: 3 real videos (short / 20 min / 60 min) reach COMPLETED; timestamps spot-checked against YouTube

## Phase 4 — Learning workspace
- Player (IFrame API, `youtube-nocookie`), PlayerContext with `seekTo`/`currentTime`
- Tabs: Overview, Timeline (click-to-seek, current chapter highlight), Vocabulary (category + difficulty filters), Transcript (search, active line follow, click-to-seek), Notes (CRUD, optional timestamp anchor)
- Chat rail: conversation storage, retrieval, streaming, citation chips, suggested prompts, general-knowledge separation
- Mobile: sticky player, chat sheet
- ✅ Exit: the full study flow works on desktop and mobile

## Phase 5 — Testing & QA
- Vitest: URL parsing, transcript normalisation, chunking, timestamp snapping, vocab verification, citation validation, auth guards and data isolation (user B cannot read user A's notes/videos)
- Playwright: register → submit → (mocked AI) complete → study flow; RTL and responsive screenshots
- Manual: real-video timestamp accuracy, chat grounding questions from the brief
- README, `.env.example`, setup, migration and run docs, known limitations, testing report

## Open decisions (need your input before Phase 1)

1. **Transcript source** (`ARCHITECTURE.md §8`). Recommended: unofficial public caption tracks as the default, plus a pluggable paid API for production. YouTube often blocks unofficial fetching from cloud server IPs, so a production deploy will likely need option B.
2. **AI provider/model for development.** Any OpenAI-compatible endpoint works. Which one will you use (OpenAI, OpenRouter, a local model)? This affects whether strict `json_schema` mode can be relied on.
3. **Shared analysis cache across users** (`PRODUCT.md §7`). Recommended: yes.
4. **Brand palette.** The palette reference is a third party's brand colours. Fine to use as-is, or shift the hues slightly so the product has its own identity?
5. **Auth.** Email + password only for the MVP (no email verification or password reset). OK?
