import { LoaderCircle } from 'lucide-react';

/** بازخورد فوری هنگام باز کردن پروژه‌ای که هنوز پیش‌بارگذاری نشده است. */
export default function Loading() {
  return (
    <div className="grid min-h-[40vh] place-items-center text-muted" role="status">
      <span className="flex items-center gap-2 text-sm">
        <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden />
        در حال باز کردن پروژه…
      </span>
    </div>
  );
}
