# AI provider comparison

Status: **in progress.** The FreeModel baseline below has been measured. TokenHarbor and 100MillionSeek are registered in the manager (disabled) but **not yet tested**: the development sandbox's network did not allow their hosts when this was written. No result is claimed for them until they have actually been run.

Method: the built-in suite ([`AI-PROVIDERS.md`](AI-PROVIDERS.md#testing-providers)), identical harmless prompts for every provider, **no retries and no fallback**, so each failure is visible. Real use retries and falls back, so it succeeds far more often than these raw numbers.

## FreeModel (`deepseek-v4.1-flash-1017`) — baseline, 2026-12-09

`npm run ai:providers -- compare env --cases all --repeat 3`

| Case | Passed | Avg time (successful runs) |
|---|---|---|
| Connectivity and model list | 3/3 | 0.6 s |
| Simple English question | 1/3 | 2.6 s |
| Persian question | 1/3 | 3.5 s |
| Long-form response | 1/3 | 19.1 s |
| Streaming response | 1/3 | 2.1 s (first chunk 1.8 s) |
| Simulated video analysis | 0/3 | — |
| Simulated learning chat | 0/3 | — |
| Unknown model rejected | 0/3 | — |
| Timeout handling | 0/3 | — |
| **Total** | **7/27 (26%)** | 4.2 s (min 0.3 s, max 19.1 s) |

Almost every failure was an immediate HTTP 429: "The model engine is temporarily operating at peak capacity due to high demand". The unknown-model and timeout probes could not be judged, because the 429 arrived before the model name or the deadline mattered. When FreeModel did answer, the answers passed every check. Earlier phases' real analyses also succeeded, but only thanks to retries.

## TokenHarbor and 100MillionSeek

Not yet measured.
