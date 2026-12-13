'use client';

/**
 * لایهٔ حرکت Loop (GSAP) — برگرفته از ویدیوی معرفی: ورود کارت‌ها با stagger، شمارنده‌ها، تایپ متن و بازخورد کلیک.
 * همهٔ انیمیشن‌ها سبک‌اند (فقط transform و opacity)، فقط روی عنصرهای صفحهٔ فعلی اجرا می‌شوند و
 * با prefers-reduced-motion کاملاً خاموش می‌شوند. فقط opacity (نه visibility) تغییر می‌کند تا دسترس‌پذیری و تست‌ها آسیب نبینند.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { gsap } from 'gsap';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** توکن‌های حرکت؛ هم‌خوان با --ease-loop و --dur-* در globals.css */
export const MOTION = {
  ease: 'power3.out',
  enter: 0.45,
  stagger: 0.045,
  count: 0.9,
  maxStagger: 0.5,
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** کارت‌های سطح‌اول (کارت داخل کارت دوباره انیمیت نمی‌شود). */
function topLevelCards(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>('.card, [data-reveal]'));
  return all.filter((el) => {
    if (el.closest('[data-no-reveal]')) return false;
    const parent = el.parentElement?.closest('.card, [data-reveal]');
    return !parent || !root.contains(parent);
  });
}

/**
 * ورود محتوای صفحه: کارت‌ها از پایین با stagger وارد می‌شوند و نوارهای پیشرفت ([data-grow-x] / [data-grow-y]) رشد می‌کنند.
 * با هر تغییر key (مسیر صفحه) دوباره اجرا می‌شود.
 */
export function useRevealOnChange(ref: RefObject<HTMLElement | null>, key: string) {
  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      const vh = window.innerHeight || 900;
      // فقط کارت‌های داخل دید انیمیت می‌شوند؛ بقیه بی‌درنگ نمایش داده می‌شوند (کارایی در فهرست‌های بلند).
      const cards = topLevelCards(root).filter((el) => el.getBoundingClientRect().top < vh * 1.1).slice(0, 24);
      if (cards.length) {
        const each = Math.min(MOTION.stagger, MOTION.maxStagger / cards.length);
        gsap.fromTo(
          cards,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: MOTION.enter, ease: MOTION.ease, stagger: each, clearProps: 'opacity,transform' },
        );
      }
      const growX = root.querySelectorAll<HTMLElement>('[data-grow-x]');
      if (growX.length) {
        gsap.fromTo(growX, { scaleX: 0 }, { scaleX: 1, transformOrigin: '100% 50%', duration: 0.8, delay: 0.15, ease: 'power2.out', stagger: 0.03, clearProps: 'transform' });
      }
      const growY = root.querySelectorAll<HTMLElement>('[data-grow-y]');
      if (growY.length) {
        gsap.fromTo(growY, { scaleY: 0 }, { scaleY: 1, transformOrigin: '50% 100%', duration: 0.7, delay: 0.2, ease: 'power2.out', stagger: 0.05, clearProps: 'transform' });
      }
    }, root);
    return () => ctx.revert();
  }, [key]);
}

export function RouteReveal({ routeKey, children, className }: { routeKey: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useRevealOnChange(ref, routeKey);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/**
 * شمارندهٔ عددی: از مقدار قبلی (اولین بار از صفر) تا مقدار تازه می‌شمارد.
 * متن نهایی همیشه در DOM است (برای SSR، صفحه‌خوان و تست)؛ فقط هنگام انیمیشن textContent موقتاً عوض می‌شود.
 */
export function CountUp({ value, format = String, className }: { value: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const el = ref.current;
    const from = prev.current;
    prev.current = value;
    if (!el || from === value || prefersReducedMotion()) return;
    const o = { n: from };
    const tween = gsap.to(o, {
      n: value,
      duration: MOTION.count,
      ease: 'power2.out',
      onUpdate: () => {
        el.textContent = format(Math.round(o.n));
      },
      onComplete: () => {
        el.textContent = format(value);
      },
    });
    return () => {
      tween.kill();
      el.textContent = format(value);
    };
  }, [value, format]);
  return (
    <span ref={ref} className={className} aria-label={format(value)}>
      {format(value)}
    </span>
  );
}

/** تایپ‌شدن متن یک‌باره هنگام نمایش، با نشانگر چشمک‌زن؛ متن کامل برای صفحه‌خوان در aria-label است. */
export function TypeText({ text, className, speed = 32 }: { text: string; className?: string; speed?: number }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = textRef.current;
    const caret = caretRef.current;
    if (!el || !caret || prefersReducedMotion() || !text) return;
    const o = { n: 0 };
    el.textContent = '';
    caret.hidden = false;
    const done = () => {
      el.textContent = text;
      caret.hidden = true;
    };
    const tween = gsap.to(o, {
      n: text.length,
      duration: Math.min(2.4, text.length / speed),
      ease: 'none',
      delay: 0.25,
      onUpdate: () => {
        el.textContent = text.slice(0, Math.round(o.n));
      },
      onComplete: done,
    });
    return () => {
      tween.kill();
      done();
    };
  }, [text, speed]);
  return (
    <span className={className} aria-label={text}>
      <span ref={textRef} aria-hidden>
        {text}
      </span>
      <span ref={caretRef} aria-hidden hidden className="type-caret" />
    </span>
  );
}

/** موج کلیک روی دکمه (جایگزین نشانگر و کلیک نمایشی ویدیو در اپ واقعی). */
export function pressRipple(e: { currentTarget: HTMLElement; clientX: number; clientY: number }) {
  if (prefersReducedMotion()) return;
  const host = e.currentTarget;
  const rect = host.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.6;
  const dot = document.createElement('span');
  dot.className = 'press-ripple';
  dot.setAttribute('aria-hidden', 'true');
  dot.style.width = dot.style.height = size + 'px';
  dot.style.left = (e.clientX || rect.left + rect.width / 2) - rect.left - size / 2 + 'px';
  dot.style.top = (e.clientY || rect.top + rect.height / 2) - rect.top - size / 2 + 'px';
  host.appendChild(dot);
  gsap.fromTo(dot, { scale: 0.2, opacity: 0.45 }, { scale: 1, opacity: 0, duration: 0.55, ease: 'power1.out', onComplete: () => dot.remove() });
}

/** ورود پنجرهٔ گفت‌وگو: پس‌زمینه محو و پنل با کمی بزرگ‌نمایی (مثل صحنهٔ مرخصی و پایان روز در ویدیو). */
export function useDialogEnter(open: boolean, backdrop: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
  useIsoLayoutEffect(() => {
    if (!open || prefersReducedMotion()) return;
    const tl = gsap.timeline();
    if (backdrop.current) tl.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power1.out', clearProps: 'opacity' }, 0);
    if (panel.current) tl.fromTo(panel.current, { opacity: 0, y: 20, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: MOTION.ease, clearProps: 'opacity,transform' }, 0);
    return () => {
      tl.kill();
    };
  }, [open]);
}
