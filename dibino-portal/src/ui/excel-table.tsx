'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from 'lucide-react';
import { createProjectId } from '../project-domain';
import { toPersianDigits } from '../jalali';
import type { Option } from '../labels';
import { Combobox } from './combobox';
import { JalaliInput } from './jalali-input';
import { cx } from './primitives';

export interface GridColumn<T> {
  key: keyof T & string;
  label: string;
  type?: 'text' | 'date' | 'datetime' | 'select' | 'url' | 'number' | 'list';
  options?: Option[];
  width?: string;
  required?: boolean;
  readOnly?: boolean;
  /** نمایش فقط‌خواندنی سفارشی (مثلاً ستون هشدار). */
  render?: (row: T) => ReactNode;
  placeholder?: string;
  /** در حالت fit: پهنای ستون (مثلاً '18%' یا '7rem'). */
  fitWidth?: string;
  /** جهت متن خانه (مثلاً 'ltr' برای ایمیل و تلفن). */
  dir?: 'ltr' | 'rtl';
}

type Row = { id: string } & Record<string, unknown>;

const isBlank = (v: unknown): boolean => (Array.isArray(v) ? v.length === 0 : v === '' || v === null || v === undefined);

function validUrl(v: string): boolean {
  if (!v) return true;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * جدول ویرایشی شبیه Excel. ردیف خالی آخر راه افزودن است (دکمهٔ «افزودن» ندارد):
 * با تایپ در ردیف آخر، همان ردیف ثبت می‌شود و یک ردیف خالی تازه زیرش می‌آید.
 * ردیف‌های ناقص (مثلاً بدون عنوان) محلی می‌مانند و با کادر قرمز نشان داده می‌شوند تا کامل شوند.
 * ردیف خالی آخر واقعاً خالی نمایش داده می‌شود؛ مقدارهای پیش‌فرض (defaults) فقط وقتی کاربر شروع به
 * تایپ/انتخاب در آن ردیف کرد روی خانه‌های خالی همان ردیف اعمال می‌شوند.
 */
export function ExcelTable<T extends { id: string }>({
  rows,
  columns,
  createRow,
  onChange,
  readOnly = false,
  reorderable = false,
  caption,
  emptyHint,
  defaults,
  fit = false,
  allowAdd = true,
}: {
  rows: T[];
  columns: Array<GridColumn<T>>;
  /** ردیف خالی تازه؛ خانه‌های select/تاریخ را خالی بگذارید و پیش‌فرض‌ها را در defaults بدهید. */
  createRow: () => T;
  /** پیش‌فرض‌هایی که با اولین ورودی در ردیف خالی روی خانه‌های خالی آن اعمال می‌شوند. */
  defaults?: () => Partial<T>;
  /** جدول در عرض صفحه جا شود (table-fixed) و فقط زیر lg اسکرول افقی داشته باشد. */
  fit?: boolean;
  /** false: ردیف خالی افزودن نمایش داده نشود (مثلاً وقتی فیلتر فعال است). */
  allowAdd?: boolean;
  onChange: (rows: T[]) => void;
  readOnly?: boolean;
  reorderable?: boolean;
  caption: string;
  emptyHint?: string;
}) {
  const editable = columns.filter((c) => !c.render && !c.readOnly);
  const isValidRow = (r: T): boolean =>
    columns.every((c) => {
      const v = (r as unknown as Row)[c.key];
      if (c.required && isBlank(v)) return false;
      if (c.type === 'url' && typeof v === 'string' && !validUrl(v)) return false;
      return true;
    });

  const [local, setLocal] = useState<T[]>(rows);
  const [draft, setDraft] = useState<T>(createRow);
  const lastSent = useRef<string>(JSON.stringify(rows));

  useEffect(() => {
    const incoming = JSON.stringify(rows);
    if (incoming === lastSent.current) return;
    lastSent.current = incoming;
    setLocal((prev) => {
      const ids = new Set(rows.map((r) => r.id));
      const pending = prev.filter((r) => !ids.has(r.id) && !isValidRow(r));
      return [...rows, ...pending];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const push = (next: T[]) => {
    setLocal(next);
    const valid = next.filter(isValidRow);
    const serialized = JSON.stringify(valid);
    if (serialized !== lastSent.current) {
      lastSent.current = serialized;
      onChange(valid);
    }
  };

  const setCell = (id: string, key: string, value: unknown) => {
    if (id === draft.id) {
      const filled: Record<string, unknown> = { ...(draft as unknown as Row) };
      for (const [k, dv] of Object.entries(defaults?.() ?? {})) if (k !== key && isBlank(filled[k])) filled[k] = dv;
      const row = { ...filled, [key]: value } as unknown as T;
      setDraft({ ...createRow(), id: createProjectId() });
      push([...local, row]);
      return;
    }
    push(local.map((r) => (r.id === id ? ({ ...r, [key]: value } as T) : r)));
  };

  const move = (index: number, dir: -1 | 1) => {
    const next = [...local];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target] as T, next[index] as T];
    push(next);
  };

  const adding = !readOnly && allowAdd;
  const all = adding ? [...local, draft] : local;
  // پیش‌فرض‌ها فقط به‌صورت placeholder کم‌رنگ (برچسب گزینهٔ پیش‌فرض) در ردیف خالی دیده می‌شوند و با شروع تایپ اعمال می‌شوند.
  const defaultValues = (defaults?.() ?? {}) as Record<string, unknown>;
  const draftDefaultLabel = (c: GridColumn<T>): string => {
    const dv = defaultValues[c.key];
    const label = dv === undefined || dv === '' ? '' : c.options?.find((o) => o.value === dv)?.label;
    return label ?? '';
  };
  const invalidCount = useMemo(() => local.filter((r) => !isValidRow(r)).length, [local]); // eslint-disable-line react-hooks/exhaustive-deps

  const cellInvalid = (c: GridColumn<T>, r: T, isDraft: boolean): boolean => {
    if (isDraft) return false;
    const v = (r as unknown as Row)[c.key];
    if (c.required && isBlank(v)) return true;
    return c.type === 'url' && typeof v === 'string' && !validUrl(v);
  };

  return (
    <div>
      <div className="relative overflow-x-auto rounded-2xl border border-line">
        <table className={cx('w-full border-collapse text-sm', fit ? 'min-w-[900px] table-fixed xl:min-w-0' : 'min-w-max')}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="bg-surface-2 text-xs text-muted">
              <th scope="col" className="w-10 px-2 py-2 text-center font-semibold">#</th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cx('px-2.5 py-2 text-start font-semibold', fit && 'truncate')} style={fit ? { width: c.fitWidth } : { minWidth: c.width ?? '140px' }} title={fit ? c.label : undefined}>
                  {c.label}
                  {c.required ? <span className="text-danger"> *</span> : null}
                </th>
              ))}
              {!readOnly ? <th scope="col" className={reorderable ? 'w-24' : 'w-11'}><span className="sr-only">عملیات</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {all.map((r, index) => {
              const isDraft = adding && r.id === draft.id;
              const row = r as unknown as Row;
              return (
                <tr key={r.id} className={cx('border-t border-line', isDraft ? 'excel-draft border-dashed bg-surface-2/30' : 'hover:bg-accent-soft/40')} data-draft={isDraft || undefined}>
                  <td className="px-2 text-center text-xs text-muted">{isDraft ? <Plus className="mx-auto size-3.5 opacity-60" aria-label="ردیف تازه" /> : toPersianDigits(index + 1)}</td>
                  {columns.map((c) => {
                    const v = row[c.key];
                    const label = `${c.label} ردیف ${toPersianDigits(index + 1)}`;
                    const invalid = cellInvalid(c, r, isDraft);
                    if (c.render) {
                      return (
                        <td key={c.key} className="px-2.5 py-1.5">
                          {isDraft ? null : c.render(r)}
                        </td>
                      );
                    }
                    if (readOnly || c.readOnly) {
                      const shown = c.options ? c.options.find((o) => o.value === v)?.label ?? String(v ?? '') : Array.isArray(v) ? v.join('، ') : String(v ?? '');
                      return (
                        <td key={c.key} className="px-2.5 py-1.5">
                          {c.type === 'date' ? <JalaliInput value={String(v ?? '')} onChange={() => undefined} label={label} variant="cell" disabled /> : shown || <span className="text-muted">—</span>}
                        </td>
                      );
                    }
                    return (
                      <td key={c.key} className="p-0 align-middle">
                        {c.type === 'select' ? (
                          <Combobox variant="cell" label={label} value={String(v ?? '')} options={c.options ?? []} onChange={(nv) => setCell(r.id, c.key, nv)} invalid={invalid} placeholder={isDraft ? c.placeholder ?? draftDefaultLabel(c) : 'انتخاب'} />
                        ) : c.type === 'date' ? (
                          <JalaliInput variant="cell" label={label} value={String(v ?? '')} onChange={(nv) => setCell(r.id, c.key, nv)} invalid={invalid} />
                        ) : c.type === 'datetime' ? (
                          <div className="flex items-center">
                            <div className="min-w-0 flex-1">
                              <JalaliInput variant="cell" label={`${label} (تاریخ)`} value={String(v ?? '').slice(0, 10)} invalid={invalid} onChange={(d) => setCell(r.id, c.key, d ? `${d}T${String(v ?? '').slice(11, 16) || '10:00'}` : '')} />
                            </div>
                            <input
                              type="time"
                              aria-label={`${label} (ساعت)`}
                              dir="ltr"
                              className="grid-cell !w-[96px] shrink-0 border-s border-line"
                              value={String(v ?? '').slice(11, 16)}
                              disabled={!String(v ?? '').slice(0, 10)}
                              onChange={(e) => setCell(r.id, c.key, `${String(v ?? '').slice(0, 10)}T${e.target.value || '00:00'}`)}
                            />
                          </div>
                        ) : c.type === 'list' ? (
                          <ListCell label={label} value={Array.isArray(v) ? (v as string[]) : []} placeholder={c.placeholder} onCommit={(nv) => setCell(r.id, c.key, nv)} />
                        ) : (
                          <input
                            aria-label={label}
                            aria-invalid={invalid || undefined}
                            className="grid-cell"
                            dir={c.dir ?? (c.type === 'url' ? 'ltr' : undefined)}
                            title={c.dir === 'ltr' && v ? String(v) : undefined}
                            inputMode={c.type === 'number' ? 'numeric' : c.type === 'url' ? 'url' : undefined}
                            placeholder={isDraft && c === editable[0] ? c.placeholder ?? 'برای افزودن ردیف تایپ کنید…' : c.placeholder}
                            value={String(v ?? '')}
                            onChange={(e) => setCell(r.id, c.key, c.type === 'number' ? e.target.value.replace(/[^\d۰-۹]/g, '') : e.target.value)}
                          />
                        )}
                      </td>
                    );
                  })}
                  {!readOnly ? (
                    <td className="px-1">
                      {isDraft ? null : (
                        <div className="flex items-center justify-end gap-0.5">
                          {reorderable ? (
                            <>
                              <button type="button" aria-label={`بالا بردن ردیف ${toPersianDigits(index + 1)}`} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent disabled:opacity-30" disabled={index === 0} onClick={() => move(index, -1)}>
                                <ArrowUp className="size-3.5" aria-hidden />
                              </button>
                              <button type="button" aria-label={`پایین بردن ردیف ${toPersianDigits(index + 1)}`} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent disabled:opacity-30" disabled={index === local.length - 1} onClick={() => move(index, 1)}>
                                <ArrowDown className="size-3.5" aria-hidden />
                              </button>
                            </>
                          ) : null}
                          <button type="button" aria-label={`حذف ردیف ${toPersianDigits(index + 1)}`} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger" onClick={() => push(local.filter((x) => x.id !== r.id))}>
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </div>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {readOnly && local.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="px-3 py-6 text-center text-sm text-muted">
                  {emptyHint ?? 'موردی ثبت نشده است.'}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {invalidCount > 0 ? (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-danger">
          <CircleAlert className="size-3.5" aria-hidden />
          {toPersianDigits(invalidCount)} ردیف ناقص است و تا کامل شدن خانه‌های قرمز ذخیره نمی‌شود.
        </p>
      ) : adding ? (
        <p className="mt-2 text-xs text-muted">برای افزودن، در ردیف خالی آخر (با علامت +) تایپ یا انتخاب کنید.</p>
      ) : null}
    </div>
  );
}

/** خانهٔ فهرستی (مثلاً حاضران): متن آزاد با «،» جدا می‌شود و با خروج از خانه ثبت می‌شود. */
function ListCell({ value, onCommit, label, placeholder }: { value: string[]; onCommit: (v: string[]) => void; label: string; placeholder?: string }) {
  const joined = value.join('، ');
  const [text, setText] = useState(joined);
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : joined;
  const commit = () => {
    const next = text.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    if (next.join('|') !== value.join('|')) onCommit(next);
  };
  return (
    <input
      aria-label={label}
      className="grid-cell"
      placeholder={placeholder ?? 'با «،» جدا کنید'}
      value={shown}
      onFocus={() => {
        setText(joined);
        setFocused(true);
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
