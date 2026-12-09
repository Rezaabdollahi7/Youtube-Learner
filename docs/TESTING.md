# Testing report

Updated at the end of each phase. "Pass" means it was actually run, not just written.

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
