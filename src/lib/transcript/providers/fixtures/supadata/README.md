# Supadata response fixtures

Mock responses for `GET /v1/transcript` and `GET /v1/transcript/{jobId}`, shaped exactly as the
official OpenAPI spec (docs.supadata.ai, API v1.3.0, inspected 2026-12-09) documents them:

- Transcript: `{ content: [{ text, offset (ms), duration (ms), lang }], lang, availableLangs }` — HTTP 200
- Async job: `{ jobId }` — HTTP 202; job result `{ status: queued|active|completed|failed, error, content?, lang?, availableLangs? }`
- Errors: `{ error: <code>, message, details, documentationUrl, upgradeUrl? }` with the documented statuses
  (206 transcript-unavailable, 401, 402, 403, 404, 429 limit-exceeded, 500).

`transcript-en.json` is an **original, synthetic lesson written for testing** ("three habits for learning
faster"). It is not the transcript of any real video. When the app runs with
`TRANSCRIPT_PROVIDER=supadata-mock`, every video gets this transcript and the UI marks the analysis as mock data.

**Not yet verified against the live API** (no key available): field presence on real responses,
`lang` values on auto-generated captions, the exact polling cadence the service expects.
