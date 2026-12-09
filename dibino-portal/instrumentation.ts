/** در شروع سرور Node اجرا می‌شود (نه هنگام build)؛ زمان‌بند یادآورهای Push را راه می‌اندازد. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startPushScheduler } = await import('./lib/push/scheduler');
  startPushScheduler();
}
