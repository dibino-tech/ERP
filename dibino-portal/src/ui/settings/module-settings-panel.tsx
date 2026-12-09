'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, SlidersHorizontal, Star } from 'lucide-react';
import { createDefaultModuleSettings, MODULE_GROUP_LABELS } from '../../erp-domain';
import type { ModuleOptionGroupKey } from '../../erp-domain';
import type { HrOptionItem } from '../../hr-domain';
import { toPersianDigits } from '../../jalali';
import { createProjectId } from '../../project-domain';
import { Badge, Button, cx, Field, IconButton, Section, Segmented } from '../primitives';
import { useWorkspace } from '../workspace-context';

export function ModuleSettingsPanel({
  title,
  groups,
}: {
  title: string;
  groups: ModuleOptionGroupKey[];
}) {
  const { workspace, update } = useWorkspace();
  const [group, setGroup] = useState<ModuleOptionGroupKey>(groups[0]!);
  const [newLabel, setNewLabel] = useState('');
  const [error, setError] = useState('');

  const modSettings = workspace.moduleSettings ?? createDefaultModuleSettings();
  const activeGroup = groups.includes(group) ? group : groups[0]!;
  const items = [...(modSettings[activeGroup] ?? [])].sort((a, b) => a.order - b.order);

  const mutateGroup = (fn: (list: HrOptionItem[]) => HrOptionItem[]) => {
    update((ws) => {
      ws.moduleSettings ??= createDefaultModuleSettings();
      const next = fn([...(ws.moduleSettings[activeGroup] ?? [])].sort((a, b) => a.order - b.order));
      ws.moduleSettings[activeGroup] = next.map((item, idx) => ({ ...item, order: idx }));
    });
  };

  const addOption = () => {
    const trimmed = newLabel.trim();
    if (!trimmed) return setError('عنوان گزینه الزامی است.');
    if (items.some((x) => x.label === trimmed)) return setError('این گزینه قبلاً ثبت شده است.');
    setError('');
    mutateGroup((list) => [
      ...list,
      { id: createProjectId(), label: trimmed, order: list.length, active: true, isDefault: false },
    ]);
    setNewLabel('');
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    mutateGroup((list) => {
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      if (item) copy.splice(target, 0, item);
      return copy;
    });
  };

  return (
    <Section title={title} icon={SlidersHorizontal} count={toPersianDigits(items.length)}>
      <div className="flex flex-col gap-4">
        {groups.length > 1 ? (
          <Segmented<ModuleOptionGroupKey>
            label={title}
            value={activeGroup}
            onChange={(v) => {
              setGroup(v);
              setError('');
            }}
            options={groups.map((key) => ({
              value: key,
              label: MODULE_GROUP_LABELS[key],
              count: toPersianDigits((modSettings[key] ?? []).filter((x) => x.active).length),
            }))}
          />
        ) : null}

        <form
          noValidate
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            addOption();
          }}
        >
          <Field label={`افزودن به ${MODULE_GROUP_LABELS[activeGroup]}`} htmlFor={`mod-opt-${activeGroup}`} error={error} className="flex-1">
            <input
              id={`mod-opt-${activeGroup}`}
              name={`modOpt-${activeGroup}`}
              className="field"
              placeholder="عنوان جدید…"
              value={newLabel}
              onChange={(e) => {
                setNewLabel(e.target.value);
                if (error) setError('');
              }}
            />
          </Field>
          <Button type="submit" variant="primary" icon={Plus}>
            افزودن گزینه
          </Button>
        </form>

        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface-2/40">
          {items.map((item, idx) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <b className={cx('text-sm', !item.active && 'text-muted line-through')}>{item.label}</b>
                <Badge tone={item.active ? 'ok' : 'neutral'}>{item.active ? 'فعال' : 'غیرفعال'}</Badge>
                {item.isDefault ? <Badge tone="accent">پیش‌فرض</Badge> : null}
              </div>
              <div className="flex items-center gap-1">
                <IconButton icon={ArrowUp} label="بالا" disabled={idx === 0} onClick={() => move(idx, -1)} className="size-8" />
                <IconButton icon={ArrowDown} label="پایین" disabled={idx === items.length - 1} onClick={() => move(idx, 1)} className="size-8" />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Star}
                  disabled={!item.active}
                  onClick={() => mutateGroup((list) => list.map((x) => ({ ...x, isDefault: x.id === item.id })))}
                >
                  پیش‌فرض
                </Button>
                <Button
                  size="sm"
                  variant={item.active ? 'secondary' : 'primary'}
                  onClick={() => mutateGroup((list) => list.map((x) => (x.id === item.id ? { ...x, active: !x.active } : x)))}
                >
                  {item.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">
          گزینه‌های غیرفعال در رکوردهای قبلی حفظ می‌شوند ولی برای انتخاب جدید نمایش داده نمی‌شوند.
        </p>
      </div>
    </Section>
  );
}
