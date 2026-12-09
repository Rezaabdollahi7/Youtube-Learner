# AI providers

All AI work (video analysis and the chat tutor) goes through one interface, `AiProvider`. Behind it sits a **chain of OpenAI-compatible providers** that you manage in the app. Any endpoint that implements `POST {baseUrl}/chat/completions` (with streaming) can be added without changing code.

- Manage providers at **هوش مصنوعی** in the menu (`/settings/ai`). Only the owner (the first account) can open it.
- Or use the terminal: `npm run ai:providers -- …`.
- Measured results and the recommendation are in [`PROVIDER-COMPARISON.md`](PROVIDER-COMPARISON.md).

## How the app picks a provider

1. **Enabled providers from the manager, in priority order.** The first one is the *default*. Change the order with the arrows or «پیش‌فرض کن»; it takes effect on the next request. No restart is needed.
2. **The .env provider** (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`). It is used only while no managed provider is enabled and usable, so a fresh install works before anything is configured. The two sources are never mixed.

### What happens when a provider fails

- **Retries first.** Each provider first retries on its own: rate limit (429), timeout, 5xx, dropped stream, empty reply. «تلاش برای هر درخواست» sets how many attempts (default 3; the .env provider uses 4). Waits are about 3 s, 12 s and 30 s, and honour `Retry-After`.
- **Then fallback.** If every attempt fails, the request goes to the next provider. Any provider error counts: a bad key, an unknown model or invalid JSON can be specific to one provider.
- **No duplicate requests.** A request never runs on two providers at once, so each request costs at most one successful completion.
- **Chat streams.** A chat answer falls back only before its first word reaches you. After that, an error ends the answer, so you never see two answers spliced together.
- **Cooldown.** A provider that failed because of a rate limit, timeout, outage or bad key is skipped for 60 seconds while others are available. It is still tried last if all the others fail.
- **Long analyses resume.** Every successful structured call of an analysis (overview, notes for each part, chapters, vocabulary) is remembered by the worker. If an attempt fails and the job retries (automatically up to 3 times, or with «تلاش دوباره»), only the failed calls run again. They may run on another provider: the cache does not depend on the provider.
- **Model tracking.** The analysis records which provider and model answered, e.g. `TokenHarbor/deepseek-v4.1-flash:free, 100MillionSeek/deepseek-v4.1-flash-free` when both were needed.

## Adding a provider

### In the app

1. Open `/settings/ai` → «افزودن ارائه‌دهنده».
2. Pick a preset (TokenHarbor, 100MillionSeek, FreeModel) or fill in the fields:
   - **نام**: any label.
   - **آدرس پایه**: e.g. `https://api.example.com/v1`. A pasted `…/v1/chat/completions` is trimmed. Only http(s); credentials or query strings in the URL are refused.
   - **نام مدل**: exactly as the provider names it.
   - **کلید API**: see below.
   - **تنظیمات پیشرفته**:
     - request timeout (default 120 s);
     - structured output (`json_schema`, or `json_object` for endpoints that reject schemas; the app also switches automatically);
     - concurrent requests (default 3);
     - attempts per request (default 3).
3. Run «آزمون» on it before enabling it for real work.

### From the terminal

```bash
npm run ai:providers -- add --name TokenHarbor --base-url https://tokenharbor.ai/v1 --model deepseek-v4.1-flash:free --key-env TOKENHARBOR_API_KEY
```

```bash
npm run ai:providers -- add --name 100MillionSeek --base-url https://100milionseek.top/v1 --model deepseek-v4.1-flash-free --key-env HMS_API_KEY
```

Other commands:

| Command | What it does |
|---|---|
| `list` | Providers, order, key source and status |
| `enable <name>` · `disable <name>` | In or out of the chain |
| `order <first> <second> …` | Priority order; the first is the default |
| `remove <name>` | Delete |
| `test <name\|env> [--cases persian,chat]` | Run test cases |
| `compare <a> <b> … [--cases standard\|all\|a,b] [--repeat 3] [--out reports]` | Compare; writes `.md` and `.json` reports |

Add `--disabled` to `add` to keep a new provider out of the chain until you have tested it. Optional flags: `--timeout <seconds>`, `--structured json_object`, `--attempts <n>`, `--concurrency <n>`.

## API keys

Two ways to give a provider its key. Either way the key is never returned to the browser, never put in a URL and never logged.

| | Saved in the app | Read from `.env` |
|---|---|---|
| How | Type it into «کلید» (or pipe it to `--key-stdin`) | Put `NAME_API_KEY="…"` in `.env` and enter the variable name |
| Stored | Encrypted in the database: AES-256-GCM, key derived from `AI_KEYS_SECRET` (or `AUTH_SECRET`) | In `.env` only; the database holds the variable name |
| Change it | Type a new one; leaving the field empty keeps the old one | Edit `.env`, restart the web app and the worker |
| Good for | Trying providers quickly | Keeping all secrets in one place / a host's secret store |

Rules that protect keys:

- **New address, new key.** A saved key is only sent to the address it was saved for. Changing a provider's base URL requires entering the key (or variable name) again.
- **Allowed variable names.** A key variable must end in `_API_KEY`. `SUPADATA_API_KEY` and `YOUTUBE_API_KEY` are refused, so a provider can never be pointed at the app's other secrets.
- **Scrubbing.** Some gateways echo the key back in error messages. The app removes it from errors, test output and the call log.
- **Changing the encryption secret.** If `AI_KEYS_SECRET` (or `AUTH_SECRET`, when the first is empty) changes, saved keys become unreadable. The manager shows «کلید ذخیره‌شده رمزگشایی نمی‌شود»: enter them again.

## Testing providers

Every test uses fixed, harmless prompts and a made-up three-minute lesson ("why leaves change colour"). No user data is ever sent. Tests run **without retries and without fallback**, so you see exactly how the provider behaves; real use is more forgiving.

| Case | What it checks |
|---|---|
| اتصال و فهرست مدل‌ها | `GET /models` answers, the key is accepted, the model is advertised (informational) |
| پرسش سادهٔ انگلیسی | Short correct English answer ("why is the sky blue" mentions scattering); which model the endpoint says answered |
| پرسش فارسی | ≥ 80% Persian letters, no stray characters from other scripts, uses the half-space (ZWNJ, informational) |
| پاسخ طولانی | ~900-word guide: ≥ 600 words, all sections, reaches the conclusion, ends with a full sentence (not cut off) |
| پاسخ جریانی | Arrives in ≥ 3 chunks (real streaming), completes; time to first chunk |
| تحلیل شبیه‌سازی‌شده | The app's real analysis code: three structured JSON calls validated against the real schemas (with repair), ≥ 2 chapters, ≥ 4 vocabulary items found in the transcript, Persian fields in Persian |
| گفت‌وگوی شبیه‌سازی‌شده | The real tutor prompt with a follow-up question: Persian answer, ≥ 1 valid `[m:ss]` citation, grounded in the lesson |
| رد کردن مدل ناموجود | A made-up model name must be rejected with a client error. If it is answered, the provider silently substitutes models, and you cannot be sure you get the model you configured |
| مدیریت مهلت زمانی | A long request with a 2 s deadline ends as `TIMEOUT` within 3 s |

**In the app:**

1. On a provider card, press «آزمون», choose cases and «اجرای آزمون‌ها». Each result shows pass/fail, times, every check, the error and the returned text.
2. To compare, use «مقایسهٔ ارائه‌دهندگان»: tick providers and cases, choose a repeat count (1–5) and press «شروع مقایسه». Results stream in. The table shows:
   - success rate;
   - average, minimum and maximum response time, over successful runs only;
   - time to first chunk;
   - a matrix of cases by provider;
   - grouped error messages.

One success proves little: compare with a repeat of 3 or more.

**From the terminal:**

```bash
npm run ai:providers -- compare TokenHarbor 100MillionSeek env --cases all --repeat 3 --out reports
```

**By hand with curl** (replace the variable; never paste a key into chat or a shared file):

```bash
curl -sS https://tokenharbor.ai/v1/chat/completions -H "Authorization: Bearer $TOKENHARBOR_API_KEY" -H "Content-Type: application/json" -d '{"model":"deepseek-v4.1-flash:free","messages":[{"role":"user","content":"Say hello in Persian."}]}'
```

```bash
curl -sSN https://100milionseek.top/v1/chat/completions -H "Authorization: Bearer $HMS_API_KEY" -H "Content-Type: application/json" -d '{"model":"deepseek-v4.1-flash-free","stream":true,"messages":[{"role":"user","content":"Say hello in Persian."}]}'
```

`npm run ai:smoke` checks the whole chain exactly as the app uses it.

## Reliability stats

Each provider card shows the last 7 days:

- **App use:** every HTTP attempt made by analyses and chats, retries included. A retried 429 counts as a failure here, even when the request succeeded in the end.
- **Tests:** one row per test case run.
- **Recent errors:** the latest five, with the call they belonged to (e.g. `video_vocabulary`, `chat`).

Rows older than 30 days are deleted automatically (`AiCallLog` table). They contain no prompts or answers: only timing, status and a redacted, truncated error message.
