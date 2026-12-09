'use client';

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cx, IconButton } from './primitives';

/**
 * کشوی جانبی سریع (الهام‌گرفته از Sheet در shadcn/ui).
 * روی دسکتاپ از کنار صفحه (چپ در RTL) و روی موبایل از پایین صفحه باز می‌شود.
 */
export function Sheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  width = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-end bg-black/40 backdrop-blur-sm sm:items-stretch"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      data-testid="smart-sheet"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'card flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-b-none rounded-t-3xl pb-[env(safe-area-inset-bottom)] shadow-2xl sm:h-dvh sm:pb-0 sm:max-h-dvh sm:rounded-l-none sm:rounded-r-3xl',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold">{title}</h2>
            {subtitle ? <div className="mt-0.5 text-xs text-muted">{subtitle}</div> : null}
          </div>
          <IconButton icon={X} label="بستن کشو" onClick={onClose} className="size-9 shrink-0" />
        </div>
        <div className="sidebar-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
