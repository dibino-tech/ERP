'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { normalizeIdentity } from '../access';
import type { Option } from '../labels';
import { cx } from './primitives';
import { useAnchoredPopover, useOutsideClose } from './popover';

/**
 * select جست‌وجوپذیر (autocomplete). همهٔ انتخاب‌گرهای اپ از همین استفاده می‌کنند.
 * variant="cell" برای داخل جدول‌های شبیه Excel است.
 */
export function Combobox({
  value,
  options,
  onChange,
  placeholder = 'انتخاب کنید',
  label,
  invalid,
  disabled,
  clearable = false,
  variant = 'field',
  id,
  name,
  allowCustom = false,
}: {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  variant?: 'field' | 'cell';
  id?: string;
  name?: string;
  /** اجازهٔ ثبت متن آزاد وقتی گزینهٔ مطابقی نیست. */
  allowCustom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const anchor = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const style = useAnchoredPopover(anchor, open);
  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);
  useOutsideClose([anchor, pop], open, close);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = normalizeIdentity(query);
    const base = q ? options.filter((o) => normalizeIdentity(o.label).includes(q)) : options;
    const typed = query.trim();
    if (allowCustom && typed && !options.some((o) => normalizeIdentity(o.value) === q || normalizeIdentity(o.label) === q)) {
      return [...base, { value: typed, label: `ثبت «${typed}»` }];
    }
    return base;
  }, [options, query, allowCustom]);

  const choose = (v: string) => {
    onChange(v);
    close();
    input.current?.blur();
  };

  return (
    <div ref={anchor} className="relative w-full">
      <div
        className={cx(
          'flex items-center gap-1',
          variant === 'field' ? 'field !py-0 pe-1' : 'min-h-9',
          disabled && 'opacity-60',
        )}
        aria-invalid={invalid || undefined}
      >
        <input
          ref={input}
          id={id}
          name={name ?? `combobox${listId}`}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid || undefined}
          disabled={disabled}
          autoComplete="off"
          className={cx('min-w-0 flex-1 bg-transparent outline-none', variant === 'field' ? 'h-10' : 'grid-cell')}
          placeholder={selected ? selected.label : placeholder}
          value={open ? query : selected?.label ?? (value ? value : '')}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(filtered.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              const o = filtered[active];
              if (o) choose(o.value);
            } else if (e.key === 'Tab') {
              close();
            }
          }}
        />
        {clearable && value && !disabled ? (
          <button type="button" aria-label={`پاک کردن ${label}`} className="grid size-7 place-items-center rounded-full text-muted hover:text-danger" onClick={() => onChange('')}>
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
        <ChevronDown className={cx('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180', variant === 'cell' && 'me-2')} aria-hidden />
      </div>
      {open && !disabled && typeof document !== 'undefined'
        ? createPortal(
            <div ref={pop} style={style} className="glass overflow-hidden rounded-2xl p-1" dir="rtl">
              <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted">
                <Search className="size-3.5" aria-hidden />
                {query ? `جست‌وجو: ${query}` : 'برای جست‌وجو تایپ کنید'}
              </div>
              <ul id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto">
                {filtered.length === 0 ? <li className="px-3 py-2 text-sm text-muted">موردی پیدا نشد</li> : null}
                {filtered.map((o, i) => (
                  <li
                    key={o.value}
                    role="option"
                    aria-selected={o.value === value}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => choose(o.value)}
                    onMouseEnter={() => setActive(i)}
                    className={cx(
                      'flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm',
                      i === active && 'bg-accent-soft text-accent',
                    )}
                  >
                    <span>{o.label}</span>
                    {o.value === value ? <Check className="size-4" aria-hidden /> : null}
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/** چند انتخابی با چیپ (برچسب‌ها). */
export function MultiCombobox({
  values,
  options,
  onChange,
  label,
  placeholder = 'افزودن…',
}: {
  values: string[];
  options: Option[];
  onChange: (values: string[]) => void;
  label: string;
  placeholder?: string;
}) {
  const remaining = options.filter((o) => !values.includes(o.value));
  return (
    <div className="flex flex-col gap-2">
      {values.length ? (
        <div className="flex flex-wrap gap-1.5">
          {values.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pe-1 ps-2.5 text-xs font-semibold text-accent">
              {options.find((o) => o.value === v)?.label ?? v}
              <button type="button" aria-label={`حذف ${v}`} className="grid size-5 place-items-center rounded-full hover:bg-surface" onClick={() => onChange(values.filter((x) => x !== v))}>
                <X className="size-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <Combobox value="" options={remaining} label={label} placeholder={placeholder} onChange={(v) => v && onChange([...values, v])} />
    </div>
  );
}
