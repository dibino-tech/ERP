'use client';

import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react';
import type { LucideProps } from 'lucide-react';
import { pressRipple } from './motion';

type Icon = ComponentType<LucideProps>;

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  icon: IconCmp,
  children,
  className,
  size = 'md',
  onPointerDown,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: Icon; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      onPointerDown={(e) => {
        if (variant === 'primary' && !rest.disabled) pressRipple(e);
        onPointerDown?.(e);
      }}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-control font-semibold disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'min-h-8 px-3 text-xs' : 'min-h-10 px-4 text-sm',
        variant === 'primary' && 'bg-accent bg-brand text-on-accent shadow-sm hover:shadow-md',
        variant === 'secondary' && 'border border-line bg-surface text-fg hover:border-accent hover:text-accent',
        variant === 'ghost' && 'text-muted hover:bg-accent-soft hover:text-accent',
        variant === 'danger' && 'border border-line bg-surface text-danger hover:bg-danger-soft',
        className,
      )}
    >
      {IconCmp ? <IconCmp className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  icon: IconCmp,
  label,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: Icon; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        'press inline-grid size-10 place-items-center rounded-full text-muted hover:bg-accent-soft hover:text-accent disabled:opacity-40',
        className,
      )}
    >
      <IconCmp className="size-[18px]" aria-hidden />
    </button>
  );
}

export type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';

export function Badge({ tone = 'neutral', icon: IconCmp, children, className }: { tone?: Tone; icon?: Icon; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
        tone === 'neutral' && 'bg-surface-2 text-muted',
        tone === 'accent' && 'bg-accent-soft text-accent',
        tone === 'ok' && 'bg-ok-soft text-ok',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'danger' && 'bg-danger-soft text-danger',
        tone === 'info' && 'bg-info-soft text-info',
        className,
      )}
    >
      {IconCmp ? <IconCmp className="size-3.5" aria-hidden /> : null}
      {children}
    </span>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  className,
  htmlFor,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function PageHeader({
  icon: IconCmp,
  title,
  subtitle,
  actions,
}: {
  icon: Icon;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <IconCmp className="size-5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          {/* بدون letter-spacing منفی: اتصال حروف فارسی را خراب می‌کند. */}
          <h1 className="text-lg font-bold leading-snug text-fg sm:text-xl">{title}</h1>
          {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Section({
  id,
  title,
  icon: IconCmp,
  count,
  actions,
  children,
  className,
  headerClassName,
}: {
  id?: string;
  title: string;
  icon?: Icon;
  count?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** کلاس اضافی ردیف سربرگ (عنوان + دکمه‌ها) برای چیدمان واکنش‌گرا. */
  headerClassName?: string;
}) {
  return (
    <section id={id} className={cx('card p-card sm:p-[var(--space-card-lg)]', className)}>
      <div className={cx('mb-4 flex items-center justify-between gap-3', headerClassName)}>
        <h2 className="flex items-center gap-2 text-base font-bold">
          {IconCmp ? <IconCmp className="size-[18px] text-accent" aria-hidden /> : null}
          {title}
          {count !== undefined ? <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent">{count}</span> : null}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string; count?: ReactNode; icon?: Icon }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex max-w-full flex-wrap gap-1 rounded-2xl bg-surface-2 p-1">
      {options.map((o) => {
        const active = o.value === value;
        const IconCmp = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'press inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold',
              active ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
            )}
          >
            {IconCmp ? <IconCmp className="size-4" aria-hidden /> : null}
            {o.label}
            {o.count !== undefined ? (
              <span className={cx('rounded-full px-1.5 text-xs', active ? 'bg-accent-soft text-accent' : 'bg-surface text-muted')}>{o.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Stat({
  icon: IconCmp,
  label,
  value,
  tone = 'accent',
  hint,
  compact = false,
}: {
  icon: Icon;
  label: string;
  value: ReactNode;
  tone?: Tone;
  hint?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx('card flex h-full flex-col justify-between', compact ? 'min-h-[92px] gap-2 p-3.5' : 'min-h-[116px] gap-3 p-card')}>
      <div className="flex items-start justify-between gap-2">
        <span className={cx('font-semibold text-muted', compact ? 'text-xs' : 'text-sm')}>{label}</span>
        <span
          className={cx(
            'grid shrink-0 place-items-center rounded-xl',
            compact ? 'size-7' : 'size-9',
            tone === 'accent' && 'bg-accent-soft text-accent',
            tone === 'ok' && 'bg-ok-soft text-ok',
            tone === 'warn' && 'bg-warn-soft text-warn',
            tone === 'danger' && 'bg-danger-soft text-danger',
            tone === 'info' && 'bg-info-soft text-info',
            tone === 'neutral' && 'bg-surface-2 text-muted',
          )}
        >
          <IconCmp className={compact ? 'size-4' : 'size-[18px]'} aria-hidden />
        </span>
      </div>
      <div>
        <div className={cx('font-extrabold leading-none tabular-nums', compact ? 'text-xl' : 'text-2xl')}>{value}</div>
        {hint ? <div className={cx('text-muted', compact ? 'mt-1 text-[11px] leading-4' : 'mt-1.5 text-xs')}>{hint}</div> : null}
      </div>
    </div>
  );
}
