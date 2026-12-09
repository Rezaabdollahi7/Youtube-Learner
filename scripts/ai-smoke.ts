/**
 * Manual check that the configured AI provider (AI_PROVIDER) works end-to-end:
 *   npm run ai:smoke
 * Sends one tiny structured request and one streamed request. Reads .env; prints no secrets.
 */
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");

const { getAiProvider } = await import("../src/lib/ai");
const { AiError } = await import("../src/lib/ai/errors");
const { overviewSchema } = await import("../src/lib/validation/analysis");

const transcript = `[00:00] Hi everyone, today we're going to learn how React's useEffect hook works.
[00:07] useEffect lets you synchronize a component with an external system, like a network or a timer.
[00:15] The dependency array tells React when to re-run the effect. Leave it out and it runs after every render.
[00:24] A common pitfall is forgetting the cleanup function, which leads to memory leaks.
[00:31] Rule of thumb: if you can compute it during render, you probably don't need an effect at all.`;

async function main() {
  const provider = getAiProvider();
  console.log(`provider=${provider.id} model=${provider.model}`);

  const t0 = Date.now();
  const { object, usage } = await provider.generateObject({
    schema: overviewSchema,
    name: "video_overview",
    system:
      "You analyse English educational video transcripts for Persian-speaking learners. " +
      "Use only information in the transcript. Write Persian fields in fluent Persian.",
    prompt: `Transcript:\n${transcript}\n\nProduce the video overview.`,
  });
  console.log(`structured ok in ${Date.now() - t0} ms, usage=${JSON.stringify(usage)}`);
  console.log(JSON.stringify(object, null, 2));

  process.stdout.write("stream: ");
  for await (const chunk of provider.streamText({
    system: "Answer in one short Persian sentence.",
    prompt: `Based on this transcript, what is the main pitfall?\n${transcript}`,
  })) {
    process.stdout.write(chunk);
  }
  process.stdout.write("\n");
}

main().catch((err: unknown) => {
  if (err instanceof AiError) console.error(`AiError ${err.code}${err.status ? ` (${err.status})` : ""}: ${err.message}`);
  else console.error(err);
  process.exit(1);
});
