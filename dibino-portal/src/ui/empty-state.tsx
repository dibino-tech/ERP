import type { ReactNode } from 'react';

type Art = 'projects' | 'dashboard' | 'alerts' | 'calendar' | 'people';

/** تصویرسازی‌های SVG سفارشی برای حالت خالی؛ رنگ‌ها از توکن‌های تم می‌آیند. */
function Illustration({ art }: { art: Art }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 160 120" className="h-28 w-36 text-accent" aria-hidden>
      <ellipse cx="80" cy="108" rx="56" ry="7" fill="var(--accent-soft)" />
      {art === 'projects' && (
        <g {...common}>
          <rect x="34" y="30" width="92" height="66" rx="12" fill="var(--surface)" />
          <path d="M34 46h92" />
          <rect x="44" y="56" width="30" height="30" rx="6" fill="var(--accent-soft)" />
          <path d="M84 60h30M84 70h22M84 80h26" opacity=".6" />
          <path d="M50 30v-8a6 6 0 0 1 6-6h18l8 8h22a6 6 0 0 1 6 6" opacity=".5" />
        </g>
      )}
      {art === 'dashboard' && (
        <g {...common}>
          <rect x="28" y="24" width="104" height="74" rx="14" fill="var(--surface)" />
          <rect x="40" y="36" width="36" height="22" rx="6" fill="var(--accent-soft)" />
          <rect x="84" y="36" width="36" height="22" rx="6" />
          <path d="M42 86l14-12 12 8 16-16 14 10 14-12" />
        </g>
      )}
      {art === 'alerts' && (
        <g {...common}>
          <circle cx="80" cy="58" r="34" fill="var(--surface)" />
          <path d="M66 58l10 10 20-22" strokeWidth="3" />
          <path d="M120 26l4-8M128 36l8-2M40 26l-4-8M32 36l-8-2" opacity=".5" />
        </g>
      )}
      {art === 'calendar' && (
        <g {...common}>
          <rect x="36" y="28" width="88" height="70" rx="12" fill="var(--surface)" />
          <path d="M36 46h88M58 20v14M102 20v14" />
          <circle cx="62" cy="64" r="4" fill="var(--accent-soft)" />
          <circle cx="80" cy="64" r="4" />
          <circle cx="98" cy="64" r="4" />
          <circle cx="62" cy="82" r="4" />
          <circle cx="80" cy="82" r="4" fill="currentColor" />
        </g>
      )}
      {art === 'people' && (
        <g {...common}>
          <circle cx="64" cy="50" r="14" fill="var(--surface)" />
          <circle cx="100" cy="54" r="11" fill="var(--accent-soft)" />
          <path d="M38 96c2-16 14-26 26-26s24 10 26 26" fill="var(--surface)" />
          <path d="M84 96c2-12 9-20 16-20s16 8 18 20" />
        </g>
      )}
    </svg>
  );
}

export function EmptyState({ art, title, text, action }: { art: Art; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <Illustration art={art} />
      <b className="text-base">{title}</b>
      {text ? <p className="max-w-sm text-sm text-muted">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
