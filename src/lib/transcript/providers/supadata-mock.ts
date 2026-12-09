import type { SupadataConfig } from "./supadata";
import jobActive from "./fixtures/supadata/job-active.json";
import jobCompleted from "./fixtures/supadata/job-completed.json";
import jobId from "./fixtures/supadata/job-id.json";
import jobQueued from "./fixtures/supadata/job-queued.json";
import errInternal from "./fixtures/supadata/error-internal.json";
import errQuota from "./fixtures/supadata/error-limit-exceeded-quota.json";
import errRate from "./fixtures/supadata/error-limit-exceeded-rate.json";
import errUnavailable from "./fixtures/supadata/error-transcript-unavailable.json";
import transcriptEn from "./fixtures/supadata/transcript-en.json";
import transcriptFa from "./fixtures/supadata/transcript-fa.json";

export type SupadataMockScenario =
  | "transcript"
  | "async"
  | "unavailable"
  | "rate-limit"
  | "quota"
  | "non-english"
  | "server-error"
  | "invalid";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * A `fetch` stand-in that answers like the Supadata API, from the documented-shape fixtures.
 * Used for development without a key (TRANSCRIPT_PROVIDER=supadata-mock) and in tests.
 * It never touches the network.
 */
export function createSupadataMockFetch(scenario: SupadataMockScenario): typeof fetch {
  let polls = 0;
  return async (input) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (/\/transcript\/[^/]+$/.test(url.pathname)) {
      polls += 1;
      return json(polls === 1 ? jobQueued : polls === 2 ? jobActive : jobCompleted);
    }
    switch (scenario) {
      case "transcript":
        return json(transcriptEn);
      case "async":
        return json(jobId, 202);
      case "unavailable":
        return json(errUnavailable, 206);
      case "rate-limit":
        return json(errRate, 429);
      case "quota":
        return json(errQuota, 429);
      case "non-english":
        return json(transcriptFa);
      case "server-error":
        return json(errInternal, 500);
      case "invalid":
        return new Response("<html>Bad gateway</html>", { status: 200, headers: { "content-type": "text/html" } });
    }
  };
}

/** Config overrides for the mock: fast polling, a label that marks stored data as mock. */
export function supadataMockConfig(scenario: SupadataMockScenario): Partial<SupadataConfig> {
  return { apiKey: "mock", fetch: createSupadataMockFetch(scenario), pollIntervalMs: 500, sourceLabel: "supadata-mock" };
}
