'use client';

import { useCallback, useRef, useState, useId } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  getTodayIsoTehran,
  gregorianToJalali,
  isoToJalaliString,
  jalaliMonthLength,
  jalaliStringToIso,
  jalaliToGregorian,
  toPersianDigits,
} from '../jalali';
import { cx } from './primitives';
import { useAnchoredPopover, useOutsideClose } from './popover';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * ورودی تاریخ شمسی. مقدار بیرونی ISO میلادی (YYYY-MM-DD) است.
 * ورود دستی غیرفعال است (readOnly)؛ مقدار فقط با انتخاب از تقویم (Date Picker) یا «امروز / پاک کردن» تعیین می‌شود.
 */
export function JalaliInput({
  value,
  onChange,
  label,
  invalid,
  variant = 'field',
  id,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (iso: string) => void;
  label: string;
  invalid?: boolean;
  variant?: 'field' | 'cell';
  id?: string;
  /** پیش‌فرض: نمونهٔ تاریخ در فیلد فرم، «سال/ماه/روز» در خانهٔ جدول. */
  placeholder?: string;
  disabled?: boolean;
}) {
  const autoName = useId(); // هر فیلد فرم id یا name داشته باشد (هشدار Issues مرورگر)
  const [text, setText] = useState(() => isoToJalaliString(value));
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const style = useAnchoredPopover(anchor, open, 280);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose([anchor, pop], open, close);

  // مقدار بیرونی عوض شده (مثلاً از سرور): همگام‌سازی هنگام رندر، بدون effect
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(isoToJalaliString(value));
    setBad(false);
  }

  const baseIso = jalaliStringToIso(text) || value || getTodayIsoTehran();
  const [gy, gm, gd] = baseIso.split('-').map(Number) as [number, number, number];
  const [cy, cm] = gregorianToJalali(gy, gm, gd);
  const [view, setView] = useState<{ y: number; m: number }>({ y: cy, m: cm });
  const openPicker = () => {
    setView({ y: cy, m: cm });
    setOpen(true);
  };

  const commit = (raw: string) => {
    setText(raw);
    if (!raw.trim()) {
      setBad(false);
      onChange('');
      return;
    }
    const iso = jalaliStringToIso(raw);
    setBad(!iso);
    if (iso) onChange(iso);
  };

  const days = jalaliMonthLength(view.y, view.m);
  const [fy, fm, fd] = jalaliToGregorian(view.y, view.m, 1);
  const offset = (new Date(fy, fm - 1, fd).getDay() + 1) % 7;
  const selectedText = text.trim();

  return (
    <div ref={anchor} className="relative w-full">
      <div className={cx('flex items-center', variant === 'field' ? 'field !py-0 pe-1' : '')} aria-invalid={invalid || bad || undefined}>
        <input
          id={id}
          name={`date${autoName}`}
          aria-label={label}
          aria-invalid={invalid || bad || undefined}
          inputMode="numeric"
          dir="rtl"
          readOnly
          disabled={disabled}
          autoComplete="off"
          role="combobox"
          aria-controls={`${autoName}-picker`}
          aria-haspopup="dialog"
          aria-expanded={open}
          placeholder={placeholder ?? 'سال/ماه/روز'}
          className={cx('min-w-0 flex-1 cursor-pointer bg-transparent outline-none', variant === 'field' ? 'h-10' : 'grid-cell !pe-1 !ps-2')}
          value={text}
          onClick={() => (open ? setOpen(false) : openPicker())}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) openPicker();
            } else if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault(); // پاک کردن فقط با دکمهٔ «پاک کردن» تقویم
            }
          }}
          onChange={() => undefined}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label={`تقویم ${label}`}
          className={cx('grid shrink-0 place-items-center rounded-full text-muted hover:bg-accent-soft hover:text-accent', variant === 'cell' ? 'size-7' : 'size-8')}
          onClick={() => (open ? setOpen(false) : openPicker())}
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
      </div>
      {bad && variant === 'field' ? <p role="alert" className="mt-1 text-xs text-danger">تاریخ شمسی معتبر نیست (مثل ۱۴۰۵/۰۹/۰۶).</p> : null}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div ref={pop} id={`${autoName}-picker`} style={style} dir="rtl" className="glass rounded-2xl p-3" role="dialog" aria-label={`انتخاب ${label}`}>
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="ماه قبل" className="grid size-8 place-items-center rounded-full hover:bg-accent-soft" onClick={() => setView((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { y: v.y, m: v.m - 1 }))}>
                  <ChevronRight className="size-4" aria-hidden />
                </button>
                <strong className="text-sm">
                  {JALALI_MONTHS[view.m - 1]} {toPersianDigits(view.y)}
                </strong>
                <button type="button" aria-label="ماه بعد" className="grid size-8 place-items-center rounded-full hover:bg-accent-soft" onClick={() => setView((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { y: v.y, m: v.m + 1 }))}>
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {JALALI_WEEKDAYS.map((d) => (
                  <span key={d} className="py-1 font-semibold text-muted">
                    {d}
                  </span>
                ))}
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`e${i}`} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const d = i + 1;
                  const t = toPersianDigits(`${view.y}/${pad(view.m)}/${pad(d)}`);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={cx('grid h-8 place-items-center rounded-lg hover:bg-accent-soft', t === selectedText && 'bg-accent text-on-accent hover:bg-accent')}
                      onClick={() => {
                        commit(t);
                        close();
                      }}
                    >
                      {toPersianDigits(d)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between">
                <button type="button" className="text-xs font-semibold text-accent" onClick={() => { commit(isoToJalaliString(getTodayIsoTehran())); close(); }}>
                  امروز
                </button>
                <button type="button" className="text-xs text-muted" onClick={() => { commit(''); close(); }}>
                  پاک کردن
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
