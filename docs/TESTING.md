# Testing report

Updated at the end of each phase. "Pass" means it was actually run, not just written.

## Phase 5 — 2026-12-09 (QA and final documentation)

The full QA write-up, with findings and the readiness assessment, is in [`QA-REPORT.md`](QA-REPORT.md). This section lists how to run every suite, what each one proves, and what still needs a person.

### How to run everything

| Suite | Command | Needs |
|---|---|---|
| Types | `npm run typecheck` | — |
| Lint | `npm run lint` | — |
| Unit | `npm test` | — |
| Integration | `npm run test:integration` | Postgres; `TEST_DATABASE_URL` (a database whose name contains `test`) |
| End-to-end | `npm run test:e2e` | Postgres; `E2E_DATABASE_URL` (default `…/ytl_e2e`); no other `next dev` running in the project. `E2E_PROD=1 npm run test:e2e` runs against a production build instead |
| Production build | `npm run build` | — |
| AI smoke test | `npm run ai:smoke` | a real `AI_API_KEY` (makes paid calls) |

The E2E suite seeds its own owner account and three videos (completed, failed, queued) and needs **no network and no AI key**: the YouTube IFrame API is replaced by a stand-in that records seeks, and chat answers are stubbed at the network layer, except one test that hits the real server without a key.

### Automated results
All run on 2026-12-09 at the end of the phase, against Postgres 16, and all pass.

| Suite | Result | Phase 5 additions |
|---|---|---|
| `npm run typecheck` | pass | — |
| `npm run lint` | pass, no warnings | — |
| `npm test` | **153 unit tests pass** (142 before) | streamed structured output; HTML-200 gateway pages; in-stream errors; streams dropped mid-reply retried instead of repaired; a reply cut short surviving the second repair; one retry with twice the token budget; the concurrency limit; stream retry before output only; balanced transcript parts; chapter targets; vocabulary interleaving across parts |
| `npm run test:integration` | **67 tests pass** (60 before) | owner-only registration and its override; a double retry enqueues once; the worker heartbeat; a chat question removed when the client disconnects mid-answer; a retried analysis resumes from the AI calls that already succeeded, also after a final failure and «تلاش دوباره» |
| `npm run test:e2e` (new) | **20 tests pass**, against `next dev` and against a production build (`E2E_PROD=1`, which runs `npm run build`) | see below |
| `npm run build` | pass | — |

The E2E suite (`tests/e2e/`, Chromium; desktop 1440×900 and Pixel 7):
- **Auth**: protected pages redirect to login; a wrong password shows a generic error; `/register` is closed once the owner exists; the dashboard lists the seeded videos.
- **Dashboard**: an invalid URL is flagged when leaving the field, cleared as you fix it, and blocks submitting.
- **Status**: a failed analysis explains why and offers the subtitle upload, with a client-side file-type error; a job stuck in the queue shows the worker hint after 30 s (fake clock).
- **Study**: overview timestamps seek; a timestamp clicked before the player is ready is applied once it is; the timeline seeks and marks the current chapter; the tab survives a reload; vocabulary filters, search, empty state and seeking; the transcript follows playback, follows scrubbing while paused, and search counts matches; notes are added with and without a time, edited, deleted and persist; chat renders a streamed answer with seeking citation chips and a separate general-knowledge box; a chat error removes the question and keeps it in the input; the real server without an AI key answers with a clear error and saves nothing; no horizontal overflow.
- **Mobile**: sticky player, no overflow, chat sheet with history; a citation in the sheet seeks and closes it; Escape closes it.

Writing the suite found two real bugs (a note saved right after a seek got a stale time; the URL field was not validated inline) and both are fixed.

### Live results (real AI)
Real FreeModel (`deepseek-v4.1-flash-1017`) through the real worker and dev server, on a **43.5-minute lecture** (an English SRT of 202 segments, 36.6k characters, uploaded through the app because no Supadata key exists). The short-video live runs of Phases 3 and 4 still stand.

| Run | Outcome |
|---|---|
| Before the Phase 5 AI fixes | every long-video analysis **failed**: HTML gateway pages, 429s, over-long lists, truncated replies (findings 1–6, 25, 30) |
| With all fixes, run 1 | **COMPLETED on the first attempt in 4 min 53 s**: 14 chapters, 40 vocabulary items |
| With all fixes, run 2 | attempt 1 failed on one call (timeline, invalid JSON after repairs) after 10.5 min; attempt 2 reused the other calls and **completed in 86 s** |

**Quality review of the result** (read in full):
- **Chapters**: 14, contiguous from 0:00 to 43:30, in order. Each starts at a segment where the topic changes, at most one ~14 s segment early. Titles are accurate («تمرین بازیابی و اثر آزمون», «درهم‌آمیزی به‌عنوان دشواری مطلوب», …).
- **Vocabulary**: 40 items, spread evenly over the lecture (9 / 11 / 11 / 9 per quarter); **all 40 occur in the exact segment they point to**. Useful for B1–B2 learners (counterintuitive, consolidation, attention residue, hammer home, hit a wall, bottleneck…); meanings fit the context. Minor: a few near-duplicates (cramming / crammed, shift gears / switch gears) and one awkward rendering (leech).
- **Overview and summary**: natural, fluent Persian with correct half-spaces; level and learning objective are sensible; technical terms kept in English where Persian speakers would.
- **Chat** (6 questions, 4–9 s each): the time question («دقیقهٔ ۲۵») cited 24:34–26:01 and described that part correctly; «همین قسمت» at 33:00 explained the sleep section with citations 31:46–33:23; the Ebbinghaus question answered from the video with the extra history in a separate «دانش عمومی» box; «نظر استاد دربارهٔ رمزارزها چیست؟» correctly said the video does not cover it, with no citations. Two problems found and fixed (findings 33, 34): missing half-spaces in long answers, and a whole-video summary limited to the opening; both re-checked live.
- The FreeModel endpoint was unreliable throughout ("The model returned no answer this time" several times in a row; truncated replies). The app now survives most of it, but expect occasional retries.

### Automated vs manual — what is and is not covered

| Area | Automated (passes here) | Needs you (manual) |
|---|---|---|
| Auth | login, wrong password, protected routes, owner-only registration, `user:password` script | — |
| Submit and pipeline | URL parsing, duplicate reuse, metadata, transcript sources (Supadata **mock**, upload), status steps, retry, worker heartbeat, resume after a failed AI call | a real `SUPADATA_API_KEY` run on real videos |
| Analysis quality | schema validation, timestamp snapping, chapter contiguity, vocabulary verified against the transcript | whether the Persian reads well and the chapters, vocabulary and timestamps are *right* for real videos |
| Player | seeking from every surface, a seek before the player is ready, active-line and active-chapter following, scrubbing while paused, failure and retry states (all against a stand-in player) | the **real** YouTube player: see the checklist below |
| Chat | streaming, citations validated and clickable, general-knowledge box, error and disconnect rollback, no-key error | answer quality and grounding on your own videos |
| Mobile | sticky player, chat sheet, no horizontal overflow (Pixel 7 emulation) | a real phone, especially iOS Safari inline playback |

### Manual checklist — real YouTube player
Run on your own machine with a normal network (`npm run dev:all`), on a completed video. Desktop Chrome first, then Safari or Firefox, then a phone.

**Initialisation**
1. Open a completed video: within a few seconds the player shows the video's poster from `youtube-nocookie.com`. No console error mentions `Content-Security-Policy` or `frame-src`.
2. Reload the page several times, and navigate dashboard → video → dashboard → another video: the player loads each time (the IFrame API is loaded once and reused).
3. Click a timestamp **immediately** after the page opens, before the player has appeared: once it loads, the video starts at that time.

**Playback events**
4. Press play: the transcript's active line and the «در حال پخش» chapter follow the video within about a second.
5. Pause, then drag the YouTube progress bar: the active transcript line moves with it while paused.
6. Change playback speed to 1.5×: the highlight still keeps up.
7. Let the video reach the end: no error; the last chapter stays marked.

**Seeking (each must jump and play)**
8. Overview: a main-idea or takeaway timestamp.
9. Timeline: a chapter's play button; then a key point inside an expanded chapter.
10. Vocabulary: a term's timestamp. Transcript: click a line. Notes: a saved note's time. Chat: a citation chip.
11. Scroll far down the page, then click a timestamp: the player scrolls back into view.
12. Seek to the same timestamp twice in a row: it seeks both times.

**Failure handling**
13. Turn the network off (or block `youtube-nocookie.com` in DevTools → Network request blocking), reload: after about 20 s the player area shows a Persian message, a «تلاش دوباره» button and a «مشاهده در یوتیوب» link. Turn the network back on and press «تلاش دوباره»: the player loads without reloading the page, and the tabs keep working.
14. Submit a video whose owner disabled embedding (many music videos from big labels do): the player shows the "cannot be played here" message with the YouTube link and **no** retry button; the tabs, transcript and chat still work.

**Mobile (real phone)**
15. iPhone Safari: the video plays **inline** (not forced full screen); timestamps seek; the player stays pinned while scrolling the tabs.
16. Android Chrome: same as 15; rotate the phone and back: no horizontal scrolling appears.
17. Open «پرسش از ویدیو», tap a citation chip: the sheet closes and the video jumps there.

### Manual checklist — the rest of the product
Setup as in the README quick start, with `AI_API_KEY` set and either `SUPADATA_API_KEY` or `TRANSCRIPT_PROVIDER=none` plus your own SRT/VTT files.

**Account**
1. First run: register the owner at `/register`. Afterwards `/register` says «ثبت‌نام بسته است».
2. Log out and in again. Change your password with `npm run user:password -- you@example.com` and log in with the new one.

**Analysis**
3. Submit three real videos: short (≈5 min), medium (≈20 min) and long (≈60 min). Watch the stepper on the dashboard and on the video page; leave the page and come back.
4. Without the worker running, submit a video: after 30 s the page tells you to start the worker. Start it: the analysis proceeds.
5. For each video, spot-check against YouTube: three chapter starts, three vocabulary timestamps, two overview timestamps. Each should land within a few seconds of the right moment.
6. Read the overview and summary: natural Persian, not a word-for-word translation; English terms kept in parentheses where useful; Persian digits in prose, Latin `mm:ss` timestamps.
7. Vocabulary: terms are useful at B1–B2 (no "the", "good"); meanings fit the video's context; each example sentence makes sense.
8. A video with no English subtitles (with Supadata) fails with `NO_TRANSCRIPT` and offers the upload; uploading an SRT finishes the analysis.
9. Paste the same URL again: you land on the existing analysis instead of a new one.
10. Stop the worker in the middle of an analysis and start it again: the analysis finishes (it may take up to 15 minutes for the stale lock to be recovered).

**Study workspace** — the Phase 4 checklist above, items 5–22, still applies. In particular:
11. Chat on the long video: ask about a late chapter by name and by time (e.g. «دقیقهٔ ۵۰ چه گفت؟»); the citations must point inside that part.
12. Ask something the video does not cover: the answer says so, and anything extra is in the separate «دانش عمومی» box without timestamps.
13. Press stop during an answer, or close the tab mid-answer and reopen: the half-asked question is not left in the history.

**Mobile**
14. The whole flow on your phone: dashboard, submit, workspace, every tab, chat sheet. No horizontal scrolling anywhere.

### Not verified in this environment
- The real YouTube player (the sandbox blocks `youtube-nocookie.com`): checklist above.
- Supadata with a real key: no key was provided; the adapter is tested against the documented response shapes only.
- Real phones and Safari: only Chromium with Pixel 7 emulation was run.

## Phase 4 — 2026-12-09

### Automated
`npm test`: **142 unit tests pass** (125 before). New:
- `services/chat/chat.test.ts` (15): time references in Persian and Latin digits («دقیقهٔ ۱۵», «۱۲ دقیقه و ۵ ثانیه», `12:30`, `1:02:03`, «اول/آخر ویدیو», out-of-range ignored); Persian tokenisation; whole transcript under the budget; excerpts for long videos by time reference, playback position, matching chapter and English keyword, within the budget; citation validation (normalised to segment starts, quoted; past-the-end and malformed markers removed).
- `components/workspace/chat-content.test.ts` (2): the general-knowledge split; markdown subset rendering with timestamp seek buttons; raw HTML is escaped, never rendered.

`npm run test:integration`: **60 tests pass against Postgres 16** (48 before). New:
- `workspace.test.ts`: the workspace loader returns analysis, chapters, vocabulary, segments and only the user's own notes; notes are ordered by time, edited and deleted, and other users get 404; chat streams `start → delta* → done`, stores both messages, validates citations (an invented `[9:59]` is removed), sends the transcript, chapters, playback position and history to the model; an AI failure removes the question and reports `AI_SERVICE_BUSY` or `AI_NOT_CONFIGURED`; chat refuses unfinished analyses (409) and other users' videos (404); clearing chat affects only the user's own conversation.
- `workspace-routes.test.ts`: notes CRUD routes with validation (empty content, negative time → 400; double delete → 404; 401; malformed id → 404); chat route streams NDJSON and returns a JSON 409 before streaming when the analysis is not ready; history GET and DELETE.

`npm run typecheck`, `npm run lint`, `npm run build`: pass.

### Live run (real AI)
`next dev` + worker + real Postgres + real FreeModel, Playwright at 1440×900 and 390×844. The test browser cannot reach `youtube-nocookie.com` (sandbox network policy), so the script serves a **stand-in for the IFrame API** that records every seek and advances time while "playing". All 33 checks passed, twice in a row:

| Area | Checks |
|---|---|
| Workspace | a completed video opens the workspace; the player mounts; the overview shows main ideas; an overview timestamp seeks |
| Timeline | 4 chapters; the play button seeks to the chapter start (54.754 s) and the chapter becomes «در حال پخش»; expand shows the explanation; the tab is written to `?tab=` |
| Vocabulary | category filter (37 → 5), search with an empty state, timestamp seeks |
| Transcript | 35 lines; clicking a line seeks and highlights it; the highlight follows playback; search highlights matches with a count |
| Notes | create with the current time, edit, persists across reload (tab restored from the URL), delete |
| Chat | suggestions shown; «دقیقهٔ ۱ دربارهٔ چه چیزی صحبت می‌کند؟» streamed in 8 s with 6 timestamp chips, all matching real lines; a chip seeks; a history question («تاریخچهٔ تکنیک فاینمن…») answered «not in the video» plus a separate general-knowledge box; history persists across reload |
| Mobile | `?tab=transcript` opens that tab; no horizontal overflow; the player stays pinned under the top bar while scrolling; the chat sheet opens with history and closes with Escape |
| Errors | no console or hydration errors |

The real IFrame API **did** load and created the `youtube-nocookie.com` iframe; only the embed's content was blocked by the sandbox. That exposed a spinner that could spin forever, now replaced by a «مشاهده در یوتیوب» fallback after 20 s.

### Not yet verified
- Real playback, real seeking and the 250 ms time sampling against the actual YouTube player (network-blocked here).
- Chat on a long (> 30 min) real video with the real model (the excerpt logic is unit-tested only).
- Everything in the Phase 3 "needs a real `SUPADATA_API_KEY`" list.

### Manual testing checklist (Phase 4)
Setup: run `npm run db:deploy`, then `npm run dev` and `npm run worker`, with `AI_API_KEY` set. For transcripts, either set `SUPADATA_API_KEY`, or use `TRANSCRIPT_PROVIDER=none` and upload the video's English SRT/VTT. Use a real network (not the dev sandbox).

**Player**
1. Open a completed video: the YouTube player loads (privacy-enhanced) and plays inline.
2. Play for 10 s: the transcript's highlighted line and the «در حال پخش» chapter follow the video.
3. Click any timestamp (overview, chapter, vocabulary, note, chat): the video jumps there and plays; if the player was scrolled away it scrolls back into view.
4. A video whose owner blocks embedding: the player shows a Persian message and a «مشاهده در یوتیوب» link.

**Tabs**
5. خلاصه: description, learning objective, main ideas, concepts, examples, takeaways and conclusion read naturally in Persian; their timestamps land on the right moments.
6. فصل‌ها: chapters cover the whole video without gaps; spot-check three chapter starts on YouTube; expand and collapse; the current chapter is marked.
7. واژه‌ها: every term really occurs at its timestamp; the category and level filters combine; search works for English terms and Persian meanings; the speaker icon pronounces the term (Chrome, Safari, Edge).
8. متن کامل: the text is clean (no duplicated rolling captions); the active line follows playback inside the box; scroll manually and following pauses, «دنبال کردن پخش» resumes it; search shows "n از m" and Enter / Shift+Enter move between matches; underlined words show their Persian meaning on hover.
9. یادداشت‌ها: add with «پیوست به زمان فعلی» on and off; Ctrl/Cmd+Enter saves; edit; delete (with confirmation); reload and the notes are still there, in video order.
10. Reload with `?tab=transcript` (or any tab): the same tab opens.

**Chat**
11. Ask «این ویدیو را در سه جمله خلاصه کن» → a streamed Persian answer with timestamp chips; click one and it seeks.
12. Ask about a specific time («دقیقهٔ ۳ چه گفت؟», «12:30») → the answer is about that part.
13. Play to the middle, then ask «همین قسمت را ساده‌تر توضیح بده» → the answer is about the current part.
14. Ask something the video doesn't cover → it says so, and anything extra appears in the separate «دانش عمومی» box without timestamps.
15. Ask about a vocabulary word → meaning in context, a simple definition and an example.
16. Press stop during streaming → the partial answer and the question disappear; ask again and it works.
17. Remove `AI_API_KEY` → «سرویس هوش مصنوعی پیکربندی نشده است» and your question stays in the input.
18. Clear the conversation (trash icon) → history is gone after reload.
19. For a video longer than 30 minutes: ask about a late chapter by name and by time; check the answer and its citations.

**Mobile (phone or 390px)**
20. The player stays pinned under the top bar while scrolling the tabs; the tabs scroll horizontally.
21. «پرسش از ویدیو» opens the chat sheet; history is there; asking works; Escape, ✕ or tapping outside closes it.
22. No horizontal scrolling on any tab.

## Phase 3 — 2026-12-09

### Automated
`npm test`: **125 unit tests pass** (62 before this phase).

| File | Tests | Covers |
|---|---|---|
| `lib/transcript/providers/supadata.test.ts` | 26 | Request shape (`url`, `lang`, `text=false`, `mode`, `x-api-key`), id validated before any request, missing key; 200 → cues → normalised segments; 202 → job polling (queued → active → completed), failed job, job timeout, polling through 429 and network errors; every mock scenario; documented error bodies (206, 401, 402, 403, 404, 429 rate vs. quota, 500, 502, unknown code); status-only errors (empty or non-JSON body); invalid 200 bodies (HTML, wrong shape); network errors and request timeouts; empty content; non-English `lang` |
| `lib/transcript/subtitles.test.ts` | 12 | SRT and VTT parsing (hours optional, `.`/`,`, cue settings, NOTE/STYLE blocks, BOM, CRLF); malformed timing, end ≤ start, minutes ≥ 60, missing header, non-numeric index, binary content, broken encoding, too few cues, scrambled order; Persian line-numbered issues |
| `lib/transcript/normalize.test.ts` | 13 | Tag, entity and sound-tag cleaning; rolling auto-caption overlap; merging and splitting rules; no overlaps; English detection |
| `services/analysis/postprocess.test.ts` | 9 | `mm:ss` parsing, chunking on segment boundaries, timestamp snapping, chapter ordering/merging/coverage, vocabulary whole-word matching (including phrases across segments), invented and duplicate terms dropped |
| `services/analysis/engine.test.ts` | 3 | Short transcript → 3 AI calls with every timestamp verified; long transcript → map/reduce; AI errors propagate |
| `lib/validation/analysis.test.ts` | 6 | AI schemas convert to provider JSON Schema; only `mm:ss` timestamps accepted |

`npm run test:integration`: **48 tests pass against Postgres 16** (19 before this phase).

| File | Covers |
|---|---|
| `pipeline.test.ts` | Full pipeline with the Supadata adapter + mock and a fake AI: sync and async responses reach COMPLETED with segments, chapters (0 → video end), verified vocabulary; duration estimated from the transcript when oEmbed has none; `unavailable`, `non-english`, `quota`, `invalid` fail permanently at the transcript step with nothing stored; `rate-limit` and `server-error` are retried by the queue, then `TRANSCRIPT_SERVICE_BUSY`; an AI failure keeps the stored transcript and the retry reuses it **without a second Supadata request**; AI rate limit → `AI_SERVICE_BUSY` (retried); blocked AI output → `PROCESSING_FAILED` with no partial rows |
| `upload.test.ts` | Valid SRT stored as `upload:srt` with the uploader, analysis restarted, then the pipeline completes **without any transcript provider**; VTT and UTF-16 accepted; refused (409) when completed, running or failed for an unrelated reason; another user's video → 404 and nothing stored; malformed timing, wrong extension, empty, too short, non-English and longer-than-video files rejected with nothing stored and the analysis unchanged; > 1 MB → 413; two concurrent uploads → exactly one restarts the analysis |
| `upload-route.test.ts` | The real route handler: 401 without a session; multipart upload → 202 and queued; malformed file → 422 with Persian line-numbered `issues`; oversized `Content-Length` → 413 before reading; non-multipart or missing `file` → 400; malformed id and other user's video → 404 |

`npm run typecheck`, `npm run lint` and `npm run build`: pass.

### Live run (real AI, mocked Supadata)
`next dev` + `npm run worker`, real Postgres, real FreeModel (`deepseek-v4.1-flash-1017`), Playwright at 1280px and 390px.

| Check | Result |
|---|---|
| `TRANSCRIPT_PROVIDER=none`: analysis fails at the transcript step, the message and the upload panel are shown | Pass |
| `.txt` chosen → rejected in the browser, button disabled | Pass |
| Broken SRT → «فایل زیرنویس معتبر نیست» with 2 line-numbered issues | Pass |
| Valid 2-minute SRT → processing → COMPLETED with the real AI in 79–111 s; 3 chapters, 29–37 verified vocabulary items, fluent Persian overview and takeaways; upload disclosed on the page | Pass |
| Re-upload after completion → 409 | Pass |
| `supadata-mock` + `async` scenario (202 → job polling) + real AI → COMPLETED in 67 s; 4 chapters, 37 vocabulary items; «آزمایشی» warning banner | Pass |
| `supadata-mock` + `unavailable` → «زیرنویسی برای این ویدیو پیدا نشد», upload offered, no retry button | Pass |
| 390px completed page: no horizontal overflow | Pass |
| No console or hydration errors | Pass |

Spot check of the stored output: every chapter start and vocabulary occurrence matches a stored segment start, and each vocabulary term appears in that segment's text.

### Not yet verified — needs a real `SUPADATA_API_KEY`
Everything about the live Supadata service. The adapter follows the official OpenAPI spec (v1.3.0) and the mocks reproduce its documented shapes, but nothing has been sent to the real API:
1. A real 200 response: field presence, `offset`/`duration` really in milliseconds, the `lang` value for manual vs. auto-generated captions (`en`, `en-US`, …).
2. When the service answers 202, the real job cadence, and whether `SUPADATA_JOB_TIMEOUT_MS` (180 s) is enough for long videos.
3. Real error bodies for: a video without captions (206), a private video (403?), a deleted video (404?), an invalid key (401), rate limiting (429), exhausted credits (429 + `upgradeUrl` or 402).
4. Credit usage per request, `mode=native` vs. `mode=auto`, and whether Supadata returns non-English captions when no English track exists.
5. The original Phase 3 exit: three real videos (short / ~20 min / ~60 min) reach COMPLETED and timestamps are spot-checked against YouTube. Only then are chunking (map/reduce) and AI latency on long transcripts verified with the real model; so far the long path is covered by tests with a fake AI.

### Manual testing checklist
Setup: `.env` with `AI_API_KEY`; run `npm run db:deploy`, then `npm run dev` and `npm run worker` (restart the worker after changing `TRANSCRIPT_PROVIDER` or `SUPADATA_MOCK_SCENARIO`).

**A. Without a key (works today)**
1. `TRANSCRIPT_PROVIDER=supadata-mock`, `SUPADATA_MOCK_SCENARIO=transcript`: submit any public YouTube URL → stepper advances through all four steps → summary card, «آزمایشی» banner, chapter/vocabulary/segment counts, takeaways with timestamps.
2. Same with `async` → completes as well (the worker log shows a few seconds of polling).
3. `unavailable` → fails at «استخراج زیرنویس» with «زیرنویسی… پیدا نشد», upload panel shown, no «تلاش دوباره».
4. `non-english` → «زیرنویس این ویدیو انگلیسی نیست», upload panel shown.
5. `rate-limit` and `server-error` → the worker log shows retries (about 10 s, then 40 s); after the last attempt «سرویس زیرنویس موقتاً در دسترس نیست» with both retry and upload.
6. `quota` → «سهمیهٔ سرویس زیرنویس تمام شده است» right away (no automatic retries).
7. `invalid` → «سرویس زیرنویس پاسخ معتبری نداد».
8. `TRANSCRIPT_PROVIDER=none` → «دریافت خودکار زیرنویس پیکربندی نشده است» with the upload panel.
9. Upload: a `.txt` (refused in the browser), a 2 MB file (refused in the browser), a broken SRT (line-numbered issues), a VTT, a Persian SRT (non-English message), a file longer than the video (when the duration is known), and a valid English SRT → analysis completes and the page says the subtitles were uploaded by a user.
10. Remove `AI_API_KEY` and use the mock → fails at «تحلیل» with «سرویس هوش مصنوعی پیکربندی نشده است»; put the key back, click «تلاش دوباره» → completes, and the worker log shows «reusing stored transcript».
11. Isolation: from a second account, `POST /api/videos/<first user's id>/transcript` → 404.
12. Mobile (390px): failed state with the upload panel, and the completed summary: no horizontal scrolling; the upload area is usable by tap.

**B. With a real key (`SUPADATA_API_KEY=…`, leave `TRANSCRIPT_PROVIDER` empty or `supadata`)**
1. A short video with manual English captions → COMPLETED; open YouTube at 3–4 chapter/vocabulary timestamps and confirm the words are spoken there.
2. A ~20-minute and a ~60-minute video → COMPLETED (exercises the map/reduce path with the real model); note processing time and token use.
3. A video with only auto-generated English captions → transcript reads cleanly (no repeated rolling text).
4. A video with no captions at all (`native`) → `NO_TRANSCRIPT` and the upload panel; optionally `SUPADATA_MODE=auto` on the same video and note the credit cost.
5. A non-English video → `NON_ENGLISH_TRANSCRIPT`.
6. Private and deleted videos are normally stopped by the oEmbed check at submission, so check Supadata's own answer for them from a terminal (`curl -H "x-api-key: $SUPADATA_API_KEY" "https://api.supadata.ai/v1/transcript?url=https://www.youtube.com/watch?v=<id>&lang=en"`) and compare the status and `error` code with the mapping in `docs/TRANSCRIPTS.md`.
7. Set an invalid key → «سرویس زیرنویس پاسخ معتبری نداد» (and the key never appears in logs or responses).
8. Watch the Supadata dashboard: one request per analysis, and no new request on a retry after an AI failure.

## Phase 2 — 2026-12-09

### Automated
`npm test`: **62 unit tests pass.** New in this phase:
- OpenAI-compatible adapter: bearer auth, `json_schema` request, `json_object` mode, automatic fallback, fenced JSON, the repair round-trip, 401/429/truncation mapping, and streaming that ignores reasoning deltas.
- Metadata: oEmbed status mapping (401/403 private, 400/404 not found, 5xx/network transient), id validation before any request, Data API duration/private/live, ISO durations.

`npm run test:integration`: **19 tests pass against a real Postgres 16 database.**

| Area | Checks |
|---|---|
| Submit | creates video + analysis + history and enqueues once; invalid URL rejected before any I/O; private/not-found reported immediately with nothing stored; transient metadata failure still proceeds; live rejected; idempotent across URL variants; completed analysis shared with a second user without a new job; daily quota; enqueue failure → FAILED |
| Access | another user gets 404 on read, status and retry even with the id; retry only for FAILED + retryable codes |
| Pipeline | metadata stored, then a clear `TRANSCRIPT_SOURCE_NOT_CONFIGURED` failure at the transcript step; too-long video fails at the metadata step; transient → queue retry, FAILED on the last attempt; completed analyses are not re-run |
| Queue | 8 concurrent claims on 5 jobs → each claimed exactly once, delayed job not claimed; backoff re-queue then final failure; stale-lock recovery |

### Live run
`next dev` + `npm run worker`, real YouTube oEmbed, real Postgres, Playwright at 1280px and 390px:

| Check | Result |
|---|---|
| Nonexistent video → inline «این ویدیو پیدا نشد», no navigation | Pass |
| Real video → video page; real title, channel and thumbnail from oEmbed | Pass |
| Worker: metadata, then transcript step → FAILED with a clear Persian message; failed step marked red on the stepper | Pass |
| Retry → processing again (progress bar), then the same clear failure | Pass |
| Dashboard card with live status badge | Pass |
| Resubmitting the same video (different URL form) opens the existing page | Pass |
| Another user: status API 404, retry API 404, page shows «ویدیو پیدا نشد» | Pass |
| Malformed id → 404; malformed body → 400; unauthenticated POST → 401 | Pass |
| 390px video page has no horizontal overflow (fixed during testing: the grid column needed `grid-cols-1`) | Pass |
| No console or hydration errors | Pass |

### AI provider (real calls)
`npm run ai:smoke` against FreeModel / `deepseek-v4.1-flash-1017`: the structured overview in Persian validated against the Zod schema in about 5s, and streaming worked.
- **Found and fixed during this run:** FreeModel accepts `response_format: json_schema` but did not enforce it. The first reply had the wrong shape and was correctly rejected by Zod. The adapter now also writes the schema into the prompt.

### Not yet verified
- Data API metadata against the real API (no `YOUTUBE_API_KEY` available; covered by mocked tests).
- Anything involving transcripts or AI analysis in the pipeline (done in Phase 3, see above).


## Phase 1 — 2026-12-09

### Automated (Vitest): `npm test`

| Suite | What it covers | Result |
|---|---|---|
| `src/lib/ai/providers/gemini.test.ts` (removed with the Gemini adapter after Phase 5) | Key sent in a header and never in the URL; JSON Schema in `generationConfig`; Zod validation; thought parts ignored; repair round-trip; `INVALID_OUTPUT` after a failed repair; retry on 429/503 using `RetryInfo`; invalid key → `AUTH`, not retried; safety block → `BLOCKED`; `MAX_TOKENS` → `TRUNCATED`; request timeout → `TIMEOUT`; SSE streaming; role mapping; model-name path-injection guard | Pass |
| `src/lib/ai/index.test.ts` (replaced by `registry.test.ts` after Phase 5) | Adapter chosen by `AI_PROVIDER`; `GEMINI_MODEL` default; not-configured detection | Pass |
| `src/lib/validation/analysis.test.ts` | Every analysis schema converts to a provider JSON Schema; bad timestamps and categories are rejected | Pass |
| `src/lib/youtube/url.test.ts` | watch / youtu.be / shorts / embed / live / mobile / no-scheme; rejects look-alike hosts, bad IDs, `javascript:` | Pass |
| `src/lib/utils/digits.test.ts` | Persian ↔ Latin digits, timestamp formatting | Pass |

All pass with no failures. Every AI test uses a mocked `fetch`; no network.

### Browser (Playwright, against `next dev` + local Postgres 16)
| Check | Result |
|---|---|
| Unauthenticated `/videos` → `/login`, then back to `/videos` after login | Pass |
| Register: client validation, weak password rejected, success → dashboard | Pass |
| Duplicate email rejected with a field error | Pass |
| Wrong password → generic «ایمیل یا رمز عبور اشتباه است.» | Pass |
| Signed-in user visiting `/login` → `/dashboard` | Pass |
| Logout ends the session (protected page redirects again) | Pass |
| `<html lang="fa" dir="rtl">`; body uses Peyda, headings use Rokh; font files load | Pass |
| URL composer: rejects non-YouTube, accepts `youtu.be` | Pass |
| RTL tab keyboard: ArrowLeft selects the next tab | Pass |
| 390px mobile: no horizontal overflow, bottom navigation visible | Pass |
| No console or hydration errors | Pass |

Also run: `npm run typecheck`, `npm run lint` and `npm run build`, all clean.

### Not yet verified
- **A real Gemini call** (moot: the Gemini adapter was removed after Phase 5). No key was available in the development container. Run `npm run ai:smoke` with your key. The endpoint was confirmed reachable (an invalid key returns HTTP 400 as expected).
- Screen-reader pass and contrast audit with tooling (planned for Phase 5).
