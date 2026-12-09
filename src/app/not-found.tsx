import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <EmptyState
        icon={FileQuestion}
        title="صفحه پیدا نشد"
        description="این صفحه وجود ندارد یا به آن دسترسی ندارید."
        action={
          <Button asChild variant="secondary">
            <Link href="/dashboard">بازگشت به داشبورد</Link>
          </Button>
        }
      />
    </main>
  );
}
