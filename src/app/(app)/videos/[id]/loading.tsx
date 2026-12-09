import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy aria-label="در حال بارگذاری">
      <Skeleton className="h-4 w-48" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="overflow-hidden">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="p-5">
            <SkeletonText lines={3} />
          </div>
        </Card>
        <Card className="p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-6 h-6 w-full" />
          <SkeletonText className="mt-6" lines={2} />
        </Card>
      </div>
    </div>
  );
}
