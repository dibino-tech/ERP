const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
] as const;

export const JALALI_WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function toLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

export function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    div(gy2 + 3, 4) -
    div(gy2 + 99, 100) +
    div(gy2 + 399, 400) +
    gd +
    (gdm[gm - 1] ?? 0);
  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  const jyAdj = jy + 1595;
  let days =
    -355668 +
    365 * jyAdj +
    div(jyAdj, 33) * 8 +
    div((jyAdj % 33) + 3, 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const salA = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  while (gm <= 12 && gd > (salA[gm] ?? 0)) {
    gd -= salA[gm] ?? 0;
    gm++;
  }
  return [gy, gm, gd];
}

export function isJalaliLeapYear(jy: number): boolean {
  const [gy1, gm1, gd1] = jalaliToGregorian(jy, 12, 29);
  const next = new Date(Date.UTC(gy1, gm1 - 1, gd1 + 1));
  const [ny] = gregorianToJalali(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  return ny === jy;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function getTodayIsoTehran(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isoToJalaliString(iso: string): string {
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const [jy, jm, jd] = gregorianToJalali(Number(match[1]), Number(match[2]), Number(match[3]));
  return toPersianDigits(`${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
}

export function jalaliStringToIso(input: string): string {
  const normalized = toLatinDigits(input).trim();
  if (!normalized) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const match = normalized.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
  if (!match) return '';
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (jy < 1200 || jy > 1600 || jm < 1 || jm > 12 || jd < 1 || jd > jalaliMonthLength(jy, jm)) {
    return '';
  }
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

export function formatJalaliHuman(value: string): string {
  if (!value) return '—';
  const trimmed = value.trim();
  const timeMatch = trimmed.match(/T(\d{2}:\d{2})/);
  const iso = jalaliStringToIso(trimmed) || trimmed.slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return trimmed;
  const [jy, jm, jd] = gregorianToJalali(Number(match[1]), Number(match[2]), Number(match[3]));
  const base = `${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1] ?? ''} ${toPersianDigits(jy)}`;
  return timeMatch ? `${base} · ${toPersianDigits(timeMatch[1] ?? '')}` : base;
}

export function getCurrentPersianYear(now = new Date()): string {
  const [gy, gm, gd] = getTodayIsoTehran(now).split('-').map(Number);
  if (!gy || !gm || !gd) return '1405';
  const [jy] = gregorianToJalali(gy, gm, gd);
  return String(jy);
}

export function attachJalaliPicker(root: Document | HTMLElement = document): () => void {
  let popover: HTMLDivElement | null = null;
  let activeInput: HTMLInputElement | null = null;
  let viewYear = Number(getCurrentPersianYear());
  let viewMonth = 1;

  const close = () => {
    popover?.remove();
    popover = null;
    activeInput = null;
  };

  const renderCalendar = () => {
    if (!popover || !activeInput) return;
    const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
    const [gy, gm, gd] = jalaliToGregorian(viewYear, viewMonth, 1);
    const jsDay = new Date(gy, gm - 1, gd).getDay();
    const startOffset = (jsDay + 1) % 7;

    const cells: string[] = [];
    for (let i = 0; i < startOffset; i++) cells.push('<span class="jp-empty"></span>');
    for (let d = 1; d <= daysInMonth; d++) {
      const value = toPersianDigits(`${viewYear}/${String(viewMonth).padStart(2, '0')}/${String(d).padStart(2, '0')}`);
      const selected = activeInput.value.trim() === value ? ' is-selected' : '';
      cells.push(`<button type="button" class="jp-day${selected}" data-jp-day="${d}">${toPersianDigits(d)}</button>`);
    }

    popover.innerHTML = `
      <div class="jp-header">
        <button type="button" data-jp-nav="-1" aria-label="ماه قبل">›</button>
        <strong>${JALALI_MONTHS[viewMonth - 1] ?? ''} ${toPersianDigits(viewYear)}</strong>
        <button type="button" data-jp-nav="1" aria-label="ماه بعد">‹</button>
      </div>
      <div class="jp-weekdays">${JALALI_WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="jp-grid">${cells.join('')}</div>
      <div class="jp-footer">
        <button type="button" data-jp-today>امروز</button>
        <button type="button" data-jp-clear>پاک کردن</button>
      </div>
    `;
  };

  const positionPopover = (target: HTMLInputElement) => {
    if (!popover) return;
    const rect = target.getBoundingClientRect();
    const popHeight = 295;
    const popWidth = 252;
    const top = rect.bottom + popHeight > window.innerHeight
      ? Math.max(12, rect.top - popHeight - 6)
      : rect.bottom + 6;
    const left = Math.max(12, Math.min(window.innerWidth - popWidth - 12, rect.left));
    popover.style.top = `${top}px`;
    popover.style.left = `${left}px`;
  };

  const onFocusIn = (event: Event) => {
    const target = event.target as HTMLElement | null;
    if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-jalali-date')) {
      // با رفتن فوکوس به فیلد دیگر (مثلاً با Tab) تقویم بسته شود و روی دکمه‌ها نیفتد.
      if (popover && target && !popover.contains(target)) close();
      return;
    }
    activeInput = target;
    const parsedIso = jalaliStringToIso(target.value);
    const refIso = parsedIso || getTodayIsoTehran();
    const [gy, gm, gd] = refIso.split('-').map(Number);
    const [jy, jm] = gregorianToJalali(gy || 2026, gm || 1, gd || 1);
    viewYear = jy;
    viewMonth = jm;

    popover?.remove();
    popover = document.createElement('div');
    popover.className = 'jalali-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'انتخاب تاریخ شمسی');
    document.body.append(popover);
    positionPopover(target);
    renderCalendar();
  };

  const onClick = (event: MouseEvent) => {
    const el = event.target as HTMLElement | null;
    if (!popover || !activeInput) return;
    if (el && (popover.contains(el) || el === activeInput)) {
      const nav = el.closest<HTMLButtonElement>('[data-jp-nav]');
      if (nav) {
        viewMonth += Number(nav.dataset.jpNav);
        if (viewMonth < 1) { viewMonth = 12; viewYear--; }
        if (viewMonth > 12) { viewMonth = 1; viewYear++; }
        renderCalendar();
        return;
      }
      const dayBtn = el.closest<HTMLButtonElement>('[data-jp-day]');
      if (dayBtn) {
        const d = Number(dayBtn.dataset.jpDay);
        activeInput.value = toPersianDigits(`${viewYear}/${String(viewMonth).padStart(2, '0')}/${String(d).padStart(2, '0')}`);
        activeInput.dispatchEvent(new Event('change', { bubbles: true }));
        close();
        return;
      }
      if (el.closest('[data-jp-today]')) {
        activeInput.value = isoToJalaliString(getTodayIsoTehran());
        activeInput.dispatchEvent(new Event('change', { bubbles: true }));
        close();
        return;
      }
      if (el.closest('[data-jp-clear]')) {
        activeInput.value = '';
        activeInput.dispatchEvent(new Event('change', { bubbles: true }));
        close();
      }
      return;
    }
    close();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && popover) {
      close();
    }
  };

  root.addEventListener('focusin', onFocusIn);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    root.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKeyDown);
    close();
  };
}
