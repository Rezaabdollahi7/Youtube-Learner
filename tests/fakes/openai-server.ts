import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeOpenAIOptions {
  /** Text the model "answers" for a request (non-streamed answers are streamed too: SSE). */
  answer?: (body: { model: string; messages: { role: string; content: string }[] }) => string;
  models?: string[];
  /** Respond with this status and body instead (e.g. 401 echoing the key, 429). */
  fail?: { status: number; body: string } | ((auth: string) => { status: number; body: string } | null);
}

/**
 * A minimal OpenAI-compatible endpoint on localhost for tests: GET /v1/models and
 * POST /v1/chat/completions (SSE). Records the requests it saw.
 */
export async function startFakeOpenAI(opts: FakeOpenAIOptions = {}) {
  const requests: { path: string; auth: string; body: unknown }[] = [];
  const read = async (req: IncomingMessage) => {
    let data = "";
    for await (const c of req) data += c;
    return data ? (JSON.parse(data) as unknown) : null;
  };
  const server: Server = createServer(async (req, res) => {
    const auth = req.headers.authorization ?? "";
    const body = await read(req);
    requests.push({ path: req.url ?? "", auth, body });
    const fail = typeof opts.fail === "function" ? opts.fail(auth) : opts.fail;
    if (fail) {
      res.writeHead(fail.status, { "content-type": "application/json" }).end(fail.body);
      return;
    }
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: (opts.models ?? ["test-model"]).map((id) => ({ id })) }));
      return;
    }
    const b = body as { model: string; messages: { role: string; content: string }[] };
    const text = opts.answer?.(b) ?? "OK";
    res.writeHead(200, { "content-type": "text/event-stream" });
    const parts = text.match(/[\s\S]{1,8}/g) ?? [""];
    for (const p of parts) res.write(`data: ${JSON.stringify({ model: b.model, choices: [{ delta: { content: p } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ model: b.model, choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}/v1`, requests, close: () => new Promise<void>((r) => server.close(() => r())) };
}
