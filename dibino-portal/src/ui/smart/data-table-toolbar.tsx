'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Columns3, Filter, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { toPersianDigits } from '../../jalali';
import type { Option } from '../../labels';
import { useAnchoredPopover, useOutsideClose } from '../popover';
import { Button, cx } from '../primitives';

/**
 * فیلتر چندگانه به سبک FacetedFilter در shadcn/ui DataTable.
 */
export function FacetedFilterPopover({
  label,
  options,
  selected,
  onChange,
  counts,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (next: string[]) => void;
  counts?: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const style = useAnchoredPopover(anchor, open, 230);
  useOutsideClose([anchor, pop], open, () => setOpen(false));

  const toggle = (value: string) => {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };

  return (
    <div ref={anchor} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-dashed px-2.5 text-xs font-semibold transition-colors',
          selected.length > 0
            ? 'border-accent bg-accent-soft/60 text-accent'
            : 'border-line bg-surface text-muted hover:border-accent hover:text-fg',
        )}
      >
        <Filter className="size-3.5" aria-hidden />
        <span>{label}</span>
        {selected.length > 0 ? (
          <span className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-on-accent">
            {toPersianDigits(selected.length)}
          </span>
        ) : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div ref={pop} style={style} className="card rounded-2xl p-1.5 shadow-xl" role="menu">
              <div className="sidebar-scroll max-h-64 overflow-y-auto">
                {options.map((o) => {
                  const checked = selected.includes(o.value);
                  const count = counts?.[o.value];
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={checked}
                      onClick={() => toggle(o.value)}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-right text-xs transition-colors hover:bg-surface-2"
                    >
                      <span
                        className={cx(
                          'grid size-4 shrink-0 place-items-center rounded border',
                          checked ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface',
                        )}
                      >
                        {checked ? <Check className="size-3" aria-hidden /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-fg">{o.label}</span>
                      {count !== undefined ? (
                        <span className="text-[11px] text-muted">{toPersianDigits(count)}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {selected.length > 0 ? (
                <div className="mt-1 border-t border-line pt-1">
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="w-full rounded-xl py-1 text-center text-xs font-semibold text-muted hover:bg-surface-2 hover:text-fg"
                  >
                    پاک کردن فیلتر
                  </button>
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * منوی نمایش/مخفی کردن ستون‌های جدول به سبک DataTableViewOptions در shadcn/ui.
 */
export function ColumnVisibilityMenu({
  columns,
  hidden,
  onChange,
}: {
  columns: Array<{ key: string; label: string }>;
  hidden: string[];
  onChange: (nextHidden: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const style = useAnchoredPopover(anchor, open, 210);
  useOutsideClose([anchor, pop], open, () => setOpen(false));

  const toggle = (key: string) => {
    onChange(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]);
  };

  return (
    <div ref={anchor} className="relative inline-block">
      <Button
        size="sm"
        variant="secondary"
        icon={Columns3}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        ستون‌ها
        {hidden.length > 0 ? (
          <span className="rounded-full bg-surface-2 px-1.5 text-[11px] text-muted">
            {toPersianDigits(columns.length - hidden.length)}/{toPersianDigits(columns.length)}
          </span>
        ) : null}
      </Button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div ref={pop} style={style} className="card rounded-2xl p-1.5 shadow-xl" role="menu">
              <div className="px-2.5 py-1 text-[11px] font-bold text-muted">ستون‌های قابل نمایش</div>
              {columns.map((c) => {
                const visible = !hidden.includes(c.key);
                return (
                  <button
                    key={c.key}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={visible}
                    onClick={() => toggle(c.key)}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-right text-xs transition-colors hover:bg-surface-2"
                  >
                    <span
                      className={cx(
                        'grid size-4 shrink-0 place-items-center rounded border',
                        visible ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface',
                      )}
                    >
                      {visible ? <Check className="size-3" aria-hidden /> : null}
                    </span>
                    <span className="flex-1 font-medium text-fg">{c.label}</span>
                  </button>
                );
              })}
              {hidden.length > 0 ? (
                <div className="mt-1 border-t border-line pt-1">
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="w-full rounded-xl py-1 text-center text-xs font-semibold text-accent hover:bg-accent-soft"
                  >
                    نمایش همهٔ ستون‌ها
                  </button>
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * نوار عملیات گروهی هوشمند (Bulk Action Bar) هنگام انتخاب چند ردیف.
 */
export function BulkActionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: ReactNode;
}) {
  if (count <= 0) return null;
  return (
    <div
      role="region"
      aria-label="عملیات گروهی"
      data-testid="bulk-action-bar"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent-soft/50 px-3.5 py-2.5 text-xs"
    >
      <div className="flex items-center gap-2 font-bold text-accent">
        <span>{toPersianDigits(count)} مورد انتخاب شد</span>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-muted hover:bg-surface hover:text-fg"
        >
          <X className="size-3.5" aria-hidden />
          لغو انتخاب
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
