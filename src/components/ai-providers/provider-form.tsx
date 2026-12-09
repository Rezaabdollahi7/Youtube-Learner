"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/state";
import type { AiProviderDto } from "@/services/ai-providers/repository";
import { api, errorText } from "./api";

/**
 * Starting points for providers known to work with this app. Only form defaults: nothing here
 * is special-cased in code, and any OpenAI-compatible endpoint can be added by hand.
 */
const PRESETS = [
  { label: "TokenHarbor", name: "TokenHarbor", baseUrl: "https://tokenharbor.ai/v1", model: "deepseek-v4.1-flash:free", apiKeyEnv: "TOKENHARBOR_API_KEY" },
  { label: "100MillionSeek", name: "100MillionSeek", baseUrl: "https://100milionseek.top/v1", model: "deepseek-v4.1-flash-free", apiKeyEnv: "HMS_API_KEY" },
  { label: "FreeModel", name: "FreeModel", baseUrl: "https://freemodel.in/v1", model: "deepseek-v4.1-flash-1017", apiKeyEnv: "AI_API_KEY" },
];

type KeyMode = "stored" | "env";

interface FormState {
  name: string;
  baseUrl: string;
  model: string;
  keyMode: KeyMode;
  apiKey: string;
  apiKeyEnv: string;
  timeoutSec: string;
  structuredOutput: "json_schema" | "json_object";
  maxConcurrent: string;
  maxAttempts: string;
  enabled: boolean;
}

const fromDto = (p?: AiProviderDto): FormState => ({
  name: p?.name ?? "",
  baseUrl: p?.baseUrl ?? "",
  model: p?.model ?? "",
  keyMode: p?.keySource === "env" ? "env" : "stored",
  apiKey: "",
  apiKeyEnv: p?.apiKeyEnv ?? "",
  timeoutSec: String((p?.timeoutMs ?? 120_000) / 1000),
  structuredOutput: p?.structuredOutput ?? "json_schema",
  maxConcurrent: String(p?.maxConcurrent ?? 3),
  maxAttempts: String(p?.maxAttempts ?? 3),
  enabled: p?.enabled ?? true,
});

const selectClass =
  "h-10 w-full rounded-md border border-border bg-surface px-3 text-text shadow-sm focus:border-primary focus:shadow-focus focus:outline-none";

export function ProviderForm({ provider, onSaved, onCancel }: { provider?: AiProviderDto; onSaved: () => void; onCancel: () => void }) {
  const id = useId();
  const [form, setForm] = useState<FormState>(() => fromDto(provider));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const editing = !!provider;
  const hadStoredKey = provider?.keySource === "stored";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const body: Record<string, unknown> = {
      name: form.name,
      baseUrl: form.baseUrl,
      model: form.model,
      timeoutMs: Math.round(Number(form.timeoutSec) * 1000),
      structuredOutput: form.structuredOutput,
      maxConcurrent: Number(form.maxConcurrent),
      maxAttempts: Number(form.maxAttempts),
      enabled: form.enabled,
    };
    if (form.keyMode === "stored" && form.apiKey) body.apiKey = form.apiKey;
    if (form.keyMode === "env" && form.apiKeyEnv && (form.apiKeyEnv !== provider?.apiKeyEnv || form.baseUrl !== provider?.baseUrl)) body.apiKeyEnv = form.apiKeyEnv;
    try {
      if (editing) await api(`/${provider.id}`, { method: "PATCH", body });
      else await api("", { method: "POST", body });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
      set("apiKey", "");
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
      {!editing && (
        <div className="flex flex-wrap items-center gap-2 text-caption text-muted">
          <span>شروع سریع:</span>
          {PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setForm((f) => ({ ...f, name: p.name, baseUrl: p.baseUrl, model: p.model, keyMode: "env", apiKeyEnv: p.apiKeyEnv }))}
            >
              {p.label}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-name`} label="نام">
          <Input id={`${id}-name`} value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={60} />
        </Field>
        <Field id={`${id}-model`} label="نام مدل" hint="دقیقاً همان‌طور که سرویس اعلام کرده است.">
          <Input id={`${id}-model`} dir="ltr" value={form.model} onChange={(e) => set("model", e.target.value)} required maxLength={200} />
        </Field>
        <Field id={`${id}-url`} label="آدرس پایه (Base URL)" hint="مثلاً https://api.example.com/v1 — درخواست‌ها به ‎/chat/completions‎ فرستاده می‌شوند." className="sm:col-span-2">
          <Input id={`${id}-url`} dir="ltr" type="url" value={form.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} required />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
        <legend className="px-1 text-body font-medium">کلید API</legend>
        <div className="flex flex-wrap gap-4 text-body">
          <label className="flex items-center gap-2">
            <input type="radio" name={`${id}-keymode`} checked={form.keyMode === "stored"} onChange={() => set("keyMode", "stored")} />
            ذخیره در پایگاه داده (رمزنگاری‌شده)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name={`${id}-keymode`} checked={form.keyMode === "env"} onChange={() => set("keyMode", "env")} />
            خواندن از متغیر محیطی سرور
          </label>
        </div>
        {form.keyMode === "stored" ? (
          <Field
            id={`${id}-key`}
            label="کلید"
            hint={hadStoredKey ? "کلیدی ذخیره شده است. خالی بگذارید تا همان بماند." : "کلید رمزنگاری می‌شود و هرگز به مرورگر برنمی‌گردد."}
          >
            <Input
              id={`${id}-key`}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={form.apiKey}
              onChange={(e) => set("apiKey", e.target.value)}
              required={!hadStoredKey}
              placeholder={hadStoredKey ? "••••••••" : undefined}
            />
          </Field>
        ) : (
          <Field id={`${id}-env`} label="نام متغیر محیطی" hint="باید با _API_KEY تمام شود و در .env سرور (و worker) تعریف شده باشد.">
            <Input
              id={`${id}-env`}
              dir="ltr"
              value={form.apiKeyEnv}
              onChange={(e) => set("apiKeyEnv", e.target.value.toUpperCase())}
              required
              pattern="[A-Z][A-Z0-9_]*_API_KEY"
              placeholder="TOKENHARBOR_API_KEY"
            />
          </Field>
        )}
      </fieldset>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer text-body font-medium">تنظیمات پیشرفته</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-timeout`} label="مهلت هر درخواست (ثانیه)">
            <Input id={`${id}-timeout`} dir="ltr" type="number" min={5} max={600} value={form.timeoutSec} onChange={(e) => set("timeoutSec", e.target.value)} required />
          </Field>
          <Field id={`${id}-so`} label="خروجی ساخت‌یافته" hint="اگر json_schema پذیرفته نشود، خودکار json_object استفاده می‌شود.">
            <select id={`${id}-so`} className={selectClass} value={form.structuredOutput} onChange={(e) => set("structuredOutput", e.target.value as FormState["structuredOutput"])}>
              <option value="json_schema">json_schema</option>
              <option value="json_object">json_object</option>
            </select>
          </Field>
          <Field id={`${id}-conc`} label="درخواست‌های هم‌زمان">
            <Input id={`${id}-conc`} dir="ltr" type="number" min={1} max={20} value={form.maxConcurrent} onChange={(e) => set("maxConcurrent", e.target.value)} required />
          </Field>
          <Field id={`${id}-att`} label="تلاش برای هر درخواست" hint="پس از آخرین تلاش، ارائه‌دهندهٔ بعدی امتحان می‌شود.">
            <Input id={`${id}-att`} dir="ltr" type="number" min={1} max={6} value={form.maxAttempts} onChange={(e) => set("maxAttempts", e.target.value)} required />
          </Field>
        </div>
      </details>

      <label className="flex items-center gap-2 text-body">
        <input type="checkbox" checked={form.enabled} onChange={(e) => set("enabled", e.target.checked)} />
        فعال (در زنجیرهٔ استفادهٔ برنامه قرار بگیرد)
      </label>

      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={saving}>
          {editing ? "ذخیرهٔ تغییرات" : "افزودن"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          انصراف
        </Button>
      </div>
    </form>
  );
}
