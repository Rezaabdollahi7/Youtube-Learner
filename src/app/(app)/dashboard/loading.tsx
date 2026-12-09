import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-10" aria-busy aria-label="در حال بارگذاری">
      <div>
        <Skeleton className="h-4 w-24" />
        <Card className="mt-3 flex flex-col items-center gap-4 rounded-xl px-5 py-14">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
          <Skeleton className="mt-4 h-14 w-full max-w-2xl rounded-full" />
        </Card>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="overflow-hidden">
            <Skeleton className="aspect-video w-full rounded-none" />
            <div className="p-3.5">
              <Skeleton className="h-4 w-3/4" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
