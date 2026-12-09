/**
 * AI provider manager from the terminal (same storage and test suite as Settings → AI providers).
 *
 *   npm run ai:providers -- list
 *   npm run ai:providers -- add --name TokenHarbor --base-url https://tokenharbor.ai/v1 \
 *        --model deepseek-v4.1-flash:free --key-env TOKENHARBOR_API_KEY
 *   echo "$KEY" | npm run ai:providers -- add --name X --base-url … --model … --key-stdin
 *   npm run ai:providers -- enable|disable|remove <name>
 *   npm run ai:providers -- order <first> <second> …        (first = default)
 *   npm run ai:providers -- test <name|env> [--cases persian,chat]
 *   npm run ai:providers -- compare <name|env> <name|env> … [--cases standard|all|a,b] [--repeat 3] [--out reports]
 *
 * Reads .env. Never prints a key. Tests send real requests to the providers.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

if (existsSync(".env")) process.loadEnvFile(".env");

const { prisma } = await import("../src/lib/db/prisma");
const repo = await import("../src/services/ai-providers/repository");
const { runCase, runComparison } = await import("../src/services/ai-providers/runner");
const { summarize } = await import("../src/services/ai-providers/summary");
const { CASE_IDS, STANDARD_CASE_IDS } = await import("../src/services/ai-providers/catalog");
const { TEST_CASES } = await import("../src/services/ai-providers/test-cases");
type CaseId = (typeof CASE_IDS)[number];
type CaseResult = Awaited<ReturnType<typeof runCase>>;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: "string" },
    "base-url": { type: "string" },
    model: { type: "string" },
    "key-env": { type: "string" },
    "key-stdin": { type: "boolean" },
    timeout: { type: "string" },
    structured: { type: "string" },
    attempts: { type: "string" },
    concurrency: { type: "string" },
    disabled: { type: "boolean" },
    cases: { type: "string" },
    repeat: { type: "string" },
    out: { type: "string" },
  },
});
const [command, ...args] = positionals;

const sec = (ms: number | null | undefined) => (ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(1)}s`);
const pct = (r: number) => `${Math.round(r * 100)}%`;

async function readStdin(): Promise<string> {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.trim();
}

async function idFor(name: string): Promise<string> {
  if (name === "env") return "env";
  const row = await prisma.aiProvider.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (!row) throw new Error(`No provider named "${name}" (see: npm run ai:providers -- list)`);
  return row.id;
}

function parseCases(spec: string | undefined): CaseId[] {
  if (!spec || spec === "standard") return STANDARD_CASE_IDS;
  if (spec === "all") return [...CASE_IDS];
  const ids = spec.split(",").map((s) => s.trim());
  for (const id of ids) if (!(CASE_IDS as readonly string[]).includes(id)) throw new Error(`Unknown case "${id}". Cases: ${CASE_IDS.join(", ")}`);
  return ids as CaseId[];
}

function printResult(label: string, r: CaseResult) {
  const extra = [r.firstTokenMs !== undefined && `ttft ${sec(r.firstTokenMs)}`, r.chunks !== undefined && `${r.chunks} chunks`, r.servedModel && `served by ${r.servedModel}`]
    .filter(Boolean)
    .join(", ");
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${label.padEnd(36)} ${sec(r.latencyMs).padStart(7)}  ${extra}`);
  if (r.error) console.log(`      ${r.error.code}: ${r.error.message.slice(0, 300)}`);
  for (const c of r.checks.filter((c) => !c.ok)) console.log(`      ${c.severity === "info" ? "note" : "check failed"}: ${c.label}${c.detail ? ` (${c.detail})` : ""}`);
}

async function main() {
  switch (command) {
    case "list": {
      const [providers, envP] = await Promise.all([repo.listProviders(prisma), repo.envProviderDto(prisma)]);
      if (!providers.length) console.log("(no managed providers)");
      for (const p of providers)
        console.log(
          `${String(p.priority).padStart(2)}. ${p.name} [${p.enabled ? "enabled" : "disabled"}] ${p.baseUrl} model=${p.model} key=${p.keySource}${p.apiKeyEnv ? `:${p.apiKeyEnv}` : ""}${p.keyStatus === "ok" ? "" : ` (${p.keyStatus})`}`,
        );
      console.log(`.env provider: ${envP.baseUrl} model=${envP.model} ${envP.configured ? "" : "(AI_API_KEY not set) "}${envP.active ? "← in use" : ""}`);
      return;
    }
    case "add": {
      const apiKey = values["key-stdin"] ? await readStdin() : undefined;
      const p = await repo.createProvider(prisma, {
        name: values.name,
        baseUrl: values["base-url"],
        model: values.model,
        apiKey,
        apiKeyEnv: values["key-env"],
        enabled: !values.disabled,
        ...(values.timeout && { timeoutMs: Number(values.timeout) * 1000 }),
        ...(values.structured && { structuredOutput: values.structured }),
        ...(values.attempts && { maxAttempts: Number(values.attempts) }),
        ...(values.concurrency && { maxConcurrent: Number(values.concurrency) }),
      });
      console.log(`added ${p.name} (priority ${p.priority}, key ${p.keySource}, ${p.keyStatus})`);
      return;
    }
    case "enable":
    case "disable":
      await repo.updateProvider(prisma, await idFor(args[0] ?? ""), { enabled: command === "enable" });
      console.log(`${args[0]}: ${command}d`);
      return;
    case "remove":
      await repo.deleteProvider(prisma, await idFor(args[0] ?? ""));
      console.log(`${args[0]}: removed`);
      return;
    case "order": {
      const list = await repo.reorderProviders(prisma, { ids: await Promise.all(args.map(idFor)) });
      console.log(list.map((p) => p.name).join(" → "));
      return;
    }
    case "test": {
      const spec = await repo.specFor(prisma, await idFor(args[0] ?? ""));
      console.log(`${spec.name}: ${spec.baseUrl} model=${spec.model}`);
      for (const id of parseCases(values.cases)) printResult(TEST_CASES.find((c) => c.id === id)!.label, await runCase(spec, id, { db: prisma }));
      return;
    }
    case "compare": {
      if (!args.length) throw new Error("Name at least one provider (or env)");
      const specs = await Promise.all(args.map(async (n) => repo.specFor(prisma, await idFor(n))));
      const cases = parseCases(values.cases);
      const repeat = Math.min(Math.max(Number(values.repeat ?? 1), 1), 20);
      const rows: { providerKey: string; providerName: string; model: string; run: number; result: CaseResult }[] = [];
      const started = new Date();
      console.log(`comparing ${specs.map((s) => s.name).join(", ")} on ${cases.length} cases × ${repeat}`);
      await runComparison(specs, cases, repeat, (e) => {
        rows.push(e);
        printResult(`${e.providerName} · ${e.result.caseId} #${e.run}`, e.result);
      }, { db: prisma });

      const summary = summarize(rows);
      const md = [
        `# AI provider comparison — ${started.toISOString()}`,
        "",
        `Cases: ${cases.join(", ")} · repeat: ${repeat}`,
        "",
        "| Provider | Model | Passed | Success | Avg | Min | Max | Avg first token |",
        "|---|---|---|---|---|---|---|---|",
        ...summary.map((s) => `| ${s.providerName} | ${s.model} | ${s.passed}/${s.runs} | ${pct(s.successRate)} | ${sec(s.latency.avg)} | ${sec(s.latency.min)} | ${sec(s.latency.max)} | ${sec(s.firstTokenMs.avg)} |`),
        "",
        "## By case",
        "",
        `| Case | ${summary.map((s) => s.providerName).join(" | ")} |`,
        `|---|${summary.map(() => "---").join("|")}|`,
        ...cases.map((c) => `| ${c} | ${summary.map((s) => { const b = s.byCase[c]; return b ? `${b.passed}/${b.runs} (avg ${sec(b.latency.avg)})` : "—"; }).join(" | ")} |`),
        "",
        "## Failures",
        "",
        ...summary.flatMap((s) => s.errors.map((e) => `- **${s.providerName}** · ${e.caseId} · ${e.count}× \`${e.code}\`: ${e.message.replace(/\s+/g, " ").slice(0, 400)}`)),
        "",
      ].join("\n");
      console.log(`\n${md}`);
      if (values.out) {
        mkdirSync(values.out, { recursive: true });
        const base = path.join(values.out, `ai-compare-${started.toISOString().replace(/[:.]/g, "-")}`);
        writeFileSync(`${base}.md`, md);
        writeFileSync(`${base}.json`, JSON.stringify({ started, cases, repeat, summary, results: rows }, null, 2));
        console.log(`report: ${base}.md / .json`);
      }
      return;
    }
    default:
      console.log("usage: npm run ai:providers -- list | add | enable | disable | remove | order | test | compare  (see scripts/ai-providers.ts)");
      process.exitCode = command ? 1 : 0;
  }
}

main()
  .catch((err: unknown) => {
    const e = err as { code?: string; issues?: string[]; message?: string };
    console.error(`error: ${e.code ?? ""} ${e.message ?? String(err)}${e.issues?.length ? `\n  ${e.issues.join("\n  ")}` : ""}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
