import { Alert } from "@/components/ui/state";

/** Says where the transcript came from when it is not the normal automatic source. */
export function TranscriptSourceNote({ source }: { source: string | null }) {
  if (source === "supadata-mock")
    return (
      <Alert tone="warning">
        این تحلیل با پاسخ‌های <strong>آزمایشی</strong> سرویس زیرنویس (حالت توسعه) ساخته شده و ربطی به محتوای واقعی این ویدیو ندارد.
      </Alert>
    );
  if (source?.startsWith("upload:")) return <Alert tone="primary">این تحلیل بر پایهٔ فایل زیرنویسی است که بارگذاری کرده‌اید.</Alert>;
  return null;
}
