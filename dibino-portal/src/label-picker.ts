import { escapeHtml, sanitizeLabelColor } from './sanitize';
import type { WorkspaceLabel } from './types';

/**
 * انتخاب چندبرچسب به‌صورت چیپ + جست‌وجو (به‌جای select multiple و Ctrl).
 * مقدارها در inputهای مخفی با نام داده‌شده نگه داشته می‌شوند تا FormData.getAll کار کند.
 */
export interface LabelPickerOptions {
  name?: string;
  labels: () => WorkspaceLabel[];
  value: string[];
  onChange?: (value: string[]) => void;
  emptyHint?: string;
}

export interface LabelPicker {
  getValue(): string[];
  setValue(value: string[]): void;
  refresh(): void;
  focus(): void;
}

let seq = 0;

export function createLabelPicker(host: HTMLElement, opts: LabelPickerOptions): LabelPicker {
  seq += 1;
  const listId = `label-picker-list-${seq}`;
  let value = [...opts.value];
  let active = 0;
  host.classList.add('label-picker');
  host.innerHTML = `
    <div class="label-picker-box">
      <span class="label-picker-chips"></span>
      <input type="text" class="label-picker-input" autocomplete="off" role="combobox"
        aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}" placeholder="جست‌وجو یا انتخاب برچسب…" />
    </div>
    <ul class="combo-list label-picker-list" id="${listId}" role="listbox" aria-multiselectable="true" hidden></ul>
    <span class="label-picker-values"></span>`;
  const chips = host.querySelector<HTMLElement>('.label-picker-chips') as HTMLElement;
  const input = host.querySelector<HTMLInputElement>('.label-picker-input') as HTMLInputElement;
  const list = host.querySelector<HTMLUListElement>('.label-picker-list') as HTMLUListElement;
  const values = host.querySelector<HTMLElement>('.label-picker-values') as HTMLElement;

  const colorOf = (name: string) =>
    sanitizeLabelColor(opts.labels().find((l) => l.name === name)?.color ?? 'orange');

  const renderChips = () => {
    chips.innerHTML = value
      .map(
        (name) =>
          `<span class="label label-${colorOf(name)} picker-chip"><i></i>${escapeHtml(name)}<button type="button" data-remove="${escapeHtml(name)}" aria-label="حذف برچسب ${escapeHtml(name)}">×</button></span>`,
      )
      .join('');
    values.innerHTML = opts.name
      ? value.map((v) => `<input type="hidden" name="${escapeHtml(opts.name ?? '')}" value="${escapeHtml(v)}">`).join('')
      : '';
  };

  const options = () => {
    const q = input.value.trim().toLowerCase();
    return opts.labels().filter((l) => !q || l.name.toLowerCase().includes(q));
  };

  const renderList = () => {
    const items = options();
    if (!opts.labels().length) {
      list.innerHTML = `<li class="combo-empty">${escapeHtml(opts.emptyHint || 'هنوز برچسبی تعریف نشده است؛ از «تنظیمات و برچسب‌ها» بسازید.')}</li>`;
      return;
    }
    if (!items.length) {
      list.innerHTML = '<li class="combo-empty">برچسبی با این عبارت پیدا نشد</li>';
      return;
    }
    active = Math.min(active, items.length - 1);
    list.innerHTML = items
      .map((l, i) => {
        const selected = value.includes(l.name);
        return `<li role="option" data-name="${escapeHtml(l.name)}" aria-selected="${selected}" class="${i === active ? 'is-active' : ''}">
          <span class="picker-check">${selected ? '✓' : ''}</span>
          <span class="label label-${sanitizeLabelColor(l.color)}"><i></i>${escapeHtml(l.name)}</span></li>`;
      })
      .join('');
  };

  const setOpen = (open: boolean) => {
    list.hidden = !open;
    host.classList.toggle('is-open', open);
    input.setAttribute('aria-expanded', String(open));
    if (open) renderList();
  };

  const toggleValue = (name: string) => {
    value = value.includes(name) ? value.filter((v) => v !== name) : [...value, name];
    renderChips();
    renderList();
    opts.onChange?.([...value]);
  };

  input.addEventListener('focus', () => setOpen(true));
  input.addEventListener('input', () => {
    active = 0;
    setOpen(true);
  });
  input.addEventListener('blur', () => window.setTimeout(() => setOpen(false), 120));
  input.addEventListener('keydown', (e) => {
    const items = options();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) setOpen(true);
      if (items.length) active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      renderList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = items[active];
      if (item) {
        toggleValue(item.name);
        input.value = '';
      }
    } else if (e.key === 'Backspace' && !input.value && value.length) {
      toggleValue(value[value.length - 1] as string);
    } else if (e.key === 'Escape' && !list.hidden) {
      e.stopPropagation();
      setOpen(false);
    }
  });
  list.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-name]');
    if (li?.dataset.name) toggleValue(li.dataset.name);
  });
  chips.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-remove]');
    if (btn?.dataset.remove) toggleValue(btn.dataset.remove);
  });
  host.querySelector('.label-picker-box')?.addEventListener('mousedown', (e) => {
    if (e.target === e.currentTarget) {
      e.preventDefault();
      input.focus();
    }
  });

  renderChips();
  return {
    getValue: () => [...value],
    setValue: (next) => {
      value = [...next];
      renderChips();
    },
    refresh: () => {
      renderChips();
      if (!list.hidden) renderList();
    },
    focus: () => input.focus(),
  };
}
