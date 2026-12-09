/** fetch with a deadline; network failures and timeouts surface as `FetchFailed`. */
export class FetchFailed extends Error {
  constructor(message: string, readonly timedOut = false, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "FetchFailed";
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const { timeoutMs = 10_000, fetchImpl = fetch, ...rest } = init;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await fetchImpl(url, { ...rest, signal });
  } catch (err) {
    throw new FetchFailed(`${new URL(url).host}: ${(err as Error).message}`, signal.aborted, { cause: err });
  }
}
