'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPersianDigits } from '../jalali';
import { useAnchoredPopover, useOutsideClose } from './popover';

export interface OverflowLink {
  href: string;
  label: string;
}

/**
 * چیپ «+n» که با هاور، فوکوس یا کلیک فهرست لینک‌های باقی‌مانده را در یک popover باز می‌کند.
 * با Enter/Space باز و با Escape بسته می‌شود و فوکوس به چیپ برمی‌گردد.
 */
export function OverflowLinks({ links, label, footer }: { links: OverflowLink[]; label: string; footer?: OverflowLink }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const id = useId();
  const style = useAnchoredPopover(anchor, open, 220);
  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
  }, []);
  useOutsideClose([anchor, pop], open, close);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const enter = () => {
    window.clearTimeout(hoverTimer.current);
    setOpen(true);
  };
  const leave = () => {
    if (pinned) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(false), 150);
  };

  if (!links.length) return null;
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="rounded-full border border-line px-2 py-0.5 font-semibold text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${toPersianDigits(links.length)} مورد دیگر`}
        data-testid="overflow-chip"
        onMouseEnter={enter}
        onMouseLeave={leave}
        onClick={(e) => {
          if (open && pinned) close();
          else {
            setOpen(true);
            setPinned(true);
            // با صفحه‌کلید (Enter/Space) فوکوس به اولین لینک فهرست می‌رود.
            if (e.detail === 0) window.requestAnimationFrame(() => pop.current?.querySelector<HTMLAnchorElement>('a')?.focus());
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && open) {
            e.preventDefault();
            pop.current?.querySelector<HTMLAnchorElement>('a')?.focus();
          }
        }}
      >
        <span dir="ltr">{`+${toPersianDigits(links.length)}`}</span>
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={pop}
              id={id}
              role="dialog"
              aria-label={label}
              style={style}
              dir="rtl"
              className="glass rounded-2xl p-1 text-sm"
              data-testid="overflow-popover"
              onMouseEnter={enter}
              onMouseLeave={leave}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  close();
                  anchor.current?.focus();
                }
              }}
            >
              <ul className="flex max-h-64 flex-col overflow-y-auto">
                {links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="block truncate rounded-xl px-3 py-2 font-semibold text-accent hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-none" title={l.label}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
              {footer ? (
                <Link href={footer.href} className="mt-1 block border-t border-line px-3 py-2 text-xs text-muted hover:text-accent focus-visible:text-accent focus-visible:outline-none">
                  {footer.label}
                </Link>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
