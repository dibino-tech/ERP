'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Lock,
  Plus,
  ReceiptText,
  Save,
  ShieldCheck,
  Square,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { toPersianDigits } from '../../jalali';
import {
  ALL_PERMISSIONS,
  createRoleId,
  DEFAULT_MEMBER_PERMISSIONS,
  PERMISSION_GROUPS,
  SYSTEM_ADMIN_ROLE_ID,
} from '../../roles';
import type { PermissionKey, RoleDefinition } from '../../roles';
import { Badge, Button, Field, Section } from '../primitives';
import { useToast } from '../toast';
import { useWorkspace } from '../workspace-context';

export function RolesSettingsPanel() {
  const { workspace, update } = useWorkspace();
  const toast = useToast();

  const roles = workspace.roles;
  const [selectedId, setSelectedId] = useState<string>(() => roles[0]?.id ?? SYSTEM_ADMIN_ROLE_ID);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedId) ?? roles[0] ?? null,
    [roles, selectedId],
  );

  // Local draft synced when selectedRole changes
  const [draftForId, setDraftForId] = useState<string>(selectedRole?.id ?? '');
  const [name, setName] = useState<string>(selectedRole?.name ?? '');
  const [description, setDescription] = useState<string>(selectedRole?.description ?? '');
  const [permissions, setPermissions] = useState<PermissionKey[]>(selectedRole?.permissions ?? []);
  const [creating, setCreating] = useState(false);

  const memberCountByRole = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of workspace.members) {
      if (m.roleId) counts.set(m.roleId, (counts.get(m.roleId) ?? 0) + 1);
    }
    return counts;
  }, [workspace.members]);

  const selectRole = (role: RoleDefinition) => {
    setCreating(false);
    setSelectedId(role.id);
    setDraftForId(role.id);
    setName(role.name);
    setDescription(role.description);
    setPermissions([...role.permissions]);
  };

  // Sync if selected role was deleted or refreshed externally
  if (!creating && selectedRole && draftForId !== selectedRole.id) {
    setDraftForId(selectedRole.id);
    setName(selectedRole.name);
    setDescription(selectedRole.description);
    setPermissions([...selectedRole.permissions]);
  }

  const startCreate = () => {
    setCreating(true);
    setDraftForId('__new__');
    setName('');
    setDescription('');
    setPermissions([...DEFAULT_MEMBER_PERMISSIONS]);
  };

  const isLocked = !creating && Boolean(selectedRole?.isSystemAdmin || selectedRole?.id === SYSTEM_ADMIN_ROLE_ID);
  const permSet = useMemo(() => new Set<PermissionKey>(isLocked ? ALL_PERMISSIONS : permissions), [isLocked, permissions]);
  const assignedCount = selectedRole && !creating ? memberCountByRole.get(selectedRole.id) ?? 0 : 0;

  const togglePermission = (key: PermissionKey) => {
    if (isLocked) return;
    setPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : ALL_PERMISSIONS.filter((p) => p === key || prev.includes(p)),
    );
  };

  const toggleGroup = (keys: PermissionKey[]) => {
    if (isLocked) return;
    const allChecked = keys.every((k) => permSet.has(k));
    setPermissions((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (allChecked) next.delete(k);
        else next.add(k);
      }
      return ALL_PERMISSIONS.filter((p) => next.has(p));
    });
  };

  const saveRole = () => {
    if (isLocked) return;
    const cleanName = name.trim();
    if (!cleanName) {
      toast('نام نقش الزامی است.', 'error');
      return;
    }
    const duplicate = roles.some(
      (r) => r.name.trim().toLowerCase() === cleanName.toLowerCase() && (creating || r.id !== selectedRole?.id),
    );
    if (duplicate) {
      toast('نقشی با این نام از قبل وجود دارد.', 'error');
      return;
    }

    if (creating) {
      const newRole: RoleDefinition = {
        id: createRoleId(),
        name: cleanName,
        description: description.trim(),
        permissions: ALL_PERMISSIONS.filter((p) => permSet.has(p)),
      };
      update((ws) => {
        ws.roles = [...ws.roles, newRole];
      });
      setCreating(false);
      setSelectedId(newRole.id);
      setDraftForId(newRole.id);
      toast(`نقش «${cleanName}» ساخته شد.`);
    } else if (selectedRole) {
      const roleId = selectedRole.id;
      const nextPerms = ALL_PERMISSIONS.filter((p) => permSet.has(p));
      update((ws) => {
        ws.roles = ws.roles.map((r) =>
          r.id === roleId ? { ...r, name: cleanName, description: description.trim(), permissions: nextPerms } : r,
        );
        // همگام‌سازی عنوان نمایشی اعضای دارای این نقش
        for (const m of ws.members) {
          if (m.roleId === roleId) m.title = cleanName;
        }
      });
      toast(`تغییرات نقش «${cleanName}» ذخیره شد.`);
    }
  };

  const deleteRole = () => {
    if (!selectedRole || isLocked) return;
    if (assignedCount > 0) {
      toast(`این نقش به ${toPersianDigits(assignedCount)} همکار تخصیص داده شده است؛ ابتدا نقش آن‌ها را تغییر دهید.`, 'error');
      return;
    }
    const targetId = selectedRole.id;
    const targetName = selectedRole.name;
    const fallback = roles.find((r) => r.id !== targetId) ?? roles[0];
    update((ws) => {
      ws.roles = ws.roles.filter((r) => r.id !== targetId);
    });
    if (fallback) selectRole(fallback);
    toast(`نقش «${targetName}» حذف شد.`);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]" data-testid="roles-settings-panel">
      {/* فهرست نقش‌ها */}
      <Section
        title="نقش‌های تعریف‌شده"
        icon={ShieldCheck}
        count={toPersianDigits(roles.length)}
        actions={
          <Button variant="primary" size="sm" icon={Plus} onClick={startCreate} data-testid="new-role-btn">
            نقش جدید
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          {roles.map((role) => {
            const active = !creating && selectedRole?.id === role.id;
            const count = memberCountByRole.get(role.id) ?? 0;
            const pCount = role.isSystemAdmin ? ALL_PERMISSIONS.length : role.permissions.length;
            const hasPayslip = role.isSystemAdmin || role.permissions.includes('payslips.manage');
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => selectRole(role)}
                data-testid={`role-item-${role.id}`}
                className={`flex w-full flex-col gap-1.5 rounded-2xl border p-3 text-right transition ${
                  active
                    ? 'border-accent bg-accent-soft/60 shadow-sm'
                    : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    {role.isSystemAdmin ? <Lock className="size-3.5 text-accent" aria-hidden /> : null}
                    {role.name}
                  </span>
                  {role.isSystemAdmin ? (
                    <Badge tone="accent">قفل‌شده</Badge>
                  ) : (
                    <Badge tone="neutral">
                      {toPersianDigits(pCount)}/{toPersianDigits(ALL_PERMISSIONS.length)} مجوز
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <UsersRound className="size-3" aria-hidden />
                    {count > 0 ? `${toPersianDigits(count)} عضو` : 'بدون عضو'}
                  </span>
                  {hasPayslip && !role.isSystemAdmin ? (
                    <Badge tone="info" icon={ReceiptText}>
                      فیش حقوقی
                    </Badge>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </Section>

      {/* جزئیات و تیک مجوزهای نقش انتخاب‌شده */}
      <Section
        title={creating ? 'ساخت نقش جدید' : `مجوزهای نقش «${selectedRole?.name ?? ''}»`}
        icon={isLocked ? Lock : ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!creating && !isLocked ? (
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                disabled={assignedCount > 0}
                title={assignedCount > 0 ? 'ابتدا نقش اعضای دارای این نقش را تغییر دهید' : 'حذف نقش'}
                onClick={deleteRole}
              >
                حذف
              </Button>
            ) : null}
            {!isLocked ? (
              <Button variant="primary" size="sm" icon={Save} onClick={saveRole} data-testid="save-role-btn">
                {creating ? 'ساخت نقش' : 'ذخیره تغییرات'}
              </Button>
            ) : null}
          </div>
        }
      >
        {isLocked ? (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-accent/30 bg-accent-soft/50 p-3.5 text-xs leading-relaxed text-ink">
            <Lock className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <div>
              <strong className="font-bold">نقش سیستمی قفل‌شده:</strong> نقش «مدیر» همیشه تمام{' '}
              {toPersianDigits(ALL_PERMISSIONS.length)} مجوز سامانه را دارد و قابل حذف یا محدودسازی نیست تا هیچ‌گاه دسترسی
              مدیریتی قفل نشود.
            </div>
          </div>
        ) : null}

        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <Field label="نام نقش" htmlFor="role-name">
            <input
              id="role-name"
              className="field"
              disabled={isLocked}
              placeholder="مثلاً: مدیر مالی، برنامه‌نویس ارشد، فقط مشاهده"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="توضیح کوتاه" htmlFor="role-desc">
            <input
              id="role-desc"
              className="field"
              disabled={isLocked}
              placeholder="شرح مسئولیت‌ها و محدوده این نقش"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>

        {!isLocked ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-xs">
            <span className="text-muted">
              تعداد مجوزهای فعال:{' '}
              <strong className="text-ink">
                {toPersianDigits(permSet.size)} از {toPersianDigits(ALL_PERMISSIONS.length)}
              </strong>
              {permSet.size === 0 ? ' (حالت فقط مشاهده)' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => setPermissions([...ALL_PERMISSIONS])}>
                انتخاب همه
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setPermissions([...DEFAULT_MEMBER_PERMISSIONS])}>
                پیش‌فرض همکار
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setPermissions([])}>
                فقط مشاهده
              </Button>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4">
          {PERMISSION_GROUPS.map((group) => {
            const groupKeys = group.items.map((i) => i.key);
            const checkedInGroup = groupKeys.filter((k) => permSet.has(k)).length;
            const allGroupChecked = checkedInGroup === groupKeys.length;
            return (
              <div
                key={group.id}
                data-testid={`perm-group-${group.id}`}
                className={`rounded-2xl border p-4 ${
                  group.highlight
                    ? 'border-accent/40 bg-accent-soft/25'
                    : 'border-line bg-surface'
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {group.id === 'payslips' ? <ReceiptText className="size-4 text-accent" aria-hidden /> : null}
                      <h3 className="text-sm font-bold text-ink">{group.title}</h3>
                      {group.highlight ? <Badge tone="accent">دسترسی مجزا</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{group.description}</p>
                  </div>
                  {!isLocked && groupKeys.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupKeys)}
                      className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent-soft/60"
                    >
                      {allGroupChecked ? (
                        <>
                          <CheckSquare className="size-3.5" aria-hidden />
                          برداشتن همه
                        </>
                      ) : (
                        <>
                          <Square className="size-3.5" aria-hidden />
                          انتخاب همه
                        </>
                      )}
                    </button>
                  ) : null}
                </div>

                <div className="grid gap-2.5">
                  {group.items.map((item) => {
                    const checked = permSet.has(item.key);
                    return (
                      <label
                        key={item.key}
                        data-testid={`perm-${item.key}`}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                          checked
                            ? 'border-accent/40 bg-surface shadow-xs'
                            : 'border-line/70 bg-surface/60 hover:border-line-strong'
                        } ${isLocked ? 'cursor-default opacity-90' : ''}`}
                      >
                        <span
                          className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition ${
                            checked
                              ? 'border-accent bg-accent text-white'
                              : 'border-line-strong bg-surface text-transparent'
                          }`}
                        >
                          <Check className="size-3.5" strokeWidth={3} aria-hidden />
                        </span>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          disabled={isLocked}
                          onChange={() => togglePermission(item.key)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-ink">{item.label}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
