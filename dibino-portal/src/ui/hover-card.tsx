'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from './popover';
import { useIsMobile } from './use-mobile';

/**
 * کارت پیش‌نمایش هوشمند روی هاور (الهام‌گرفته از HoverCard در shadcn/ui).
 * روی موبایل/صفحهٔ لمسی غیرفعال است تا مزاحم لمس و کلیک نشود.
 */
export function HoverCard({
  trigger,
  content,
  width = 290,
}: {
  trigger: ReactNode;
  content: ReactNode;
  width?: number;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const style = useAnchoredPopover(anchor, open, width);

  useEffect(() => {
    return () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
    };
  }, []);

  if (isMobile) return <>{trigger}</>;

  const scheduleOpen = () => {
    window.clearTimeout(closeTimer.current);
    openTimer.current = window.setTimeout(() => setOpen(true), 220);
  };

  const scheduleClose = () => {
    window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 160);
  };

  return (
    <span
      ref={anchor}
      className="inline-block max-w-full align-middle"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={scheduleOpen}
      onBlur={scheduleClose}
    >
      {trigger}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="tooltip"
              style={style}
              onMouseEnter={scheduleOpen}
              onMouseLeave={scheduleClose}
              className="card pointer-events-auto rounded-2xl p-3.5 text-right shadow-xl"
              data-testid="smart-hover-card"
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
