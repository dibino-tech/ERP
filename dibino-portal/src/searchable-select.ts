/**
 * تبدیل همهٔ <select>های تک‌انتخابی به فیلد جست‌وجوپذیر (autocomplete).
 * select اصلی در DOM می‌ماند (مخفی) تا FormData، اعتبارسنجی و کدهای فعلی بدون تغییر کار کنند.
 * select با data-native="true" دست نمی‌خورد.
 */

let seq = 0;

const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const indexDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .trim();
}

function enhance(select: HTMLSelectElement): void {
  if (select.multiple || select.dataset.native === 'true' || select.dataset.enhanced === 'true') return;
  select.dataset.enhanced = 'true';
  seq += 1;
  const listId = `combo-list-${seq}`;
  const inputId = `combo-input-${seq}`;

  const wrap = document.createElement('span');
  wrap.className = 'combo';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = inputId;
  input.className = 'combo-input';
  input.autocomplete = 'off';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', listId);
  const toggle = document.createElement('span');
  toggle.className = 'combo-caret';
  toggle.setAttribute('aria-hidden', 'true');
  toggle.textContent = '⌄';
  const list = document.createElement('ul');
  list.className = 'combo-list';
  list.id = listId;
  list.setAttribute('role', 'listbox');
  list.hidden = true;

  select.classList.add('combo-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  select.dataset.errorAnchor = inputId;
  select.insertAdjacentElement('afterend', wrap);
  wrap.append(input, toggle, list);

  let active = -1;
  let filtered: HTMLOptionElement[] = [];

  const placeholderOf = () =>
    select.dataset.placeholder ||
    Array.from(select.options).find((o) => o.value === '')?.textContent?.trim() ||
    'انتخاب کنید';

  const syncFromSelect = () => {
    const opt = select.selectedOptions[0];
    input.value = opt && opt.value !== '' ? (opt.textContent || '').trim() : '';
    input.placeholder = placeholderOf();
    input.disabled = select.disabled;
  };

  const render = (query: string) => {
    const q = normalize(query);
    filtered = Array.from(select.options).filter(
      (o) => !o.disabled && (o.value !== '' || !select.required) && (!q || normalize(o.textContent || '').includes(q)),
    );
    active = Math.max(0, filtered.findIndex((o) => o.selected));
    list.innerHTML = '';
    if (!filtered.length) {
      const li = document.createElement('li');
      li.className = 'combo-empty';
      li.textContent = select.dataset.emptyText || 'موردی پیدا نشد';
      list.append(li);
    }
    filtered.forEach((o, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.id = `${listId}-${i}`;
      li.textContent = (o.textContent || '').trim() || '—';
      li.dataset.index = String(i);
      if (o.selected) li.setAttribute('aria-selected', 'true');
      if (i === active) li.classList.add('is-active');
      list.append(li);
    });
    if (filtered[active]) input.setAttribute('aria-activedescendant', `${listId}-${active}`);
  };

  const open = (query = '') => {
    if (select.disabled) return;
    render(query);
    list.hidden = false;
    wrap.classList.add('is-open');
    input.setAttribute('aria-expanded', 'true');
  };
  const close = () => {
    list.hidden = true;
    wrap.classList.remove('is-open');
    input.setAttribute('aria-expanded', 'false');
    syncFromSelect();
  };
  const choose = (opt: HTMLOptionElement | undefined) => {
    if (!opt) return;
    valueDescriptor?.set?.call(select, opt.value);
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  };
  const highlight = (next: number) => {
    if (!filtered.length) return;
    active = (next + filtered.length) % filtered.length;
    list.querySelectorAll('li').forEach((li, i) => li.classList.toggle('is-active', i === active));
    input.setAttribute('aria-activedescendant', `${listId}-${active}`);
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  };

  input.addEventListener('focus', () => {
    input.select();
    open('');
  });
  input.addEventListener('click', () => {
    if (list.hidden) open('');
  });
  input.addEventListener('input', () => open(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (list.hidden) open('');
      else highlight(active + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(active - 1);
    } else if (e.key === 'Enter') {
      if (!list.hidden) {
        e.preventDefault();
        choose(filtered[active]);
      }
    } else if (e.key === 'Escape') {
      if (!list.hidden) {
        e.stopPropagation();
        close();
      }
    } else if (e.key === 'Tab') {
      close();
    }
  });
  input.addEventListener('blur', () => window.setTimeout(close, 120));
  list.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-index]');
    if (li) choose(filtered[Number(li.dataset.index)]);
  });
  toggle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (list.hidden) input.focus();
    else close();
  });

  // همگام‌سازی وقتی کد برنامه value را مستقیم عوض می‌کند یا گزینه‌ها دوباره ساخته می‌شوند.
  Object.defineProperty(select, 'value', {
    configurable: true,
    get: () => valueDescriptor?.get?.call(select),
    set: (v: string) => {
      valueDescriptor?.set?.call(select, v);
      syncFromSelect();
    },
  });
  Object.defineProperty(select, 'selectedIndex', {
    configurable: true,
    get: () => indexDescriptor?.get?.call(select),
    set: (v: number) => {
      indexDescriptor?.set?.call(select, v);
      syncFromSelect();
    },
  });
  new MutationObserver(syncFromSelect).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  select.addEventListener('change', syncFromSelect);
  select.form?.addEventListener('reset', () => window.setTimeout(syncFromSelect, 0));
  // کلیک روی برچسب، فوکوس را به فیلد جست‌وجو ببرد.
  select.addEventListener('focus', () => input.focus());
  syncFromSelect();
}

export function installSearchableSelects(root: Document = document): () => void {
  const scan = (scope: ParentNode) => scope.querySelectorAll('select').forEach((s) => enhance(s));
  scan(root);
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLSelectElement) enhance(n);
        else if (n instanceof HTMLElement && n.querySelector('select')) scan(n);
      });
    }
  });
  observer.observe(root.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
