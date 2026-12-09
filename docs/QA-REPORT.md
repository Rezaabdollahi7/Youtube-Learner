# QA report — Phase 5

Date: 2026-12-09. Scope: the whole application at the end of Phase 5, reviewed as a **personal tool for one owner** (`PRODUCT.md §3`). How to run the suites and the manual checklists are in [`TESTING.md`](TESTING.md#phase-5--2026-12-09-qa-and-final-documentation).

Throughout this report, **automated** means a test that ran and passed here, **live** means a run against the real AI provider in this environment, and **manual** means something only you can check, on a normal network and real devices.

## 1. Summary

The full learning flow works end to end: URL → metadata → transcript → analysis → workspace → chat. Phase 5 found **no problem in the product design**. It found and fixed 34 defects, most of them in reliability: how the app behaves when the AI provider, the worker, the network or the player misbehaves. The most serious was that **every long-video analysis failed** with the development AI provider, because its gateway replaces slow non-streamed replies with an HTML page. That is fixed, and analyses now survive flaky AI calls far better.

Three things could not be verified here and need you: the **real YouTube player** (the sandbox blocks `youtube-nocookie.com`), **Supadata with a real key** (none was provided), and **real phones**.

**Verdict: ready for regular personal use**, once you have run the manual player checklist on your own machine (about 20 minutes). With the free development AI provider, expect long analyses to take 5–15 minutes and occasionally need a retry; the app now retries and resumes by itself, and a failed analysis resumes from «تلاش دوباره».

## 2. Method

1. **Document review.** Every requirement in `PRODUCT.md`, `DESIGN-SYSTEM.md`, `ARCHITECTURE.md` and `ROADMAP.md` was compared with the code (§6).
2. **Code review** of every layer, looking for failure modes: provider errors, retries, concurrency, client disconnects, double clicks, stale state, races between the player and the UI.
3. **Automated tests**: unit, integration (real Postgres 16), and a new end-to-end Playwright suite (§3).
4. **Live runs** with the real AI provider (FreeModel, OpenAI-compatible) on a generated 43-minute lecture transcript, plus the earlier phases' short-video runs (§4).
5. **Security review**: auth, secrets, headers, input validation, dependencies (§7).

## 3. Automated results
All pass. Details of what each suite covers are in `TESTING.md`.

| Suite | Result |
|---|---|
| Typecheck, lint | pass |
| Unit (`npm test`) | 153 pass |
| Integration, real Postgres 16 (`npm run test:integration`) | 67 pass |
| End-to-end, Chromium desktop + Pixel 7 (`npm run test:e2e`, new) | 20 pass, both against `next dev` and against a production build |
| Production build (`npm run build`) | pass |

The E2E suite needs no network and no AI key: it seeds its own database, replaces the YouTube IFrame API with a stand-in that records seeks, and stubs chat answers at the network layer (one test uses the real server without a key). So it proves the app's behaviour around the player, not the real player itself.

## 4. Live results (real AI)
On a 43.5-minute lecture with the real development provider (FreeModel), through the real worker and server. Full details are in `TESTING.md`.

- **Before the fixes, every long-video analysis failed.** After them: one run **completed on the first attempt in under 5 minutes**; another lost one call on its first attempt and **completed in 86 s on the retry**, reusing everything else.
- **Timestamps**: 14 contiguous chapters, each starting where the topic changes (at most one ~14 s segment early); all 40 vocabulary items occur exactly where they point; chat citations land in the part they describe.
- **Persian**: fluent and natural in the analysis; chat answers now keep their half-spaces.
- **Vocabulary**: relevant for intermediate learners and spread across the whole lecture.
- **Chat grounding**: answers cite the right parts, keep general knowledge in its own box, and say plainly when the video does not cover something («رمزارزها»).
- **Not tested live**: short and medium videos were tested live in Phases 3 and 4, not again here; Supadata (no key); the real YouTube player (blocked by the sandbox).

## 5. Findings and fixes

Severity: **critical** blocks the main flow; **high** loses work or exposes something; **medium** is visible and annoying; **low** is polish. Fixes have automated tests, with two kinds of exception: prompt wording (5, 30's prompt half, 33, 34) was verified in the live run instead, and 8, 10, 12, 18, 19 and 23 are small changes verified by code review only (23, the CSP, is active in every E2E test; its effect on the real player is in the manual checklist).

### Analysis and AI

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | critical | Every analysis of a long video failed with "malformed JSON". FreeModel's gateway answers any **non-streamed** request that runs longer than about 45 s with HTTP 200 and a 148-byte HTML page. | Completions are always requested as streams and assembled by the adapter; an HTML body is detected and retried as `UPSTREAM`. |
| 2 | high | A whole analysis failed because the model returned 27 items where the schema allowed 25. | List limits are stated in the schema but extra items are trimmed instead of rejected (`atMost` in `ai-schemas.ts`). |
| 3 | high | A long video's reduce step sent 4 requests at once; FreeModel allows 3 per account, so analyses failed with 429. | A per-process limit (`AI_MAX_CONCURRENCY`, default 3) queues extra calls; the worker processes one job at a time (`WORKER_CONCURRENCY`, default 1). |
| 4 | high | An analysis longer than 15 minutes could be picked up a second time by stale-lock recovery while still running. | The worker refreshes its job lock every minute (heartbeat). |
| 5 | medium | Streams sometimes end early with `finish_reason: "stop"` and truncated JSON. | Up to two repair round-trips; shorter per-chunk notes (prompt `analysis-v1.2`). |
| 6 | medium | The provider sometimes sends `{"error": …}` inside a 200 stream ("The model returned no answer this time"); this surfaced as a confusing "empty completion". | In-stream errors are detected and mapped (`RATE_LIMITED` or `UPSTREAM`) so they are retried; 4 attempts, about 3 s → 12 s → 30 s apart. |
| 7 | medium | A retried analysis job started over from scratch, so one flaky call late in a long video threw away all the calls that had succeeded. | Successful AI calls are remembered per video in the worker (`call-cache.ts`) and reused by automatic retries and by «تلاش دوباره» after a failure. |
| 8 | medium | If the database failed while the worker recorded a job failure, the worker crashed. | The error is logged and the loop continues. |
| 9 | low | Double-clicking «تلاش دوباره» could enqueue two jobs. | The FAILED → PENDING transition is claimed atomically. |
| 10 | low | The "AI not configured" message did not mention an invalid key, the more likely cause once a key is set. | Message updated. |
| 25 | high | Long transcripts were split into 24k-character parts (~22 minutes). For each part the model wrote 50+ notes instead of the 15–25 asked, and FreeModel cut the reply off mid-JSON; the repair rounds then failed the same way. | Long transcripts are split into balanced ~12k-character parts, and the prompt states the 25-note limit firmly (`analysis-v1.2`). Per-part vocabulary replies shrink too. |
| 26 | medium | A stream dropped mid-reply (no finish reason, no `[DONE]`) was treated as a finished but invalid reply and sent to a repair round with the broken half. | Detected and retried as a fresh request (`UPSTREAM`). |
| 29 | medium | A structured reply that hit its token limit failed the analysis outright (seen live on the last attempt), and the error did not say which call it was. | Retried once with twice the budget; errors name the call. |
| 30 | high | For a 43-minute video the timeline asked for "about 9–22 chapters", each with a long explanation and up to 5 key points: a reply too long to finish (it hit the token limit even at 16k). It was also too fine-grained to study from. | One chapter per ~3–6 minutes, at most 15 (7–14 for 43 minutes), 2–4 sentence explanations and 1–3 key points. |
| 31 | high | On long videos, vocabulary came only from the first parts: per-part lists were concatenated and cut at 40, so a 43-minute lecture had no words after minute 31. | Per-part lists are interleaved before the cap. |
| 32 | medium | The per-part notes call had the smallest output budget (4k tokens) and repeatedly failed with the provider's "no answer" error; the model reasons before answering and the budget includes that. | Same 8k budget as the other calls. |
| 33 | medium | Chat answers longer than a few lines lost Persian half-spaces («میدهد» instead of «می‌دهد»). | The chat prompt asks for correct half-spaces with examples (`chat-v1.1`). Verified live; an occasional word can still slip. |
| 34 | medium | On long videos, «این ویدیو را خلاصه کن» summarised only the opening part: the model treated the transcript excerpt as all it had. | The prompt says the overview and chapter list cover the whole video and should be used for whole-video questions. Verified live: the summary now spans 4:48–37:13. |

### Learning workspace

| # | Severity | Finding | Fix |
|---|---|---|---|
| 11 | medium | A timestamp clicked before the player had loaded was silently ignored. | The seek is kept and applied when the player becomes ready. |
| 12 | medium | Navigating from one video to another kept the previous video's tab, chat and player state for a moment. | The workspace is keyed by video id. |
| 13 | medium | On mobile, tapping a citation in the chat sheet seeked the video behind the still-open sheet. | Seeking closes the sheet. |
| 14 | medium | Closing the tab mid-answer left the question in the history with no answer. | The server removes the question when the client disconnects before the answer is saved. |
| 15 | medium | If the answer stream ended without a final event, the client kept a dangling question. | The question is removed and «پاسخ کامل دریافت نشد. دوباره امتحان کنید.» is shown. |
| 16 | low | While paused, dragging the YouTube progress bar did not move the transcript highlight. | Time is sampled every 250 ms whatever the player state. |
| 17 | low | A player that failed to load (network) offered no way to try again without reloading. | «تلاش دوباره» for load and timeout failures (not for embed-disabled videos, where it cannot help). |
| 18 | low | The chat auto-scrolled to the bottom while you were reading earlier messages. | It follows new text only when you are already at the bottom. |
| 19 | low | The chat input's id was duplicated (the panel is mounted in the rail and in the mobile sheet). | `useId()`. |
| 20 | low | Rapid note edits could overwrite each other (stale state). | Functional state updates. |
| 27 | medium | A note saved right after seeking (or right after pausing) got a stale time, up to a second off, because it used the throttled display value. | Notes and chat read the player's exact time when you save or ask. |
| 28 | low | The URL field was validated only on submit; `PRODUCT.md §5` asks for inline validation. | Validated when the field loses focus, then as you type (a half-typed URL is not flagged). |

### Account, security and operations

| # | Severity | Finding | Fix |
|---|---|---|---|
| 21 | high | Anyone who found the deployed URL could register and use your AI budget. | Registration closes once the owner account exists (`ALLOW_REGISTRATION` overrides); `npm run user:password` resets the password from the server. |
| 22 | medium | A video stayed «در صف» forever with no hint when the worker was not running — the most likely mistake when running locally. | After 30 s in the queue the page explains how to start the worker. |
| 23 | medium | No Content-Security-Policy. | A small CSP: only YouTube frames, no plugins, no framing of the app, form and `<base>` targets restricted (§7). |
| 24 | low | An unexpected server error showed the default Next.js error page in English. | `app/error.tsx`: a Persian error state with «تلاش دوباره» and a dashboard link. |

## 6. Review against the documents

| Document | Result |
|---|---|
| `PRODUCT.md` | All MVP scope items 1–6 are built. Error cases in §6 behave as specified, with two documented differences: auth is now owner-only registration (`§3`), and "non-English captions only" is handled by requesting English from the transcript provider and offering the SRT/VTT upload. |
| `DESIGN-SYSTEM.md` | Tokens, typography, RTL rules (logical properties only; a scan found no physical `left/right` utilities), Persian digits in prose and Latin `mm:ss` timestamps are followed. A few planned primitives were built more simply (inline accordion, `title` tooltips, native `<dialog>` sheet, no toasts); the document now says so in an "As built" note. |
| `ARCHITECTURE.md` | Updated to describe the system as built: streaming, concurrency limit, retries and repairs, the per-call cache, the worker heartbeat, chat disconnect handling, player behaviour, CSP. |
| `ROADMAP.md` | Phases 0–5 complete. The Phase 3 exit criterion "3 real videos with a real Supadata key" remains open because no key was provided. |

## 7. Security review

| Area | State |
|---|---|
| Authentication | Auth.js v5, email + password, argon2id hashes, JWT sessions (30 days), every page and API route checks the session; resources are fetched through `getUserVideo(userId, id)` so another account cannot read them (integration-tested). |
| Registration | Closed once the owner exists (E2E- and integration-tested). |
| Brute force | In-memory rate limits: login 8 per email and 30 per IP per 10 min; registration 10 per IP per hour; chat 20 per user per 10 min. In memory means they reset on restart; fine for one owner behind a reverse proxy. |
| Secrets | `AI_API_KEY`, `GEMINI_API_KEY`, `SUPADATA_API_KEY`, `AUTH_SECRET` are read only in `src/config/env.ts` (`server-only`), sent in headers, never logged or sent to the browser. `.env` is gitignored; the committed diff was checked for keys. |
| Input | All request bodies are Zod-validated; ids are checked as cuids; subtitle uploads are size-limited and parsed, never executed; chat markdown is rendered from a safe subset with HTML escaped (unit-tested). |
| Headers | CSP (`frame-src` YouTube only, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive `Permissions-Policy`. `script-src` is not restricted: that needs per-request nonces in Next.js and buys little for a single-user app with no user-generated HTML. |
| YouTube | Only the official IFrame Player API (privacy-enhanced domain) and oEmbed / Data API for metadata. No unofficial endpoints, no audio or video download. |
| Dependencies | `npm audit` reports 4 high findings, all inside the **Prisma CLI's** config loader (`deepmerge-ts`, `effect` via `@prisma/config`). They run only at build and migration time on your own files, never on user input. Accepted; update Prisma when a fixed release is out. |

## 8. Database consistency and worker reliability

- Analysis results are written in **one transaction** (chapters, vocabulary, analysis row); a failed or retried analysis never leaves half a result.
- The transcript is stored before analysis and reused by retries, so a paid transcript request is never repeated (integration-tested).
- Jobs: claimed with `FOR UPDATE SKIP LOCKED`, 3 attempts with backoff, a 1-minute heartbeat, recovery of a crashed worker's job after 15 minutes. SIGTERM lets the current job finish.
- Chat: the question is saved when it is asked and removed again if the answer fails or the client disconnects, so the history never holds unanswered questions (integration-tested).
- Foreign keys cascade from users and videos to notes, chat and analysis rows, so nothing is left orphaned at the database level.

## Known limitations and recommended improvements

### Known limitations
1. **The development AI provider is flaky.** FreeModel regularly truncates replies or returns "no answer". The app now retries, repairs and resumes, but a long analysis can still take 5–15 minutes and occasionally fail after all retries; «تلاش دوباره» then resumes it. It is also a third-party reseller with a free test allowance, not a production choice.
2. **Supadata is unverified with a real key.** It is built from the official API documentation and tested against those documented responses only. Until a key is set, transcripts come from SRT/VTT uploads.
3. **The real YouTube player is unverified here**; see the checklist in `TESTING.md`.
4. **English transcripts only**; videos without English captions need an uploaded subtitle file. No speech-to-text.
5. **Videos up to 2 hours** (`MAX_VIDEO_DURATION_MIN`, default 120).
6. **The resume cache is in the worker's memory**: restarting the worker during an analysis starts that analysis over.
7. **A crashed worker's job waits 15 minutes** before another worker picks it up.
8. **Chat retrieval is deterministic** (time references, current position, chapter and keyword matching), not semantic search. For videos longer than about 30 minutes, a question that names neither a time nor a chapter's words may get a less complete answer.
9. **Vocabulary can contain near-duplicates** (e.g. "cramming" and "crammed") and, rarely, an awkward Persian rendering of a niche term.
10. **No password reset by email**; use `npm run user:password` on the server.
11. **Status is polled** every 2–5 s, not pushed.
12. **Not for serverless-only hosting**: the worker is a long-running process (see `DEPLOYMENT.md`).
13. Rate limits are in memory and reset on restart.

### Recommended improvements, in order
1. **Choose a contracted AI provider** for regular use, set `AI_MAX_CONCURRENCY` to its limit, and re-run a long-video analysis. This removes most of limitation 1. Configuration only.
2. **Add a real `SUPADATA_API_KEY`** and run the three-video check from Phase 3 (5, 20 and 60 minutes).
3. **Persist the per-call AI cache** (a small table keyed by video, call and prompt hash) if worker restarts during analyses turn out to be common.
4. **Semantic retrieval for chat on long videos** (embeddings over transcript chunks) if answers about long videos feel incomplete.
5. **Export** notes and vocabulary (CSV/Anki) — the natural next step for learning, and the base for spaced repetition later.
6. **Lower the stale-lock timeout** to about 3 minutes now that the worker sends a heartbeat every minute.
7. Replace status polling with server-sent events if the polling ever becomes noticeable.

## 9. Readiness assessment
**Ready for regular personal use: yes, with the conditions below.**

What makes it ready:
- The whole learning flow works end to end, and every step is covered by automated tests (240: 153 unit, 67 integration, 20 end-to-end) that pass against a production build.
- A real 43-minute lecture was analysed with the real model: accurate chapters and timestamps, verified vocabulary from the whole video, natural Persian, grounded chat that admits what the video does not cover.
- Failure handling is solid: AI-provider failures are retried and resumed; a crashed or missing worker is visible and recoverable; chat failures never leave half-saved history; the app is closed to anyone but you.

Conditions:
1. **Run the real YouTube player checklist** (`TESTING.md`, Phase 5 → "Manual checklist — real YouTube player"), especially items 1, 3, 5, 13 and 15. The player code was reviewed and tested against a faithful stand-in, but the real embed could not load here. This is the one thing that could still surprise you.
2. **Expect the development AI provider to be slow and flaky.** It works, but for daily use a contracted provider (recommendation 1) will make analyses faster and more predictable.
3. **Until you add a Supadata key**, each new video needs its English subtitle file uploaded. With a key, run the Supadata items in `TESTING.md` once.

Before considering it complete, test manually:
- the real player on desktop Chrome and on your phone (inline playback, seeking from every tab, scrubbing while paused, the network-failure retry);
- three real videos of about 5, 20 and 60 minutes: spot-check chapter starts, vocabulary timestamps and two overview timestamps against YouTube;
- chat on the long video: a question about a late chapter by name and by time, «همین قسمت…» while playing, and a question the video does not cover;
- `npm run user:password`, and that `/register` stays closed;
- if you deploy it: the steps in `DEPLOYMENT.md` (HTTPS, worker service, backups) and that the player still loads under the production domain (CSP).
