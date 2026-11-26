import { jalaliStringToIso } from './jalali';

/**
 * اعتبارسنجی یکدست فرم‌ها به‌جای حباب‌های پیش‌فرض مرورگر.
 * - همهٔ فرم‌ها noValidate می‌شوند (حتی فرم‌هایی که بعداً ساخته می‌شوند).
 * - هنگام ارسال، خطا زیر خود فیلد با حاشیهٔ قرمز نمایش داده می‌شود و فوکوس به اولین فیلد نامعتبر می‌رود.
 * - بعد از اولین تلاش ارسال، با blur/تغییر هر فیلد دوباره بررسی می‌شود.
 * - نشانه‌گذاری دسترس‌پذیر: aria-invalid و aria-describedby.
 *
 * قواعد پشتیبانی‌شده: required، type=url (فقط http/https)، type=email، minlength، maxlength،
 * pattern (+ data-error-pattern)، data-validate="jalali"، data-after="<name>" (تاریخ نباید قبل از فیلد دیگر باشد).
 * خطاهای سمت منطق برنامه (مثل «کد تکراری») با setFieldError روی همان فیلد نشان داده می‌شوند.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

let counter = 0;

function isControl(el: Element | null): el is Control {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

function fieldLabel(el: Control): string {
  if (el.dataset.label) return el.dataset.label;
  const label = el.closest('label');
  if (!label) return el.getAttribute('aria-label') || el.name || 'این فیلد';
  let text = '';
  label.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) text += n.textContent || '';
  });
  return text.replace(/[*＊]/g, '').replace(/\s+/g, ' ').trim() || 'این فیلد';
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function valueOf(el: Control): string {
  if (el instanceof HTMLSelectElement && el.multiple) {
    return Array.from(el.selectedOptions).map((o) => o.value).join(',');
  }
  return el.value.trim();
}

/** پیام خطای فیلد یا '' اگر معتبر است. */
export function validateControl(el: Control): string {
  if (el.disabled || el.type === 'hidden' && !el.hasAttribute('required')) return '';
  const custom = el.dataset.customError;
  if (custom) return custom;
  const label = fieldLabel(el);
  const value = valueOf(el);
  if (el.required && !value) {
    return el.dataset.errorRequired || (el instanceof HTMLSelectElement ? `«${label}» را انتخاب کنید.` : `«${label}» را وارد کنید.`);
  }
  if (!value) return '';
  if (el instanceof HTMLInputElement) {
    if (el.type === 'url' && !isHttpUrl(value)) return 'نشانی معتبر با http:// یا https:// وارد کنید.';
    if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'نشانی ایمیل معتبر نیست.';
    const min = Number(el.getAttribute('minlength') || 0);
    if (min && value.length < min) return `«${label}» باید حداقل ${min.toLocaleString('fa-IR')} نویسه باشد.`;
    if (el.pattern && !new RegExp(`^(?:${el.pattern})$`, 'u').test(value)) {
      return el.dataset.errorPattern || `قالب «${label}» درست نیست.`;
    }
    if (el.dataset.validate === 'jalali' || el.hasAttribute('data-jalali-date')) {
      const iso = jalaliStringToIso(value);
      if (!iso) return 'تاریخ شمسی معتبر نیست (مثلاً ۱۴۰۵/۰۹/۰۵).';
      const afterName = el.dataset.after;
      const other = afterName ? (el.form?.elements.namedItem(afterName) as HTMLInputElement | null) : null;
      const otherIso = other ? jalaliStringToIso(other.value) : '';
      if (otherIso && iso < otherIso) {
        return el.dataset.errorAfter || `«${label}» نمی‌تواند قبل از «${fieldLabel(other as Control)}» باشد.`;
      }
    }
  }
  const max = Number(el.getAttribute('maxlength') || 0);
  if (max && value.length > max) return `«${label}» حداکثر ${max.toLocaleString('fa-IR')} نویسه است.`;
  return '';
}

function errorNode(el: Control, create: boolean): HTMLElement | null {
  const id = el.dataset.errorId;
  const existing = id ? document.getElementById(id) : null;
  if (existing || !create) return existing;
  counter += 1;
  const node = document.createElement('small');
  node.className = 'field-error';
  node.id = `field-error-${counter}`;
  node.setAttribute('role', 'alert');
  el.dataset.errorId = node.id;
  const anchor = (el.dataset.errorAnchor && document.getElementById(el.dataset.errorAnchor)) || el;
  const host = anchor.closest('label') || anchor.parentElement;
  if (host && host !== el.form) host.append(node);
  else anchor.insertAdjacentElement('afterend', node);
  return node;
}

function visualTarget(el: Control): HTMLElement {
  const anchorId = el.dataset.errorAnchor;
  return (anchorId && document.getElementById(anchorId)) || el;
}

export function showFieldError(el: Control, message: string): void {
  const target = visualTarget(el);
  const node = errorNode(el, Boolean(message));
  if (message) {
    if (node) node.textContent = message;
    target.classList.add('is-invalid');
    el.setAttribute('aria-invalid', 'true');
    if (node) {
      const describedBy = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      describedBy.add(node.id);
      el.setAttribute('aria-describedby', Array.from(describedBy).join(' '));
    }
    el.closest('label')?.classList.add('has-error');
  } else {
    node?.remove();
    delete el.dataset.errorId;
    target.classList.remove('is-invalid');
    el.removeAttribute('aria-invalid');
    el.closest('label')?.classList.remove('has-error');
  }
}

/** خطای منطقی (مثلاً تکراری بودن) را روی فیلد ثبت و نمایش می‌دهد و فوکوس را به آن می‌برد. */
export function setFieldError(form: HTMLFormElement, name: string, message: string): void {
  const el = form.elements.namedItem(name);
  const control = el instanceof RadioNodeList ? (el[0] as Control | undefined) : (el as Control | null);
  if (!control || !isControl(control)) return;
  control.dataset.customError = message;
  form.dataset.submitted = '1';
  showFieldError(control, message);
  focusControl(control);
}

export function clearFormErrors(form: HTMLFormElement): void {
  delete form.dataset.submitted;
  Array.from(form.elements).forEach((el) => {
    if (isControl(el)) {
      delete el.dataset.customError;
      showFieldError(el, '');
    }
  });
}

function focusControl(el: Control): void {
  const target = visualTarget(el);
  const details = target.closest('details');
  if (details && !details.open) details.open = true;
  const focusable = target.matches('input,select,textarea,button,[tabindex]')
    ? target
    : target.querySelector<HTMLElement>('input,button,[tabindex]');
  (focusable || target).focus({ preventScroll: false });
  target.scrollIntoView({ block: 'nearest' });
}

/** کل فرم را بررسی می‌کند؛ true یعنی معتبر. */
export function validateForm(form: HTMLFormElement): boolean {
  let first: Control | null = null;
  Array.from(form.elements).forEach((el) => {
    if (!isControl(el) || !el.name) return;
    const message = validateControl(el);
    showFieldError(el, message);
    if (message && !first) first = el;
  });
  if (first) focusControl(first);
  return !first;
}

export function installFormValidation(root: Document = document): () => void {
  const markForms = (scope: ParentNode) => {
    scope.querySelectorAll('form').forEach((f) => {
      f.noValidate = true;
    });
  };
  markForms(root);
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLFormElement) n.noValidate = true;
        else if (n instanceof HTMLElement) markForms(n);
      });
    }
  });
  observer.observe(root.body, { childList: true, subtree: true });

  // فاز capture تا قبل از هندلرهای خود فرم اجرا شود و در صورت خطا آن‌ها اصلاً اجرا نشوند.
  const onSubmit = (event: Event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    form.dataset.submitted = '1';
    if (!validateForm(form)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const recheck = (event: Event) => {
    const el = event.target as Element | null;
    if (!isControl(el) || !el.form) return;
    if (event.type === 'input' || event.type === 'change') delete el.dataset.customError;
    if (!el.form.dataset.submitted && !el.dataset.errorId) return;
    showFieldError(el, validateControl(el));
    // وابستگی تاریخ‌ها: تغییر تاریخ شروع، فیلد «بعد از» را هم به‌روز کند.
    el.form.querySelectorAll<HTMLInputElement>(`[data-after="${el.name}"]`).forEach((dep) => {
      if (el.form?.dataset.submitted) showFieldError(dep, validateControl(dep));
    });
  };
  const onReset = (event: Event) => {
    const form = event.target;
    if (form instanceof HTMLFormElement) window.setTimeout(() => clearFormErrors(form), 0);
  };
  root.addEventListener('submit', onSubmit, true);
  root.addEventListener('focusout', recheck);
  root.addEventListener('change', recheck);
  root.addEventListener('input', recheck);
  root.addEventListener('reset', onReset, true);
  return () => {
    observer.disconnect();
    root.removeEventListener('submit', onSubmit, true);
    root.removeEventListener('focusout', recheck);
    root.removeEventListener('change', recheck);
    root.removeEventListener('input', recheck);
    root.removeEventListener('reset', onReset, true);
  };
}
