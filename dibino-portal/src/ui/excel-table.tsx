'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from 'lucide-react';
import { createProjectId } from '../project-domain';
import { toPersianDigits } from '../jalali';
import type { Option } from '../labels';
import { Combobox } from './combobox';
import { JalaliInput } from './jalali-input';
import { cx } from './primitives';
import { MOBILE_QUERY, useIsMobile, useMediaQuery } from './use-mobile';

export interface GridColumn<T> {
  key: keyof T & string;
  label: string;
  type?: 'text' | 'password' | 'date' | 'datetime' | 'select' | 'url' | 'number' | 'list';
  options?: Option[];
  width?: string;
  required?: boolean;
  readOnly?: boolean;
  /** نمایش فقط‌خواندنی سفارشی (مثلاً ستون هشدار). */
  render?: (row: T) => ReactNode;
  /** نمایش تزئینی مقدار در حالت ویرایش، تا وقتی خانه فوکوس ندارد (مثلاً pill وضعیت). با فوکوس، ویرایشگر خود خانه دیده می‌شود. */
  adorn?: (row: T) => ReactNode;
  placeholder?: string;
  /** در حالت fit: پهنای ستون (مثلاً '18%' یا '7rem'). */
  fitWidth?: string;
  /** جهت متن خانه (مثلاً 'ltr' برای ایمیل و تلفن). */
  dir?: 'ltr' | 'rtl';
  /** @deprecated متن ستون‌های اصلی همیشه کامل و چندخطی نمایش داده می‌شود؛ این گزینه دیگر متن را نمی‌بُرد. */
  clamp?: boolean;
  /** ستون متن اصلی (عنوان، اقدام، توضیح، یادداشت): همیشه به‌صورت textarea چندخطیِ خودبزرگ‌شونده نمایش داده می‌شود. */
  multiline?: boolean;
  /** پیشنهادهای تایپ (datalist) برای ستون متنی آزاد؛ مقدار دلخواه هم پذیرفته می‌شود. */
  suggestions?: readonly string[];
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
  className,
  highlightNew = false,
  cardQuery,
  rowClassName,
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
  /** کلاس اضافه روی ریشهٔ جدول. */
  className?: string;
  /** ردیف‌هایی که بعد از اولین نمایش اضافه می‌شوند کوتاه هایلایت می‌شوند. */
  highlightNew?: boolean;
  /** media query که در آن به‌جای جدول، نمای کارتی نمایش داده می‌شود (پیش‌فرض: موبایل زیر ۷۶۸px). */
  cardQuery?: string;
  /** کلاس اضافی برای هر ردیف غیرپیش‌نویس (در هر دو نمای جدول دسکتاپ و کارت موبایل). */
  rowClassName?: (row: T) => string | undefined;
}) {
  const mobileDefault = useIsMobile();
  const cardMatch = useMediaQuery(cardQuery ?? MOBILE_QUERY);
  const isMobile = cardQuery ? cardMatch : mobileDefault;
  const editable = columns.filter((c) => !c.render && !c.readOnly);
  const isValidRow = (r: T): boolean =>
    columns.every((c) => {
      const v = (r as unknown as Row)[c.key];
      if (c.required && isBlank(v)) return false;
      if (c.type === 'url' && typeof v === 'string' && !validUrl(v)) return false;
      return true;
    });

  const [local, setLocal] = useState<T[]>(rows);
  const seenIds = useRef<Set<string> | null>(null);
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!highlightNew) return;
    const ids = local.map((r) => r.id);
    if (seenIds.current === null) {
      seenIds.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seenIds.current!.has(id));
    ids.forEach((id) => seenIds.current!.add(id));
    if (fresh.length) setNewIds((prev) => new Set([...prev, ...fresh]));
  }, [local, highlightNew]);
  const [draft, setDraft] = useState<T>(createRow);
  const lastSent = useRef<string>(JSON.stringify(rows));

  useEffect(() => {
    const incoming = JSON.stringify(rows);
    if (incoming === lastSent.current) return;
    // اگر تنها تفاوت، فاصلهٔ ابتدا/انتهای متن‌ها باشد (مثلاً سرور بعد از ذخیره trim کرده)، متنی که کاربر در حال تایپ است
    // (مثل Space بین کلمات) نباید پاک شود.
    const trimmed = (s: string) => JSON.stringify(JSON.parse(s), (_k, v: unknown) => (typeof v === 'string' ? v.trim() : v));
    if (trimmed(incoming) === trimmed(lastSent.current)) return;
    lastSent.current = incoming;
    setLocal((prev) => {
      const ids = new Set(rows.map((r) => r.id));
      const pending = prev.filter((r) => !ids.has(r.id) && !isValidRow(r));
      return [...rows, ...pending];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  // موبایل: کارت ردیف تازه پیش‌فرض بسته است و با دکمهٔ «افزودن» باز می‌شود (دسکتاپ همیشه ردیف خالی آخر را دارد).
  const [draftOpen, setDraftOpen] = useState(false);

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
      setDraftOpen(false); // موبایل: کارت پرشده همان‌جا ردیف عادی می‌شود و کارت تازهٔ بعدی پشت دکمهٔ «افزودن» می‌ماند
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

  const suggestBase = useId();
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

  /** ویرایشگر یک خانه؛ variant='cell' برای جدول دسکتاپ و 'field' برای کارت موبایل. */
  const editor = (c: GridColumn<T>, r: T, isDraft: boolean, index: number, variant: 'cell' | 'field'): ReactNode => {
    const suggestId = c.suggestions?.length ? `${suggestBase}-${c.key}-${isDraft ? 'new' : r.id}` : undefined;
    const row = r as unknown as Row;
    const v = row[c.key];
    const label = `${c.label} ردیف ${toPersianDigits(index + 1)}`;
    const fieldName = `${c.key}-${isDraft ? 'new' : r.id}`;
    const invalid = cellInvalid(c, r, isDraft);
    const inputClass = variant === 'cell' ? 'grid-cell' : 'field';
    if (c.type === 'select') {
      return <Combobox variant={variant} label={label} value={String(v ?? '')} options={c.options ?? []} onChange={(nv) => setCell(r.id, c.key, nv)} invalid={invalid} placeholder={isDraft ? c.placeholder ?? draftDefaultLabel(c) : c.placeholder ?? 'انتخاب'} />;
    }
    if (c.type === 'date') {
      return <JalaliInput variant={variant} label={label} value={String(v ?? '')} onChange={(nv) => setCell(r.id, c.key, nv)} invalid={invalid} />;
    }
    if (c.type === 'datetime') {
      return (
        <div className={cx('flex items-center', variant === 'field' && 'gap-2')}>
          <div className="min-w-0 flex-1">
            <JalaliInput variant={variant} label={`${label} (تاریخ)`} value={String(v ?? '').slice(0, 10)} invalid={invalid} onChange={(d) => setCell(r.id, c.key, d ? `${d}T${String(v ?? '').slice(11, 16) || '10:00'}` : '')} />
          </div>
          <input
            type="time"
            name={`${fieldName}-time`}
            aria-label={`${label} (ساعت)`}
            dir="ltr"
            className={variant === 'cell' ? 'grid-cell !w-[96px] shrink-0 border-s border-line' : 'field !w-[120px] shrink-0'}
            value={String(v ?? '').slice(11, 16)}
            disabled={!String(v ?? '').slice(0, 10)}
            onChange={(e) => setCell(r.id, c.key, `${String(v ?? '').slice(0, 10)}T${e.target.value || '00:00'}`)}
          />
        </div>
      );
    }
    if (c.type === 'list') {
      return <ListCell className={inputClass} label={label} value={Array.isArray(v) ? (v as string[]) : []} placeholder={c.placeholder} onCommit={(nv) => setCell(r.id, c.key, nv)} />;
    }
    const singleLine = c.type === 'password' || c.type === 'number' || Boolean(c.adorn);
    if (!singleLine) {
      // متن اصلی: textarea خودبزرگ‌شونده تا متن کامل در چند خط دیده شود (input تک‌خطی متن بلند را پنهان می‌کرد).
      return (
        <>
        <AutoGrowTextarea
          name={fieldName}
          label={label}
          invalid={invalid}
          className={cx(inputClass, 'grid-text')}
          dir={c.dir ?? (c.type === 'url' ? 'ltr' : undefined)}
          placeholder={isDraft && c === editable[0] ? c.placeholder ?? 'برای افزودن ردیف تایپ کنید…' : c.placeholder}
          value={String(v ?? '')}
          onChange={(nv) => setCell(r.id, c.key, nv)}
        />
        </>
      );
    }
    return (
      <>
      <input
        name={fieldName}
        list={suggestId}
        type={c.type === 'password' ? 'password' : 'text'}
        autoComplete={c.type === 'password' ? 'new-password' : undefined}
        aria-label={label}
        aria-invalid={invalid || undefined}
        className={inputClass}
        dir={c.dir ?? (c.type === 'url' || c.type === 'password' ? 'ltr' : undefined)}
        title={c.dir === 'ltr' && v && c.type !== 'password' ? String(v) : undefined}
        inputMode={c.type === 'number' ? 'numeric' : c.type === 'url' ? 'url' : undefined}
        placeholder={isDraft && c === editable[0] ? c.placeholder ?? 'برای افزودن ردیف تایپ کنید…' : c.placeholder}
        value={String(v ?? '')}
        onChange={(e) => setCell(r.id, c.key, c.type === 'number' ? e.target.value.replace(/[^\d۰-۹]/g, '') : e.target.value)}
      />
      {suggestId ? (
        <datalist id={suggestId}>
          {c.suggestions!.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}
      </>
    );
  };

  /** نمایش فقط‌خواندنی یک خانه. */
  const display = (c: GridColumn<T>, r: T, index: number): ReactNode => {
    const v = (r as unknown as Row)[c.key];
    const shown = c.options ? c.options.find((o) => o.value === v)?.label ?? String(v ?? '') : Array.isArray(v) ? v.join('، ') : String(v ?? '');
    if (c.type === 'date') return <JalaliInput value={String(v ?? '')} onChange={() => undefined} label={`${c.label} ردیف ${toPersianDigits(index + 1)}`} variant="cell" disabled />;
    if (!shown) return <span className="text-muted">—</span>;
    return <span className="block whitespace-pre-wrap break-words leading-relaxed" dir={c.dir}>{shown}</span>;
  };

  const rowActions = (r: T, index: number): ReactNode => (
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
      <button type="button" aria-label={`حذف ردیف ${toPersianDigits(index + 1)}`} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger lg:max-xl:size-10 md:max-lg:size-10 max-md:size-10" onClick={() => push(local.filter((x) => x.id !== r.id))}>
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </div>
  );

  const footer = invalidCount > 0 ? (
    <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-danger">
      <CircleAlert className="size-3.5" aria-hidden />
      {toPersianDigits(invalidCount)} ردیف ناقص است و تا کامل شدن خانه‌های قرمز ذخیره نمی‌شود.
    </p>
  ) : adding && !isMobile ? (
    <p className="mt-2 text-xs text-muted">برای افزودن، در ردیف خالی آخر (با علامت +) تایپ یا انتخاب کنید.</p>
  ) : null;

  if (isMobile) {
    // موبایل: هر ردیف یک کارت با همهٔ ستون‌ها (برچسب + مقدار/ویرایشگر)؛ کارت خالی آخر راه افزودن است.
    return (
      <div className={className}>
        <ul className="flex flex-col gap-2.5" aria-label={caption} data-testid="excel-cards">
          {all.map((r, index) => {
            const isDraft = adding && r.id === draft.id;
            if (isDraft && !draftOpen) return null;
            return (
              <li
                key={r.id}
                className={cx('rounded-tile border p-3.5', isDraft ? 'excel-draft border-dashed border-line bg-surface-2/30' : 'border-line bg-surface-2/40', !isDraft && rowClassName?.(r), newIds.has(r.id) && 'pd-new-row')}
                data-draft={isDraft || undefined}
                data-testid="excel-card"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                    {isDraft ? <Plus className="size-3.5" aria-hidden /> : null}
                    {isDraft ? 'ردیف تازه' : `ردیف ${toPersianDigits(index + 1)}`}
                  </span>
                  {!isDraft && columns.some((c) => c.adorn) ? (
                    <span className="pd-card-tags flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      {columns.filter((c) => c.adorn).map((c) => (
                        <span key={c.key} className="contents">{c.adorn!(r)}</span>
                      ))}
                    </span>
                  ) : null}
                  {!readOnly && !isDraft ? rowActions(r, index) : null}
                  {isDraft ? (
                    <button type="button" className="text-xs font-semibold text-muted hover:text-fg" onClick={() => setDraftOpen(false)} data-testid="excel-add-cancel">
                      بستن
                    </button>
                  ) : null}
                </div>
                <dl className="grid gap-2.5">
                  {columns.map((c) => {
                    if (isDraft && c.render) return null;
                    const ro = readOnly || c.readOnly || Boolean(c.render);
                    return (
                      <div key={c.key} className="flex min-w-0 flex-col gap-1">
                        <dt className="text-xs font-semibold text-muted">
                          {c.label}
                          {c.required && !ro ? <span className="text-danger"> *</span> : null}
                        </dt>
                        <dd className="min-w-0 break-words text-sm">
                          {c.render ? c.render(r) : ro ? display(c, r, index) : editor(c, r, isDraft, index, 'field')}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </li>
            );
          })}
          {readOnly && local.length === 0 ? <li className="rounded-2xl border border-line px-3 py-6 text-center text-sm text-muted">{emptyHint ?? 'موردی ثبت نشده است.'}</li> : null}
        </ul>
        {adding && !draftOpen ? (
          <button
            type="button"
            className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line text-sm font-semibold text-accent hover:bg-accent-soft"
            onClick={() => setDraftOpen(true)}
            data-testid="excel-add"
          >
            <Plus className="size-4" aria-hidden />
            افزودن
          </button>
        ) : null}
        {footer}
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="relative overflow-x-auto rounded-2xl border border-line">
        <table className={cx('w-full border-collapse text-sm', fit ? 'min-w-[900px] table-fixed xl:min-w-0' : 'min-w-max')}>
          {fit ? (
            <colgroup>
              <col style={{ width: '2.5rem' }} />
              {columns.map((c) => (
                <col key={c.key} style={c.fitWidth ? { width: c.fitWidth } : undefined} />
              ))}
              {!readOnly ? <col style={{ width: reorderable ? '6rem' : '2.75rem' }} /> : null}
            </colgroup>
          ) : null}
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="bg-surface-2 text-xs text-muted">
              <th scope="col" className="w-10 px-2 py-2 text-center font-semibold">#</th>
              {columns.map((c) => (
                <th key={c.key} scope="col" className="whitespace-normal break-words px-2.5 py-2 text-start align-bottom font-semibold" style={fit ? undefined : { minWidth: c.width ?? (isPrimaryText(c) ? '240px' : '140px') }}>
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
              return (
                <tr key={r.id} className={cx('border-t border-line', isDraft ? 'excel-draft border-dashed bg-surface-2/30' : 'hover:bg-accent-soft/40', !isDraft && rowClassName?.(r), newIds.has(r.id) && 'pd-new-row')} data-draft={isDraft || undefined}>
                  <td className="px-2 pt-3 text-center align-top text-xs text-muted">{isDraft ? <Plus className="mx-auto size-3.5 opacity-60" aria-label="ردیف تازه" /> : toPersianDigits(index + 1)}</td>
                  {columns.map((c) => {
                    if (c.render) {
                      return (
                        <td key={c.key} className="whitespace-normal break-words px-2.5 py-2.5 align-top leading-relaxed">
                          {isDraft ? null : c.render(r)}
                        </td>
                      );
                    }
                    if (readOnly || c.readOnly) {
                      return (
                        <td key={c.key} className="whitespace-normal break-words px-2.5 py-2.5 align-top leading-relaxed">
                          {display(c, r, index)}
                        </td>
                      );
                    }
                    return (
                      <td key={c.key} className={cx('p-0', c.adorn && !isDraft ? 'pd-adorn-cell align-middle' : 'align-top')}>
                        {c.adorn && !isDraft ? <span className="pd-adorn" aria-hidden>{c.adorn(r)}</span> : null}
                        {editor(c, r, isDraft, index, 'cell')}
                      </td>
                    );
                  })}
                  {!readOnly ? <td className="px-1 pt-1.5 align-top">{isDraft ? null : rowActions(r, index)}</td> : null}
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
      {footer}
    </div>
  );
}

/** خانهٔ فهرستی (مثلاً حاضران): متن آزاد با «،» جدا می‌شود و با خروج از خانه ثبت می‌شود. */
function ListCell({ value, onCommit, label, placeholder, className = 'grid-cell' }: { value: string[]; onCommit: (v: string[]) => void; label: string; placeholder?: string; className?: string }) {
  const name = useId();
  const joined = value.join('، ');
  const [text, setText] = useState(joined);
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : joined;
  const commit = () => {
    const next = text.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    if (next.join('|') !== value.join('|')) onCommit(next);
  };
  return (
    <AutoGrowTextarea
      name={`list${name}`}
      aria-label={label}
      className={className}
      placeholder={placeholder ?? 'با «،» جدا کنید'}
      value={shown}
      onFocus={() => {
        setText(joined);
        setFocused(true);
      }}
      label={label}
      onChange={(nv) => setText(nv)}
      commitOnEnter
      onBlur={() => {
        setFocused(false);
        commit();
      }}
    />
  );
}

/** ستون متن اصلی: متن/نشانی/فهرست آزاد (نه عدد، رمز، تاریخ، انتخاب یا ستون دارای نمایش تزئینی). */
function isPrimaryText<T>(c: GridColumn<T>): boolean {
  if (c.render || c.adorn) return false;
  const t = c.type ?? 'text';
  return t === 'text' || t === 'url' || t === 'list' || Boolean(c.multiline);
}

/**
 * textarea خودبزرگ‌شونده برای خانه‌های متنی جدول: از یک خط شروع می‌شود و با متن بلند می‌شود تا کل متن
 * بدون اسکرول داخلی و بدون بریدگی دیده شود. Enter مثل input قبلی خط تازه نمی‌سازد (Shift+Enter خط تازه)،
 * پس رفتار صفحه‌کلید جدول عوض نمی‌شود.
 */
function AutoGrowTextarea({
  value,
  onChange,
  name,
  label,
  invalid,
  className,
  dir,
  placeholder,
  commitOnEnter,
  onFocus,
  onBlur,
}: {
  value: string;
  onChange: (v: string) => void;
  name: string;
  label: string;
  invalid?: boolean;
  className?: string;
  dir?: 'ltr' | 'rtl';
  placeholder?: string;
  commitOnEnter?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    // scrollHeight بدون border است؛ border را اضافه کن تا اسکرول داخلی نیفتد.
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + border}px`;
  }, []);
  useLayoutEffect(() => {
    resize();
  }, [value, resize]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let lastWidth = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== lastWidth) {
        lastWidth = el.clientWidth;
        resize();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [resize]);
  return (
    <textarea
      ref={ref}
      rows={1}
      name={name}
      aria-label={label}
      aria-invalid={invalid || undefined}
      className={className}
      dir={dir}
      placeholder={placeholder}
      value={value}
      onFocus={onFocus}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (commitOnEnter) (e.target as HTMLTextAreaElement).blur();
        }
      }}
    />
  );
}

