# YouTube Learner — Product

> **Understand → Learn → Improve English**

## 1. Problem

Persian speakers who want to learn from English educational videos run into a language barrier. Auto-translated subtitles lose meaning. Generic summarizers flatten the content and teach no English. Learners end up either skipping good material or watching it without understanding it.

## 2. Product

YouTube Learner turns one English YouTube video into a Persian-first learning workspace:

| Layer | What the user gets |
|---|---|
| Understand | Persian overview, a structured summary, and a timeline of chapters you can click to jump to that point in the video |
| Learn | Key takeaways, personal notes, and an AI tutor that answers from the transcript and cites timestamps |
| Improve English | Selected vocabulary, idioms, expressions and technical terms, each with its Persian meaning, a simple English definition, an example and the timestamp where it is used |

It is a **personal learning assistant**, not a summarizer. Every AI output is grounded in the transcript and points back to a timestamp in the video.

## 3. Target user (MVP)

**This is a personal tool with a single user: the owner.** It is not a public SaaS product. Login stays (it already works and protects the deployed app), but there is no investment in multi-user features: no moderation, sharing, roles or per-user privacy mechanisms beyond what already exists. Uploaded subtitles are the owner's own input and are trusted. Priorities: learning from English videos, high-quality Persian explanations, accurate chapters and timestamps, useful vocabulary, the interactive transcript, grounded chat, and a fast, clean study experience.

The learner profile the design targets:

- A Persian-speaking adult learner (student, developer, professional) who reads English at roughly B1–B2.
- They watch 5–30 minute educational videos (tech, science, business, self-development).
- They study on a laptop and often continue on a phone.

## 4. MVP scope

### In scope
1. **Auth**: register, log in, log out, protected routes. Each user sees only their own data. Registration is open only until the owner account exists (`ALLOW_REGISTRATION` overrides this); the password is reset on the server with `npm run user:password`.
2. **Dashboard**: a welcome section, a YouTube URL field with an analyze button (the main action, shown above the fold), recent analyses with live status, and quick links back to them.
3. **Add video**: accepts `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/` and `m.`/`www.` variants. It validates the URL, extracts the video ID, fetches metadata, checks for a transcript, creates a record and enqueues the analysis.
4. **Analysis engine**: overview, comprehensive summary, timeline, vocabulary (4 categories) and key takeaways. The output is structured JSON validated with Zod.
5. **Learning workspace**: YouTube player plus five tabs (Overview, Timeline, Vocabulary, Transcript, Notes) and an AI chat panel. Timestamps everywhere jump the player to that point.
6. **States**: every async surface has loading (skeleton), empty, error and success states.

### Out of scope (architecture stays open for them)
Payments, spaced repetition, speaking or pronunciation scoring, playlists, visual frame analysis, advanced analytics, social features, recommendations and native apps.

## 5. Key user flows

**First analysis**
1. Sign up → land on an empty dashboard whose hero is the URL field. The copy reads «لینک ویدیوی یوتیوب را اینجا بگذارید».
2. Paste a URL → it is validated inline as the user types, and a thumbnail preview appears once metadata resolves.
3. Press «تحلیل کن» → a card appears in *Recent* with a stepper: دریافت اطلاعات → استخراج زیرنویس → تحلیل → آماده.
4. The user may leave. Status is polled on the dashboard and on the video page.
5. When the analysis is done, the card links to the workspace.

**Studying**
Overview → skim the timeline → click a chapter → the video seeks → open Vocabulary and filter by category or difficulty → ask the chat «مدرس در دقیقه ۱۵ چه کاری انجام داد؟» → the answer cites `15:02` → click it to seek → save a note.

## 6. Error handling (user-facing copy is in Persian)

| Case | Detection | UX |
|---|---|---|
| Invalid URL | client and server Zod | inline field error, submit disabled |
| Private / deleted / unavailable | oEmbed 401/404, player response status | card shows FAILED with reason, retry hidden |
| No captions | transcript provider returns none | FAILED with reason `NO_TRANSCRIPT`; explains that the video has no subtitles; STT is listed as a future option |
| Non-English captions only | language check | MVP rejects with a clear message |
| Too long (> 2 h in MVP) | duration from metadata | reject before analysis (cost guard) |
| AI failure | retries exhausted / schema invalid | FAILED, with a «تلاش دوباره» button |
| Duplicate submission | same user + videoId | reuse the existing analysis and navigate to it |

## 7. Product decisions

- **Analysis is cached per video, not per user.** Transcript and AI analysis depend only on the video, so they are stored once and shared. Notes, chats and history are per user. This cuts AI cost a lot and has no privacy impact, since the analysis contains only public video content.
- **Vocabulary is curated**: about 20–40 items per video, prioritised by usefulness and difficulty. Basic words are excluded.
- **The chat states its source.** Each answer separates «در ویدیو» (content grounded in the video, with timestamps) from «دانش عمومی» (general knowledge).
- **Digits**: Persian digits in Persian prose. Timestamps stay as Latin LTR `mm:ss`, because learners copy and compare them with the YouTube player.

## 8. Success metrics (for later instrumentation)
- % of submitted videos that reach COMPLETED
- Time-to-analysis p50/p90
- Workspace sessions with ≥ 1 seek or ≥ 1 chat question
- Return visits to a completed analysis
