"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/state";

/** Route error boundary: an unexpected server or render error (e.g. the database is down). */
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-[60dvh] place-items-center p-6">
      <ErrorState
        title="مشکلی پیش آمد"
        description="این صفحه بارگذاری نشد. چند لحظه بعد دوباره امتحان کنید؛ اگر تکرار شد، اتصال پایگاه داده و لاگ سرور را بررسی کنید."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => retry()}>
              <RotateCcw className="rtl:-scale-x-100" /> تلاش دوباره
            </Button>
            <Button asChild variant="secondary">
              <Link href="/dashboard">داشبورد</Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
