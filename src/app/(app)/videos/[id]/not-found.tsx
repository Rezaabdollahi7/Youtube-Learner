import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/state";

/** Shown for unknown ids and for videos that are not in the signed-in user's library. */
export default function VideoNotFound() {
  return (
    <Card>
      <EmptyState
        icon={FileQuestion}
        title="ویدیو پیدا نشد"
        description="این ویدیو در کتابخانهٔ شما نیست یا وجود ندارد."
        action={
          <Button asChild variant="secondary">
            <Link href="/videos">ویدیوهای من</Link>
          </Button>
        }
      />
    </Card>
  );
}
