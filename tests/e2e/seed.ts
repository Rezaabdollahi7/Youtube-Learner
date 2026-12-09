import { hash } from "@node-rs/argon2";
import type { PrismaClient } from "@prisma/client";
import { OWNER } from "./env";

/** Fixed YouTube ids of the seeded videos (11 characters, never played for real). */
export const VIDEOS = {
  completed: "e2eLessonAA",
  failed: "e2eFailedBB",
  pending: "e2eQueuedCC",
} as const;

const SEGMENT_MS = 6_000;
const LINES = [
  "Hi everyone, today we are going to talk about how memory actually works.",
  "Most students reread their notes, and it turns out that is not very effective.",
  "Rereading feels productive because the material looks familiar.",
  "But familiarity is not the same thing as being able to recall it.",
  "So what should you do instead? The answer is retrieval practice.",
  "Retrieval practice means you close the book and try to remember.",
  "Every time you pull information out of memory, the memory gets stronger.",
  "Researchers call this the testing effect, and it is very robust.",
  "Flashcards work well, as long as you answer before flipping the card.",
  "A good rule of thumb is to test yourself before you feel ready.",
  "Now let's talk about why cramming the night before an exam fails.",
  "When you cram, you can hold the material for a day or two.",
  "Then the forgetting curve takes over and most of it is gone.",
  "Hermann Ebbinghaus measured this curve more than a century ago.",
  "He found that we forget most new information within days.",
  "The fix is to spread your reviews out over time.",
  "That is called spaced repetition, and apps can schedule it for you.",
  "Each review comes a little later than the one before.",
  "It feels harder, and that difficulty is exactly what makes it work.",
  "Psychologists call these desirable difficulties.",
  "Let me give you an example from a biology class.",
  "One group reread the chapter three times before the test.",
  "Another group read it once and then practised recalling it.",
  "A week later, the recall group remembered far more.",
  "The difference was large, and it showed up again and again.",
  "Now, sleep matters more than most people think.",
  "During sleep the brain goes through memory consolidation.",
  "Consolidation turns fragile new memories into stable ones.",
  "Pulling an all-nighter skips that step entirely.",
  "Exercise helps too, mostly by improving attention and mood.",
  "And please, put your phone in another room while you study.",
  "Every notification breaks your focus for several minutes.",
  "Multitasking is really just switching, and switching is expensive.",
  "So let's put it all together into a simple weekly plan.",
  "Study a topic, then test yourself on it the next day.",
  "Review it again after three days, and again after a week.",
  "Mix different kinds of problems instead of doing one type at a time.",
  "Sleep well, move your body, and protect your attention.",
  "Try this for the next two weeks and see what happens.",
  "Thanks for watching, and good luck with your studying.",
];

export const SEGMENTS = LINES.map((text, index) => ({ index, startMs: index * SEGMENT_MS, endMs: (index + 1) * SEGMENT_MS, text }));
export const DURATION_MS = LINES.length * SEGMENT_MS; // 4:00

export const CHAPTERS = [
  {
    index: 0,
    startMs: 0,
    endMs: 60_000,
    titleEn: "Why rereading fails",
    titleFa: "چرا دوباره‌خوانی جواب نمی‌دهد",
    explanationFa: "مدرس توضیح می‌دهد که آشنا به نظر رسیدن مطلب با توانایی به یاد آوردن آن فرق دارد.",
    keyPoints: ["دوباره‌خوانی حس پیشرفت می‌دهد اما اثر کمی دارد.", "به یاد آوردن فعال حافظه را تقویت می‌کند."],
  },
  {
    index: 1,
    startMs: 60_000,
    endMs: 150_000,
    titleEn: "Cramming and the forgetting curve",
    titleFa: "شب‌امتحانی خواندن و منحنی فراموشی",
    explanationFa: "منحنی فراموشی ابینگهاوس نشان می‌دهد چرا مرور فاصله‌دار از شب‌امتحانی خواندن بهتر است.",
    keyPoints: ["بیشتر اطلاعات تازه در چند روز فراموش می‌شود.", "مرورها را در طول زمان پخش کنید."],
  },
  {
    index: 2,
    startMs: 150_000,
    endMs: DURATION_MS,
    titleEn: "Sleep, attention and a weekly plan",
    titleFa: "خواب، تمرکز و برنامهٔ هفتگی",
    explanationFa: "نقش خواب در تثبیت حافظه، هزینهٔ چندکاری و یک برنامهٔ مطالعهٔ هفتگی ساده.",
    keyPoints: ["خواب حافظه را تثبیت می‌کند.", "گوشی را هنگام مطالعه دور بگذارید."],
  },
];

export const VOCABULARY = [
  { term: "retrieval practice", category: "TECHNICAL", difficulty: "INTERMEDIATE", occurrenceMs: 24_000, meaningFa: "تمرین بازیابی" },
  { term: "it turns out", category: "EXPRESSION", difficulty: "BEGINNER", occurrenceMs: 6_000, meaningFa: "معلوم می‌شود که" },
  { term: "rule of thumb", category: "IDIOM", difficulty: "INTERMEDIATE", occurrenceMs: 54_000, meaningFa: "قاعدهٔ سرانگشتی" },
  { term: "cramming", category: "VOCABULARY", difficulty: "INTERMEDIATE", occurrenceMs: 60_000, meaningFa: "شب‌امتحانی خواندن" },
  { term: "consolidation", category: "TECHNICAL", difficulty: "ADVANCED", occurrenceMs: 156_000, meaningFa: "تثبیت (حافظه)" },
] as const;

/** Empties the E2E database and creates the owner with one completed, one failed and one queued video. */
export async function seed(db: PrismaClient) {
  await db.$executeRawUnsafe(
    'TRUNCATE "AiCallLog","AiProvider","Job","ChatMessage","ChatConversation","VideoNote","VocabularyItem","VideoChapter","TranscriptSegment","VideoAnalysis","UserVideo","Video","User" CASCADE',
  );
  const owner = await db.user.create({
    data: { email: OWNER.email, name: OWNER.name, passwordHash: await hash(OWNER.password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 }) },
  });

  await db.video.create({
    data: {
      youtubeId: VIDEOS.completed,
      title: "How to Learn Anything Faster",
      channelTitle: "Study Lab",
      durationSec: DURATION_MS / 1000,
      language: "en",
      transcriptSource: "upload:srt",
      users: { create: { userId: owner.id } },
      segments: { create: SEGMENTS },
      chapters: { create: CHAPTERS },
      vocabulary: {
        create: VOCABULARY.map((v) => ({
          ...v,
          definitionEn: `Definition of ${v.term}.`,
          exampleEn: `An example sentence with ${v.term}.`,
          contextFa: `مدرس «${v.term}» را در این بخش به کار می‌برد.`,
        })),
      },
      analysis: {
        create: {
          status: "COMPLETED",
          progress: 100,
          model: "e2e-fixture",
          promptVersion: "analysis-v1.2",
          completedAt: new Date(),
          overview: {
            titleFa: "چگونه هر چیزی را سریع‌تر یاد بگیریم",
            descriptionFa: "این ویدیو روش‌های علمی مطالعه را مرور می‌کند: تمرین بازیابی، مرور فاصله‌دار و نقش خواب.",
            mainTopicFa: "علم یادگیری",
            objectiveFa: "پس از تماشا می‌توانید یک برنامهٔ مطالعهٔ مؤثر بچینید.",
            level: "INTERMEDIATE",
            learningValue: { score: 4, reasonFa: "نکته‌ها عملی و پشتوانهٔ پژوهشی دارند." },
          },
          summary: {
            mainIdeas: [
              { textFa: "دوباره‌خوانی آشنایی می‌سازد، نه یادگیری.", startMs: 12_000 },
              { textFa: "تمرین بازیابی حافظه را تقویت می‌کند.", startMs: 24_000 },
              { textFa: "مرور فاصله‌دار جلوی فراموشی را می‌گیرد.", startMs: 90_000 },
            ],
            concepts: [{ termEn: "Forgetting curve", explanationFa: "نمودار کاهش حافظه در طول زمان.", startMs: 72_000 }],
            examples: [{ textFa: "آزمایش کلاس زیست‌شناسی با دو گروه.", startMs: 120_000 }],
            conclusionFa: "کمتر بخوانید، بیشتر به یاد بیاورید و مرورها را پخش کنید.",
          },
          keyTakeaways: [
            { textFa: "قبل از اینکه احساس آمادگی کنید از خودتان امتحان بگیرید.", startMs: 54_000 },
            { textFa: "هنگام مطالعه گوشی را در اتاق دیگری بگذارید.", startMs: 180_000 },
          ],
        },
      },
    },
  });

  await db.video.create({
    data: {
      youtubeId: VIDEOS.failed,
      title: "A video without captions",
      users: { create: { userId: owner.id } },
      analysis: { create: { status: "FAILED", failedStep: "EXTRACTING_TRANSCRIPT", errorCode: "NO_TRANSCRIPT", completedAt: new Date() } },
    },
  });

  await db.video.create({
    data: {
      youtubeId: VIDEOS.pending,
      title: "A video waiting in the queue",
      users: { create: { userId: owner.id } },
      analysis: { create: { status: "PENDING" } },
    },
  });
}
