# Testing report

Updated at the end of each phase. "Pass" means it was actually run, not just written.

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
- Anything involving transcripts or AI analysis in the pipeline (Phase 3).


## Phase 1 — 2026-12-09

### Automated (Vitest): `npm test`

| Suite | What it covers | Result |
|---|---|---|
| `src/lib/ai/providers/gemini.test.ts` | Key sent in a header and never in the URL; JSON Schema in `generationConfig`; Zod validation; thought parts ignored; repair round-trip; `INVALID_OUTPUT` after a failed repair; retry on 429/503 using `RetryInfo`; invalid key → `AUTH`, not retried; safety block → `BLOCKED`; `MAX_TOKENS` → `TRUNCATED`; request timeout → `TIMEOUT`; SSE streaming; role mapping; model-name path-injection guard | Pass |
| `src/lib/ai/index.test.ts` | Adapter chosen by `AI_PROVIDER`; `GEMINI_MODEL` default; not-configured detection | Pass |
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
- **A real Gemini call.** No key was available in the development container. Run `npm run ai:smoke` with your key. The endpoint was confirmed reachable (an invalid key returns HTTP 400 as expected).
- Screen-reader pass and contrast audit with tooling (planned for Phase 5).
