'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

/** موقعیت fixed زیر عنصر لنگر؛ داخل جدول‌های اسکرول‌دار هم بریده نمی‌شود. */
export function useAnchoredPopover(anchor: RefObject<HTMLElement | null>, open: boolean, width = 260) {
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const w = Math.min(Math.max(width, r.width), window.innerWidth - 16);
      const right = Math.max(8, window.innerWidth - r.right);
      const spaceBelow = window.innerHeight - r.bottom;
      const top = spaceBelow < 300 && r.top > 300 ? undefined : r.bottom + 6;
      const bottom = top === undefined ? window.innerHeight - r.top + 6 : undefined;
      setStyle({ position: 'fixed', width: w, right: Math.min(right, window.innerWidth - w - 8), top, bottom, zIndex: 80 });
    };
    const frame = window.requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, width]);
  return style;
}

export function useOutsideClose(refs: Array<RefObject<HTMLElement | null>>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (refs.some((r) => r.current?.contains(t))) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [refs, open, close]);
}
