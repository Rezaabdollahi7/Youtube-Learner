"use client";

import { ArrowDown, ArrowUp, FlaskConical, Import, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/state";
import type { AiProviderDto } from "@/services/ai-providers/repository";
import type { ProviderStats, SourceStats } from "@/services/ai-providers/stats";
import { api, errorText, type ManagerData } from "./api";
import { ComparePanel } from "./compare-panel";
import { num, percent, seconds } from "./format";
import { ProviderForm } from "./provider-form";
import { TestPanel } from "./test-panel";

const KEY_STATUS_FA: Record<AiProviderDto["keyStatus"], string> = {
  ok: "",
  missing: "کلیدی تعریف نشده است.",
  unreadable: "کلید ذخیره‌شده رمزگشایی نمی‌شود (AUTH_SECRET یا AI_KEYS_SECRET تغییر کرده؟). کلید را دوباره وارد کنید.",
  "env-unset": "متغیر محیطی کلید روی سرور تنظیم نشده است.",
};

const SKIP_REASON_FA: Record<string, string> = {
  missing: "بدون کلید",
  unreadable: "کلید رمزگشایی نمی‌شود",
  "env-unset": "متغیر محیطی تنظیم نشده",
};

export function AiProviderManager({ initial }: { initial: ManagerData }) {
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    try {
      setData(await api<ManagerData>(""));
    } catch (err) {
      setError(errorText(err));
    }
  };

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const ids = data.providers.map((p) => p.id);
  const move = (id: string, by: number) => {
    const i = ids.indexOf(id);
    const next = [...ids];
    next.splice(i, 1);
    next.splice(Math.max(0, Math.min(ids.length - 1, i + by)), 0, id);
    return act(`order-${id}`, () => api("/order", { method: "POST", body: { ids: next } }));
  };
  const makeDefault = (id: string) => act(`order-${id}`, () => api("/order", { method: "POST", body: { ids: [id, ...ids.filter((x) => x !== id)] } }));

  const chainNames = data.chain.order.map((key) => (key === "env" ? data.envProvider.name : (data.providers.find((p) => p.id === key)?.name ?? key)));
  const testable = [...data.providers.filter((p) => p.keyStatus === "ok").map((p) => ({ id: p.id, name: p.name })), ...(data.envProvider.configured ? [{ id: "env", name: data.envProvider.name }] : [])];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardBody className="flex flex-col gap-2">
          <h2 className="text-h3 font-semibold">ترتیب استفاده در برنامه</h2>
          {data.chain.source === "none" ? (
            <Alert tone="warning">هیچ ارائه‌دهندهٔ قابل‌استفاده‌ای وجود ندارد: تحلیل و گفت‌وگو کار نمی‌کنند. یک ارائه‌دهنده اضافه و فعال کنید.</Alert>
          ) : (
            <p className="text-body">
              {chainNames.map((n, i) => (
                <span key={n}>
                  {i > 0 && <span className="mx-1.5 text-muted">←</span>}
                  <span className={i === 0 ? "font-semibold text-primary-text" : undefined}>{n}</span>
                </span>
              ))}
            </p>
          )}
          <p className="text-caption text-muted">
            {data.chain.source === "env"
              ? "هیچ ارائه‌دهندهٔ فعالی در این صفحه نیست، پس برنامه از تنظیمات .env استفاده می‌کند."
              : "هر درخواست اول به ارائه‌دهندهٔ پیش‌فرض می‌رود؛ اگر پس از تلاش‌های مجاز ناموفق بماند، ارائه‌دهندهٔ بعدی امتحان می‌شود. ارائه‌دهنده‌ای که به‌خاطر محدودیت نرخ یا قطعی خطا داده، یک دقیقه کنار گذاشته می‌شود. بخش‌های موفقِ یک تحلیل طولانی تکرار نمی‌شوند."}
          </p>
          {data.chain.skipped.length > 0 && (
            <Alert tone="warning">
              فعال اما غیرقابل‌استفاده: {data.chain.skipped.map((s) => `${s.name} (${SKIP_REASON_FA[s.reason] ?? s.reason})`).join("، ")}
            </Alert>
          )}
        </CardBody>
      </Card>

      {error && <Alert>{error}</Alert>}

      <section className="flex flex-col gap-3" aria-labelledby="providers-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="providers-title" className="text-h2 font-semibold">
            ارائه‌دهندگان
          </h2>
          <Button size="sm" onClick={() => setEditing("new")} disabled={editing === "new"}>
            <Plus aria-hidden />
            افزودن ارائه‌دهنده
          </Button>
        </div>

        {editing === "new" && (
          <Card>
            <CardHeader>
              <CardTitle>ارائه‌دهندهٔ جدید</CardTitle>
            </CardHeader>
            <CardBody>
              <ProviderForm
                onCancel={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  void refresh();
                }}
              />
            </CardBody>
          </Card>
        )}

        {data.providers.length === 0 && editing !== "new" && (
          <Card>
            <CardBody className="text-body text-muted">هنوز ارائه‌دهنده‌ای اضافه نشده است.</CardBody>
          </Card>
        )}

        {data.providers.map((p, i) => {
          const isDefault = data.chain.source === "manager" && data.chain.order[0] === p.id;
          return (
            <Card key={p.id} data-testid="ai-provider">
              <CardHeader className="flex-wrap">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <CardTitle>{p.name}</CardTitle>
                  {isDefault && (
                    <Badge tone="primary" dot>
                      پیش‌فرض
                    </Badge>
                  )}
                  <Badge tone={p.enabled ? "success" : "neutral"}>{p.enabled ? "فعال" : "غیرفعال"}</Badge>
                  <Badge tone="neutral">اولویت {num(i + 1)}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label="بالاتر" onClick={() => move(p.id, -1)} disabled={i === 0 || !!busy}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="پایین‌تر" onClick={() => move(p.id, 1)} disabled={i === data.providers.length - 1 || !!busy}>
                    <ArrowDown aria-hidden />
                  </Button>
                  {!isDefault && (
                    <Button size="sm" variant="ghost" onClick={() => makeDefault(p.id)} disabled={!!busy}>
                      <Star aria-hidden />
                      پیش‌فرض کن
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `toggle-${p.id}`}
                    onClick={() => act(`toggle-${p.id}`, () => api(`/${p.id}`, { method: "PATCH", body: { enabled: !p.enabled } }))}
                  >
                    {p.enabled ? "غیرفعال کن" : "فعال کن"}
                  </Button>
                </div>
              </CardHeader>
              <CardBody className="flex flex-col gap-3">
                <dl className="grid gap-x-6 gap-y-1 text-body sm:grid-cols-[auto_1fr]">
                  <dt className="text-muted">آدرس</dt>
                  <dd>
                    <bdi dir="ltr" className="break-all">
                      {p.baseUrl}
                    </bdi>
                  </dd>
                  <dt className="text-muted">مدل</dt>
                  <dd>
                    <bdi dir="ltr">{p.model}</bdi>
                  </dd>
                  <dt className="text-muted">کلید</dt>
                  <dd>
                    {p.keySource === "stored" ? "ذخیره‌شده در پایگاه داده (رمزنگاری‌شده)" : p.keySource === "env" ? (
                      <>
                        متغیر محیطی <bdi dir="ltr" className="font-mono">{p.apiKeyEnv}</bdi>
                      </>
                    ) : (
                      "ندارد"
                    )}
                  </dd>
                  <dt className="text-muted">تنظیمات</dt>
                  <dd className="text-caption">
                    مهلت {num(p.timeoutMs / 1000)} ث · هم‌زمان {num(p.maxConcurrent)} · تلاش {num(p.maxAttempts)} · <bdi dir="ltr">{p.structuredOutput}</bdi>
                  </dd>
                </dl>
                {p.keyStatus !== "ok" && <Alert tone="warning">{KEY_STATUS_FA[p.keyStatus]}</Alert>}
                <StatsBlock stats={data.stats[p.id]} />

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setTesting(testing === p.id ? null : p.id)} disabled={p.keyStatus !== "ok"}>
                    <FlaskConical aria-hidden />
                    آزمون
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(editing === p.id ? null : p.id)}>
                    <Pencil aria-hidden />
                    ویرایش
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    loading={busy === `delete-${p.id}`}
                    onClick={() => {
                      if (confirm(`«${p.name}» حذف شود؟`)) void act(`delete-${p.id}`, () => api(`/${p.id}`, { method: "DELETE" }));
                    }}
                  >
                    <Trash2 aria-hidden />
                    حذف
                  </Button>
                </div>
                {editing === p.id && (
                  <div className="border-t border-border pt-4">
                    <ProviderForm
                      provider={p}
                      onCancel={() => setEditing(null)}
                      onSaved={() => {
                        setEditing(null);
                        void refresh();
                      }}
                    />
                  </div>
                )}
                {testing === p.id && (
                  <div className="border-t border-border pt-4">
                    <TestPanel providerId={p.id} onDone={refresh} />
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })}

        <Card className="border-dashed">
          <CardHeader className="flex-wrap">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>تنظیمات .env</CardTitle>
              {data.envProvider.active ? <Badge tone="success">در حال استفاده</Badge> : <Badge tone="neutral">جایگزین آخر</Badge>}
            </div>
            <div className="flex gap-1">
              {data.envProvider.configured && (
                <Button size="sm" variant="ghost" onClick={() => setTesting(testing === "env" ? null : "env")}>
                  <FlaskConical aria-hidden />
                  آزمون
                </Button>
              )}
              {data.envProvider.configured && (
                <Button size="sm" variant="ghost" loading={busy === "import"} onClick={() => act("import", () => api("/import-env", { method: "POST" }))}>
                  <Import aria-hidden />
                  افزودن به فهرست
                </Button>
              )}
            </div>
          </CardHeader>
          <CardBody className="flex flex-col gap-3 text-body">
            <p className="text-caption text-muted">
              فقط وقتی استفاده می‌شود که هیچ ارائه‌دهندهٔ فعالی در فهرست بالا نباشد. از متغیرهای AI_BASE_URL، AI_MODEL و AI_API_KEY خوانده می‌شود و اینجا قابل ویرایش نیست.
            </p>
            <p>
              <bdi dir="ltr">{data.envProvider.baseUrl}</bdi> · <bdi dir="ltr">{data.envProvider.model}</bdi>
              {!data.envProvider.configured && <span className="text-muted"> — AI_API_KEY تنظیم نشده</span>}
            </p>
            <StatsBlock stats={data.stats.env} />
            {testing === "env" && (
              <div className="border-t border-border pt-4">
                <TestPanel providerId="env" onDone={refresh} />
              </div>
            )}
          </CardBody>
        </Card>
      </section>

      {testable.length > 0 && <ComparePanel providers={testable} onDone={refresh} />}
    </div>
  );
}

function StatsLine({ label, s }: { label: string; s: SourceStats }) {
  if (!s.calls) return null;
  return (
    <p>
      <span className="font-medium">{label}:</span> {num(s.calls)} درخواست · موفقیت {percent(s.successRate)} · میانگین {seconds(s.latency.avg)} (کمینه {seconds(s.latency.min)}،
      بیشینه {seconds(s.latency.max)})
    </p>
  );
}

/** Reliability over the last 7 days: app traffic and test runs, plus the latest errors. */
function StatsBlock({ stats }: { stats?: ProviderStats }) {
  if (!stats) return <p className="text-caption text-muted">در ۷ روز گذشته درخواستی ثبت نشده است.</p>;
  return (
    <div className="flex flex-col gap-1 rounded-md bg-surface-muted p-3 text-caption">
      <StatsLine label="استفادهٔ برنامه (۷ روز، هر تلاش)" s={stats.app} />
      <StatsLine label="آزمون‌ها (۷ روز)" s={stats.test} />
      {stats.recentErrors.length > 0 && (
        <details>
          <summary className="cursor-pointer text-primary-text">آخرین خطاها ({num(stats.recentErrors.length)})</summary>
          <ul className="mt-1.5 flex flex-col gap-1">
            {stats.recentErrors.map((e) => (
              <li key={e.at}>
                <span className="text-muted">{new Date(e.at).toLocaleString("fa-IR")}</span> · {e.source === "test" ? "آزمون" : "برنامه"}
                {e.purpose && (
                  <>
                    {" "}
                    · <bdi dir="ltr">{e.purpose}</bdi>
                  </>
                )}{" "}
                ·{" "}
                <bdi dir="ltr" className="font-mono text-danger">
                  {e.code}: {e.message}
                </bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
