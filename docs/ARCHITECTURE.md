# YouTube Learner — Architecture

## 1. Repository state (Phase 0 inspection)

When Phase 0 started, the repository held no application code, only Claude Code skills (`.claude/skills/*`), so there were no existing architectural decisions to keep. This document was the Phase 0 proposal; after Phase 5 it describes the system **as built**. Where the build differs from the original plan, the sections say so.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router, RSC, Route Handlers, Server Actions), React 19 | Requested; server components keep secrets server-side |
| Language | TypeScript `strict`, `noUncheckedIndexedAccess` | |
| Styling | Tailwind CSS v4 + CSS variables (tokens) + `tailwind-merge`/`cva` for variants | Matches the design-system token layers |
| UI primitives | Radix UI (dialog, dropdown, tabs, tooltip) | Accessible, unstyled, and RTL-aware (`DirectionProvider`) |
| DB / ORM | PostgreSQL 16 + Prisma 6.19 | Requested |
| Auth | Auth.js v5, Credentials (email + password, argon2id hash), JWT session cookie | Simple and secure, with no email infrastructure needed for the MVP; OAuth providers can be added later |
| Validation / forms | Zod, React Hook Form + `@hookform/resolvers/zod` | Requested; the same schemas are used on client and server |
| Icons | lucide-react | Requested |
| Queue | `JobQueue` interface. MVP driver: **Postgres-backed** (`Job` table + `FOR UPDATE SKIP LOCKED`) run by a separate worker process. A BullMQ/Redis driver drops in later | No Redis needed for the MVP; jobs survive restarts |
| AI | `AiProvider` interface, one **OpenAI-compatible** adapter. Providers are managed in the app (AI provider manager, `AiProvider` table) and used as a **fallback chain** in priority order; the `.env` provider (`AI_BASE_URL`, FreeModel by default) is used while none is enabled | Business logic never imports a concrete provider; adding an endpoint needs no code |
| Tests | Vitest (unit/integration), Playwright (e2e, RTL screenshots) | |

## 3. Directory structure

```
src/
  app/
    (auth)/login, (auth)/register
    (app)/layout.tsx              ← AppShell, auth guard
    (app)/dashboard/page.tsx
    (app)/videos/page.tsx         ← history
    (app)/videos/[id]/page.tsx    ← learning workspace
    api/
      auth/[...nextauth]/route.ts
      videos/route.ts             ← POST submit, GET list
      videos/[id]/status/route.ts ← polling
      videos/[id]/retry/route.ts
      videos/[id]/transcript/route.ts ← SRT/VTT upload (Phase 3)
      videos/[id]/notes/route.ts, notes/[noteId]/route.ts
      videos/[id]/chat/route.ts   ← streaming answer
  components/{ui,layout,dashboard,video,learning,chat}
  lib/
    auth/        config, password hashing, requireUser()
    db/          prisma client singleton
    youtube/     url parsing, metadata providers
    transcript/  TranscriptProvider interface, Supadata adapter + mock, SRT/VTT parser, normalisation
    ai/          AiProvider, openai-compatible driver, retry, json-schema helpers
    queue/       JobQueue interface, postgres driver, inline (test) driver
    validation/  shared Zod schemas
    errors.ts    AppError with codes → Persian messages
  services/
    video/       submitVideo, getVideoForUser, listUserVideos
    analysis/    pipeline orchestrator, engine (AI calls), postprocess (timestamp/vocab checks)
    transcript/  store/load segments, subtitle upload
    vocabulary/  extraction, dedupe, timestamp verification
    chat/        context building (retrieval), answer, citation validation
  prompts/analysis/v1.ts, prompts/chat/ (Phase 4)   ← versioned template functions
  hooks/  types/  config/env.ts (Zod-validated env)
worker/index.ts                    ← `npm run worker` (Phase 2)
src/proxy.ts                       ← route protection (Next.js 16 proxy)
prisma/schema.prisma
public/fonts/
```

Layering rule: `app` → `services` → `lib`. Prompts are pure functions (`(input) => {system, user}`) and import nothing from services. Only `services` touches Prisma.

## 4. Database schema (Prisma)

Analysis is **shared per YouTube video** (it depends only on public content). Everything personal hangs off `UserVideo`.

```prisma
enum AnalysisStatus { PENDING FETCHING_METADATA EXTRACTING_TRANSCRIPT ANALYZING COMPLETED FAILED }
enum VocabCategory  { VOCABULARY IDIOM EXPRESSION TECHNICAL }
enum Difficulty     { BEGINNER INTERMEDIATE ADVANCED }   // vocab: maps to CEFR A2/B1-B2/C1+
enum ChatRole       { USER ASSISTANT }

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String?
  passwordHash String
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  videos       UserVideo[]
  notes        VideoNote[]
  conversations ChatConversation[]
}

model Video {                          // one row per YouTube video
  id              String   @id @default(cuid())
  youtubeId       String   @unique @db.VarChar(11)
  title           String
  channelTitle    String?
  thumbnailUrl    String?
  durationSec     Int?
  language        String?             // caption language used
  transcriptSource String?            // "youtube-captions:auto" | "youtube-captions:manual" | "stt:<provider>"
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  analysis        VideoAnalysis?
  segments        TranscriptSegment[]
  chapters        VideoChapter[]
  vocabulary      VocabularyItem[]
  users           UserVideo[]
}

model UserVideo {                      // a user's history entry (data isolation boundary)
  id        String   @id @default(cuid())
  userId    String
  videoId   String
  createdAt DateTime @default(now())
  lastOpenedAt DateTime?
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)
  video Video @relation(fields: [videoId], references: [id], onDelete: Cascade)
  @@unique([userId, videoId])
  @@index([userId, createdAt(sort: Desc)])
}

model VideoAnalysis {
  id          String         @id @default(cuid())
  videoId     String         @unique
  status      AnalysisStatus @default(PENDING)
  progress    Int            @default(0)        // 0–100 for the stepper
  errorCode   String?                           // INVALID_URL | PRIVATE | NOT_FOUND | NO_TRANSCRIPT | TOO_LONG | AI_FAILED ...
  errorDetail String?
  attempts    Int            @default(0)
  model       String?                           // provider/model that produced it
  promptVersion String?
  overview    Json?        // { titleFa, descriptionFa, mainTopicFa, objectiveFa, level, learningValue{score,reasonFa} }
  summary     Json?        // { mainIdeas[], concepts[{term,explanationFa,ts}], examples[], takeaways[], conclusionFa }
  keyTakeaways Json?       // [{ textFa, ts? }]
  startedAt   DateTime?
  completedAt DateTime?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  video Video @relation(fields: [videoId], references: [id], onDelete: Cascade)
  @@index([status])
}

model TranscriptSegment {
  id       String @id @default(cuid())
  videoId  String
  index    Int
  startMs  Int
  endMs    Int
  text     String
  video Video @relation(fields: [videoId], references: [id], onDelete: Cascade)
  @@unique([videoId, index])
  @@index([videoId, startMs])
}

model VideoChapter {
  id            String @id @default(cuid())
  videoId       String
  index         Int
  startMs       Int
  endMs         Int
  titleEn       String
  titleFa       String
  explanationFa String
  keyPoints     Json     // string[] (fa)
  video Video @relation(fields: [videoId], references: [id], onDelete: Cascade)
  @@unique([videoId, index])
}

model VocabularyItem {
  id            String        @id @default(cuid())
  videoId       String
  term          String
  category      VocabCategory
  meaningFa     String
  definitionEn  String
  exampleEn     String
  contextFa     String
  difficulty    Difficulty
  occurrenceMs  Int
  video Video @relation(fields: [videoId], references: [id], onDelete: Cascade)
  @@unique([videoId, term])
  @@index([videoId, category])
}

model VideoNote {
  id        String   @id @default(cuid())
  userId    String
  videoId   String
  content   String
  timestampMs Int?                     // optional anchor to a moment
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, videoId, createdAt])
}

model ChatConversation {
  id        String   @id @default(cuid())
  userId    String
  videoId   String
  title     String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user     User @relation(fields: [userId], references: [id], onDelete: Cascade)
  messages ChatMessage[]
  @@index([userId, videoId, updatedAt])
}

model ChatMessage {
  id             String   @id @default(cuid())
  conversationId String
  role           ChatRole
  content        String
  citations      Json?   // [{ startMs, quote }] validated against the transcript
  createdAt      DateTime @default(now())
  conversation ChatConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  @@index([conversationId, createdAt])
}

model Job {                              // postgres queue driver
  id        String   @id @default(cuid())
  type      String                       // "analyze-video"
  payload   Json
  status    String   @default("queued")  // queued | running | done | failed
  runAt     DateTime @default(now())
  attempts  Int      @default(0)
  lockedAt  DateTime?
  lastError String?
  createdAt DateTime @default(now())
  @@index([status, runAt])
}

model AiProvider {                       // AI provider manager (instance-wide, owner-only)
  id               String  @id @default(cuid())
  name             String  @unique
  baseUrl          String                // {baseUrl}/chat/completions
  model            String
  apiKeyEncrypted  String?               // "v1:iv:tag:ct" (AES-256-GCM), never sent to the browser
  apiKeyEnv        String?               // or: name of an *_API_KEY environment variable
  enabled          Boolean @default(true)
  priority         Int     @default(0)   // lower first; the first enabled one is the default
  timeoutMs        Int     @default(120000)
  structuredOutput String  @default("json_schema")
  maxConcurrent    Int     @default(3)
  maxAttempts      Int     @default(3)
}

model AiCallLog {                        // reliability stats; no prompts or answers; pruned after 30 days
  providerId   String?                   // null: the .env provider (or a deleted provider)
  providerName String
  model        String
  source       String                    // "app" (each HTTP attempt) | "test" (each test case)
  operation    String                    // complete | stream | test case id
  purpose      String?                   // call name (video_document…), "chat", case id
  ok           Boolean
  latencyMs    Int
  firstTokenMs Int?
  errorCode    String?
  errorMessage String?                   // redacted, truncated
  createdAt    DateTime @default(now())
}
```

**Isolation.** Every user-scoped query goes through a service that takes `userId` from the session (never from the request body). The video page loads `UserVideo where {userId, videoId}` → 404 if it is missing, so having a video ID alone grants no access. Notes and chats filter by `userId`.

**JSON vs tables.** Chapters, vocabulary and segments are tables, because they are filtered, sorted, deep-linked and later reused by spaced repetition. Overview, summary and takeaways are read as one document, so they are stored as Zod-validated `Json`.

## 5. Video processing pipeline

```
POST /api/videos {url}
  ├─ zod: parse URL → youtubeId (regex ^[A-Za-z0-9_-]{11}$)
  ├─ upsert Video(youtubeId) + UserVideo(user, video)
  ├─ if analysis COMPLETED → return {id}  (cache hit, zero AI cost)
  ├─ if running → return {id}             (dedupe)
  └─ create/reset VideoAnalysis(PENDING) + queue.enqueue("analyze-video", {videoId})
  → 202 {id}

worker: analyze-video
  1 FETCHING_METADATA      (10%) metadataProvider.get(id) → title, channel, duration, availability
                                 guards: live → FAILED; duration > MAX → TOO_LONG
  2 EXTRACTING_TRANSCRIPT  (25%) stored segments from an upload (or the same provider) → reuse them
                                 otherwise transcriptProvider.fetch(id, {language: "en"})
                                 → normalizeTranscript() → assertUsableTranscript() (≥ 40 words, English)
                                 → storeTranscript() (one transaction); duration estimated from it if unknown
                                 failures → NO_TRANSCRIPT / NON_ENGLISH / SERVICE_BUSY (retried) / … (docs/TRANSCRIPTS.md)
  3 ANALYZING              (35→95%)  analyzeTranscript(ai, segments)  — services/analysis/engine.ts
       ≤ 24k chars:  document (overview + summary + takeaways) ∥ timeline ∥ vocabulary, on the transcript
       longer:       split into balanced parts of ~12k chars (~12 min of speech);
                     MAP notes per part (concurrency 2) → REDUCE document + timeline from the notes;
                     vocabulary per part on the real text, interleaved across parts, verified, capped at 40
       post-validation (postprocess.ts) → one DB transaction writes chapters, vocabulary, analysis JSON
  4 COMPLETED (100%)       model + promptVersion stored
```

The transcript step and the AI step are separate modules: `services/transcript/*` stores segments from
any source; `services/analysis/engine.ts` only receives segments and returns validated results.

Each step is **idempotent**: re-running from a failed step overwrites that step's rows. Two levels of retry handle transient errors: each AI request is retried inside the provider (below), and a failed job is retried by the queue up to 3 attempts (backoff 10 s → 40 s → 160 s). A retried job reuses the stored transcript and **every AI call that already succeeded** for that video in this worker process (`services/analysis/call-cache.ts`, in memory, keyed by call name and a hash of the exact prompt, at most 20 videos, dropped when the analysis completes), so one flaky call late in a long analysis costs one call again, not the whole run — also when you retry a failed analysis by hand. Permanent failures (private video, no transcript, invalid output after repairs on the last attempt) are marked FAILED; the UI's «تلاش دوباره» button re-enqueues the job.

**Progress.** The client polls `GET /api/videos/[id]/status` every 2s while the status is non-terminal (a `useAnalysisStatus` hook that backs off to 5s after 1 minute and pauses while the tab is hidden). The route returns `{status, progress, errorCode, errorMessage, failedStep, retryable}`. SSE can replace polling later without changing the API shape.

**Implemented in Phase 2.**
- `POST /api/videos` → `submitVideo()`. It validates the URL, rate-limits (10/min per user), checks the daily quota, and runs a quick oEmbed check so private or deleted videos fail **in the form**. A transient oEmbed failure does not block: the worker retries. Live streams are rejected. Resubmitting a video the user already has returns it. A video another user already analysed is reused (cache hit). Concurrent creation of the same video is handled through the unique-constraint error.
- `GET /api/videos/[id]/status`, `POST /api/videos/[id]/retry`. Every read goes through `getUserVideo(userId, videoId)` (404 otherwise), and ids are validated as cuids first.
- Queue: `PostgresJobQueue` (claim via `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED)`, backoff 10s → 40s → 160s, stale-lock recovery after 15 min without a heartbeat; a running job refreshes its lock every minute, so long analyses are never picked up twice) and `InlineJobQueue` (Next.js `after()`, development only). The worker (`worker/index.ts`) processes one job at a time by default (`WORKER_CONCURRENCY`), survives database errors while recording a failure, and on SIGTERM finishes its current job before exiting. The retry endpoint claims the FAILED → PENDING transition atomically, so a double click enqueues one job.
- Pipeline (`src/services/analysis/pipeline.ts`): FETCHING_METADATA → EXTRACTING_TRANSCRIPT → ANALYZING. Failures record `errorCode`, `failedStep` and `errorDetail`. Transient errors are retried by the queue; on the last attempt they become FAILED.

**Implemented in Phase 3.** Transcript sources and upload (`docs/TRANSCRIPTS.md`); the analysis engine. AI errors are mapped to app codes: `NOT_CONFIGURED`/`AUTH` → `AI_NOT_CONFIGURED`; `RATE_LIMITED`/`TIMEOUT`/`UPSTREAM` → `AI_SERVICE_BUSY` (retried by the queue); `INVALID_OUTPUT`/`TRUNCATED` → `PROCESSING_FAILED` (retried); `BLOCKED`/`BAD_REQUEST` → `PROCESSING_FAILED`.

## 6. AI layer

```
src/lib/ai/
  types.ts              AiProvider interface (generateObject / generateText / streamText)
  errors.ts             AiError + provider-independent codes
  base-provider.ts      shared: retry, concurrency limit, Zod validation, repair round-trips, onCall observer
  providers/openai-compatible.ts   the adapter (any /chat/completions endpoint; also GET /models)
  registry.ts           DB rows / .env → provider specs (keys decrypted or read from env), shared instances
  fallback.ts           FallbackProvider: priority order, fallback on failure, 60 s cooldown
  call-log.ts           AiCallLog writes (each attempt; tests), key redaction, 30-day pruning
  json-schema.ts        Zod → JSON Schema, JSON extraction
  retry.ts  timeout.ts  sse.ts
  index.ts              getAiProvider() — the configured chain, built per unit of work
src/lib/crypto/secret-box.ts       AES-256-GCM for saved API keys
src/services/ai-providers/         manager: repository (CRUD, validation, DTOs without keys), test cases,
                                   runner, comparison summary, stats
src/app/api/ai-providers/…         owner-only routes; src/app/(app)/settings/ai — the manager UI
```

```ts
interface AiProvider {
  readonly id: string; readonly model: string;
  generateObject<T extends ZodType>(o: { schema: T; name; system; prompt; temperature?; maxOutputTokens?; timeoutMs?; signal? })
    : Promise<{ object: z.infer<T>; usage }>;
  generateText(o): Promise<{ text; usage; servedModel? }>;
  streamText(o): AsyncIterable<string>;
}
```

**Adapters only translate the wire format.** `BaseAiProvider` holds everything else, so a new provider is about 100 lines:
- **Structured output:** the Zod schema is converted to JSON Schema and sent natively (`response_format: json_schema`). The OpenAI-compatible adapter **also writes the schema into the system prompt**, because some endpoints (FreeModel was observed doing this) accept `json_schema` without enforcing it. If an endpoint rejects `json_schema`, the adapter switches to `json_object` for the rest of the process. The reply is **always** parsed with `schema.safeParse`. If that fails, up to two repair round-trips send the model its own output plus the Zod issues (streams from FreeModel sometimes end early with truncated JSON). If the reply still fails, the call throws `AiError("INVALID_OUTPUT")`.
- **Streaming everywhere (OpenAI-compatible):** structured and plain completions are requested with `stream: true` and assembled by the adapter. Phase 5 live testing showed FreeModel's gateway replacing any non-streamed request that runs longer than ~45 s with an HTTP 200 HTML page, which made every long-video analysis fail; a streamed reply keeps bytes flowing. An endpoint that ignores `stream` and returns a JSON completion still works, and an HTML body is reported as a retryable `UPSTREAM` error.
- **Concurrency:** each provider has its own limit (default 3; `AI_MAX_CONCURRENCY` for the .env provider) of requests in flight per process; extra calls wait their turn. Provider instances are shared across analyses and chats while their settings are unchanged, so the limit holds process-wide. FreeModel allows 3 concurrent requests per account, and a long video's reduce step alone issues 4.
- **Timeouts:** each request has a deadline (`AI_TIMEOUT_MS`, default 120 s, overridable per call) combined with the caller's `AbortSignal`. When the deadline hits, the error is `TIMEOUT`.
- **Retries:** only for `RATE_LIMITED`, `TIMEOUT` and `UPSTREAM`. Attempts per provider are configurable (default 3; 4 for the .env provider), about 3 s, 12 s, 30 s apart, with jittered exponential backoff that honours `Retry-After`. `AUTH`, `BAD_REQUEST` and `BLOCKED` are never retried. A structured reply that hits its token limit (`TRUNCATED`) is retried once with twice the budget (at most 16k tokens), because reasoning models spend part of the budget on reasoning the caller never sees; plain text and chat are not. Errors from structured calls name the call (e.g. `"video_vocabulary": …`). A stream that fails before its first chunk (e.g. a 429) is retried the same way; once output has reached the caller it is not. A structured reply whose stream ends with neither `[DONE]` nor a finish reason (a dropped connection) is retried as `UPSTREAM` instead of being sent to a repair round.
- **Fallback chain:** `getAiProvider()` (async) loads the enabled providers in priority order on every unit of work (an analysis attempt, a chat answer), so changes in the manager apply without a restart. `FallbackProvider` tries them in order: each provider first exhausts its own retries; any `AiError` then hands the request to the next one. Nothing runs on two providers at once (no hedging, no duplicate spend). A stream falls back only before its first chunk. Providers that failed with `RATE_LIMITED`/`TIMEOUT`/`UPSTREAM`/`AUTH`/`NOT_CONFIGURED` cool down for 60 s (moved to the end of the order) while others are available. If all fail, the combined error keeps a retryable code if any provider failed transiently, so the job queue retries later. `model` reports the providers and models that actually answered (`name/model`, comma-separated), stored on the analysis.
- **Resume across providers:** the analysis call cache (`services/analysis/call-cache.ts`) keys calls by name and prompt hash, independent of the provider, so a retried analysis reruns only the calls that failed, on whichever provider is available.
- **Observability:** `BaseAiProvider` reports every HTTP attempt (operation, purpose such as `video_document`/`chat`, ok, latency, time to first token, error) to an observer that writes `AiCallLog` rows (fire-and-forget; no prompts or answers stored; keys redacted; 30-day retention). The manager shows 7-day success rates and latencies per provider.
- **Secrets:** saved keys are encrypted with AES-256-GCM (key from HKDF-SHA256 over `AI_KEYS_SECRET`, else `AUTH_SECRET`); alternatively a provider names an `*_API_KEY` environment variable (`SUPADATA_API_KEY`/`YOUTUBE_API_KEY` refused). Keys are decrypted only on the server when building a provider, sent only in the `Authorization` header, scrubbed from provider error messages, and never included in API responses or pages (DTOs carry only the key source). Changing a provider's base URL requires re-entering its key. The manager and its API are owner-only (first account; 403 for others).
- **Not configured:** if no provider is usable, `getAiProvider()` throws `AiError("NOT_CONFIGURED")`. The dashboard shows «هوش مصنوعی پیکربندی نشده», and the worker will mark analyses `FAILED / AI_NOT_CONFIGURED`. No fake analysis is ever shown.

**Output schemas.** What the model must return is in `src/services/analysis/ai-schemas.ts`: timestamps are `mm:ss` strings copied from the transcript markers. List limits (10 main ideas, 30 chapters, 25 notes per chunk, …) are stated in the schema, but extra items are trimmed rather than rejected: in live testing a model returning 27 notes instead of 25 failed a whole analysis. Reply size matters as much as count: the timeline asks for one chapter per ~3–6 minutes (at most 15) with 2–4 sentence explanations and 1–3 key points, because the earlier target (up to one chapter per 2 minutes) produced replies too long for the provider to finish. Code converts, snaps and verifies them, then the stored shapes in `src/lib/validation/analysis.ts` (integer milliseconds) are what the database and UI see.

**Free providers are not a production choice.** FreeModel, TokenHarbor and 100MillionSeek are third-party resellers with free allowances and no service guarantee (measurements: [`PROVIDER-COMPARISON.md`](PROVIDER-COMPARISON.md)). For anything beyond personal use, add a contracted provider in the manager and review its data-use terms; no code change is needed.

**Grounding and timestamp integrity (post-validation, deterministic code):**
- The transcript is sent as lines `[mm:ss] text`, and prompts require every timestamp to be copied from those markers.
- Chapters: timestamps that do not parse or lie past the end are dropped; each start snaps to the start of the segment containing it; chapters closer than 20 s are merged, a stub in the last 20 s is folded in; the first starts at 0, `end = next.start`, the last ends at the duration. Chapters cover 100% with no overlap.
- Vocabulary: the `term` must occur in the transcript as whole words (case- and punctuation-insensitive; a phrase may straddle two segments). `occurrenceMs` is taken from the transcript; the model's timestamp only chooses between several occurrences. Invented terms and duplicates are dropped; at most 40 items.
- Summary and takeaways keep their text, but a timestamp that cannot be verified is removed.
- Chat citations are parsed from `[mm:ss]` markers; any marker beyond the duration, or with no segment within ±15s, is stripped.

**Prompts** live in `src/prompts/analysis/v1.ts` (`PROMPT_VERSION = "analysis-v1.2"`; v1.1 asked for shorter chunk notes, v1.2 states the 25-note limit firmly — the model wrote 55 for a 22-minute part and the reply was cut off — and asks for fewer, shorter chapters). The transcript is wrapped in delimiters and the system prompt states it is data, not instructions. The analysis stores `promptVersion` so outputs can be regenerated when prompts change.

## 7. Chat with video

`POST /api/videos/[id]/chat` `{message, currentMs}` → newline-delimited JSON events: `start` (the stored question) → `delta`* → `done` (the stored answer with validated citations) or `error` (a code with a Persian message). `GET` returns the history, `DELETE` clears it. One conversation per video. Code: `src/services/chat/*`, prompt: `src/prompts/chat/v1.ts`.

**Context** (`buildChatContext`, deterministic, no vector DB and no extra AI call):
1. **Always:** title, the Persian overview, and the chapter list (times, English and Persian titles, explanation).
2. **Transcript:** whole, as `[mm:ss] text` lines, when it fits 32k characters (about 30 minutes of speech).
3. **Longer videos:** excerpts within the same budget, in priority order: windows around times named in the question («دقیقهٔ ۱۵», «۱۲ دقیقه و ۵ ثانیه», `12:30`, «اول/آخر ویدیو»; Persian and Latin digits), the window around the learner's current playback position, the transcript of the two chapters whose Persian/English text best matches the question (token overlap with light stemming), and lines containing English words from the question. The prompt then tells the model that only parts are shown, and that the overview and chapter list cover the whole video, so whole-video questions (summaries, structure) are answered from them rather than from the opening excerpt.
4. **History:** the last 8 messages.

**Answer rules** (system prompt, `chat-v1.1`): fluent Persian with correct half-spaces; every claim from the video cites a `[mm:ss]` copied from the material; say plainly when the video does not cover something; anything from outside the video goes only under a `### دانش عمومی` heading, without timestamps. The material is marked as data, not instructions.

**After streaming:** `validateCitations()` checks each `[mm:ss]`: past the end, malformed, or with no segment within ±15 s → removed from the text; otherwise normalised to the segment start and stored with a quote. If generation fails, or the client disconnects or presses stop before the answer is complete, the question is deleted again so the history stays consistent (the client mirrors this, including for a stream that ends without `done`). The client renders a small markdown subset (paragraphs, lists, bold, code) with no raw HTML; timestamps become seek chips and the general-knowledge section is boxed separately.

## 7a. Learning workspace (client)

`src/components/workspace/*`. `PlayerProvider` holds the YouTube player (official IFrame API, `youtube-nocookie.com` host) and a small external time store. Components subscribe with `useCurrentMs(step)`, so only they re-render as the video plays. Once the player is ready its time is sampled every 250 ms whatever the state, so scrubbing a paused video also moves the highlights; the store notifies only when the value changes. `seekTo(ms)` seeks, plays, and scrolls the player into view when it is mostly off-screen; a seek made before the player is ready is applied when it becomes ready, and a seek from the mobile chat sheet closes the sheet. If the player cannot load or is not ready within 20 s, it shows «تلاش دوباره» and a link to YouTube; an embedding refusal (errors 101/150/153) shows the link only. Timestamps still move the transcript and timeline highlights without a player.

Tabs (`?tab=` in the URL): خلاصه (overview, ideas, concepts, examples, takeaways, conclusion), فصل‌ها (chapters with the current one highlighted, expandable explanation and key points), واژه‌ها (category and level filters, search, pronunciation through the browser's speech synthesis, timestamp per item), متن کامل (transcript: active line follows playback inside its own scroll box, pauses when you scroll, search with next/previous, chapter headings, vocabulary terms underlined), یادداشت‌ها (notes anchored to the current time, edit, delete). Chat is a sticky rail on large screens and a bottom sheet (`<dialog>`) on small ones; on small screens the player sticks under the top bar.

## 8. YouTube integration

### URL parsing
Accepted hosts are `youtube.com`, `www.`, `m.`, `music.` and `youtu.be`. Accepted paths are `/watch?v=`, `/shorts/`, `/embed/`, `/live/` and `youtu.be/<id>`. The ID must match `^[A-Za-z0-9_-]{11}$`. Everything else is rejected. The server re-parses the URL and never trusts a client-supplied ID.

### Metadata: `MetadataProvider`
- `YouTubeDataApiProvider` (if `YOUTUBE_API_KEY` is set): `videos.list?part=snippet,contentDetails,status`. Official, and gives duration, privacy and embeddability.
- `OEmbedProvider` (no key): title, channel and thumbnail. Returns 401 for private and 404 for deleted videos. Gives no duration, so duration is then taken from the transcript's last segment.

### Transcript: `TranscriptProvider`

Decided: **Supadata** (a licensed transcript API) behind the provider-independent interface, plus
**user-uploaded SRT/VTT files**. The official YouTube Data API cannot download captions of videos you
don't own, unofficial endpoints are excluded, and downloading YouTube audio for speech-to-text is not
allowed. Full details — request flow, async jobs, error mapping, mock, upload validation, and how to add a
provider — are in [`TRANSCRIPTS.md`](TRANSCRIPTS.md).

## 9. Security
- Secrets come only from server env, validated at boot by Zod (`config/env.ts`). There are no `NEXT_PUBLIC_` secrets.
- Passwords use argon2id. Login is rate-limited (per IP + email). Errors are generic («ایمیل یا رمز عبور اشتباه است»).
- **Single owner:** sign-up is open only until the first account exists (`ALLOW_REGISTRATION=true` re-opens it), so a deployed instance cannot be used by strangers to spend the owner's AI and transcript credits.
- Every route handler calls `requireUser()` and validates its body and params with Zod.
- Notes and chat content are rendered as text or sanitised markdown, never raw HTML.
- Player embed: `youtube-nocookie.com`. Headers (`next.config.ts`): a small CSP (`frame-src` YouTube only, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; no `script-src`, which would need per-request nonces), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (the player needs the origin as referrer), and a restrictive `Permissions-Policy`.
- Cost guards: max duration, a per-user daily analysis quota (configurable), and the shared analysis cache.

## 10. External dependencies

| Dependency | Required? | Fallback |
|---|---|---|
| PostgreSQL | yes | `docker compose up db` |
| At least one AI provider (manager, or `AI_API_KEY`) | yes, for analysis and chat | next provider in the chain; else a clear `AI_NOT_CONFIGURED` state |
| YouTube Data API key | optional | oEmbed |
| Transcript provider (Supadata) | no — users can upload SRT/VTT | `SUPADATA_API_KEY` |
| Redis | no (later, for BullMQ) | Postgres queue |

Deployment: [`DEPLOYMENT.md`](DEPLOYMENT.md). Configuration: [`ENVIRONMENT.md`](ENVIRONMENT.md).
