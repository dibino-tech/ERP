'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Briefcase, Clock, Eye, Info, Lock, Save, ShieldCheck, UserCheck, UserRoundCog, UsersRound } from 'lucide-react';
import { summarizeWeeklySchedule } from '../../../src/hr-domain';
import { toPersianDigits } from '../../../src/jalali';
import { roleSelectOptions } from '../../../src/labels';
import { findRoleById } from '../../../src/roles';
import type { WorkspaceMember } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Badge, Button, Field, PageHeader, Section } from '../../../src/ui/primitives';
import { MemberQuickSheet } from '../../../src/ui/smart/member-quick-sheet';
import { useWorkspace } from '../../../src/ui/workspace-context';

/** فرم سریع اعضا همان ستون‌های استاندارد را حفظ می‌کند؛ جزئیات کامل HR در پروندهٔ هر همکار است. */
type MemberRow = {
  id: string;
  name: string;
  username: string;
  email: string;
  password: string;
  roleId: string;
};

function OwnProfile({ member }: { member: WorkspaceMember }) {
  const { update, can } = useWorkspace();
  const canEditOwn = can('hr.self');
  const [email, setEmail] = useState(member.email);
  const [phone, setPhone] = useState(member.phone);
  const save = () => {
    update((ws) => {
      const m = ws.members.find((x) => x.id === member.id);
      if (m) {
        m.email = email.trim();
        m.phone = phone.trim();
      }
    });
  };
  return (
    <Section
      title="اطلاعات من"
      icon={UserRoundCog}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/members/${encodeURIComponent(member.id)}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
          >
            مشاهدهٔ پروندهٔ کامل
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
          {canEditOwn ? (
            <Button variant="primary" icon={Save} onClick={save}>
              ذخیره
            </Button>
          ) : null}
        </div>
      }
    >
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="ایمیل" htmlFor="me-email">
          <input
            id="me-email"
            name="email"
            dir="ltr"
            className="field"
            placeholder="ایمیل شما"
            disabled={!canEditOwn}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="تلفن تماس" htmlFor="me-phone">
          <input
            id="me-phone"
            name="phone"
            dir="ltr"
            className="field"
            placeholder="شماره تماس"
            disabled={!canEditOwn}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        {member.title ? <Badge tone="accent">{member.title}</Badge> : null}
        {member.department ? <Badge tone="neutral">{member.department}</Badge> : null}
        {member.cooperationType ? <Badge tone="info">{member.cooperationType}</Badge> : null}
        <Badge tone="neutral" icon={Clock}>
          {summarizeWeeklySchedule(member.weeklySchedule ?? [])}
        </Badge>
      </div>
    </Section>
  );
}

export default function MembersPage() {
  const { workspace, update, me, can } = useWorkspace();
  const canManageMembers = can('members.manage');
  const canManageRoles = can('roles.manage');
  const canEditSelf = can('hr.self');
  const [quickMemberId, setQuickMemberId] = useState<string | null>(null);
  const rows: MemberRow[] = workspace.members.map((m) => ({
    id: m.id,
    name: m.name,
    username: m.username,
    email: m.email,
    password: m.password ?? '',
    roleId: m.roleId,
  }));

  const roleOptions = roleSelectOptions(workspace.roles);

  return (
    <>
      <PageHeader
        icon={UsersRound}
        title="اعضا"
        subtitle={`${toPersianDigits(workspace.members.length)} عضو`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageRoles ? (
              <Link
                href="/settings?tab=roles"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-fg transition-colors hover:border-accent hover:text-accent"
              >
                <ShieldCheck className="size-4 text-accent" aria-hidden />
                نقش‌ها و مجوزها
              </Link>
            ) : null}
            <Link
              href="/hr"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-fg transition-colors hover:border-accent hover:text-accent"
            >
              <UserCheck className="size-4 text-accent" aria-hidden />
              منابع انسانی و حضور و غیاب
            </Link>
          </div>
        }
      />
      <div className="flex flex-col gap-5">
        {!canManageMembers && me ? (
          <OwnProfile key={`${me.id}-${me.email}-${me.phone}`} member={workspace.members.find((m) => m.id === me.id) ?? me} />
        ) : null}

        <Section title="فهرست اعضای تیم" icon={UsersRound} count={toPersianDigits(workspace.members.length)}>
          <div data-testid="members-table">
            <ExcelTable<MemberRow>
              caption="اعضای تیم"
              rows={rows}
              readOnly={!canManageMembers}
              createRow={() => ({ id: createProjectId(), name: '', username: '', email: '', password: '', roleId: '' })}
              fit
              columns={[
                { key: 'name', label: 'نام', required: true, fitWidth: '20%' },
                { key: 'username', label: 'نام کاربری', fitWidth: '18%', dir: 'ltr', placeholder: 'برای ورود' },
                { key: 'email', label: 'ایمیل', fitWidth: '22%', dir: 'ltr', placeholder: 'ایمیل عضو' },
                { key: 'password', label: 'رمز عبور', type: 'password', fitWidth: '16%', placeholder: 'خالی = بدون تغییر' },
                { key: 'roleId', label: 'نقش', type: 'select', options: roleOptions, fitWidth: '24%', placeholder: 'نقش تعیین نشده' },
              ]}
              onChange={(next) =>
                update((ws) => {
                  const before = new Map(ws.members.map((m) => [m.id, m]));
                  ws.members = next.map((r): WorkspaceMember => {
                    const prev = before.get(r.id);
                    const member: WorkspaceMember = {
                      id: r.id,
                      username: (r.username ?? '').trim(),
                      active: prev?.active ?? true,
                      weeklyCapacityHours: prev?.weeklyCapacityHours ?? null,
                      phone: prev?.phone ?? '',
                      department: prev?.department ?? '',
                      cooperationType: prev?.cooperationType ?? '',
                      employmentStatus: prev?.employmentStatus ?? 'فعال',
                      startDate: prev?.startDate ?? '',
                      notes: prev?.notes ?? '',
                      weeklySchedule: prev?.weeklySchedule ?? [],
                      name: r.name.trim(),
                      email: (r.email ?? '').trim(),
                      roleId: (r.roleId ?? '').trim(),
                      title: findRoleById(ws.roles, (r.roleId ?? '').trim())?.name ?? '',
                    };
                    const password = (r.password ?? '').trim();
                    if (password) member.password = password;
                    return member;
                  });
                })
              }
            />
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {canManageMembers
              ? 'دسترسی هر عضو به‌طور کامل از روی «نقش» او تعیین می‌شود. با تعیین نام کاربری و رمز، همان عضو می‌تواند وارد سامانه شود (خالی گذاشتن رمز یعنی رمز قبلی عوض نشود).'
              : canEditSelf
                ? 'ویرایش فهرست اعضا نیاز به مجوز مدیریت اعضا دارد؛ ایمیل و تلفن خودتان را در بخش «اطلاعات من» تغییر دهید.'
                : 'نقش شما فقط اجازهٔ مشاهده دارد.'}
          </p>
          {canManageMembers ? (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <Info className="size-3.5" aria-hidden />
              حذف عضو ارجاع‌های قبلی (مالک، مسئول اقدام) را پاک نمی‌کند.
            </p>
          ) : null}
        </Section>

        {workspace.members.length > 0 ? (
          <Section title="پروندهٔ منابع انسانی همکاران" icon={Briefcase} count={toPersianDigits(workspace.members.length)}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="members-hr-cards">
              {workspace.members.map((m) => (
                <div
                  key={m.id}
                  className="group flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface-2/40 p-4 transition-colors hover:border-accent"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/members/${encodeURIComponent(m.id)}`} className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">
                        {m.name.slice(0, 1) || '؟'}
                      </span>
                      <div className="min-w-0">
                        <b className="block whitespace-normal break-words text-sm group-hover:text-accent">{m.name}</b>
                        <small className="block whitespace-normal break-words text-xs text-muted">
                          {m.title || 'نقش تعیین نشده'}
                          {m.department ? ` · ${m.department}` : ''}
                        </small>
                      </div>
                    </Link>
                    <Badge tone={m.active ? 'ok' : 'danger'}>{m.employmentStatus || (m.active ? 'فعال' : 'غیرفعال')}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="flex flex-wrap gap-1.5">
                      {m.cooperationType ? <Badge tone="info">{m.cooperationType}</Badge> : null}
                      <Badge tone="neutral" icon={Clock}>
                        {summarizeWeeklySchedule(m.weeklySchedule ?? [])}
                      </Badge>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setQuickMemberId(m.id)}
                        className="inline-flex items-center gap-1 font-semibold text-muted hover:text-accent"
                      >
                        <Eye className="size-3.5" aria-hidden />
                        پیش‌نمایش
                      </button>
                      <Link
                        href={`/members/${encodeURIComponent(m.id)}`}
                        className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                      >
                        پرونده
                        <ArrowLeft className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        ) : null}
      </div>
      <MemberQuickSheet memberId={quickMemberId} onClose={() => setQuickMemberId(null)} />
    </>
  );
}
