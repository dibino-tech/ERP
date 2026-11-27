'use client';

import { useState } from 'react';
import { Gauge, Info, Lock, Save, UserRoundCog, UsersRound } from 'lucide-react';
import { toLatinDigits, toPersianDigits } from '../../../src/jalali';
import type { WorkspaceMember } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Badge, Button, Field, PageHeader, Section } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

type MemberRow = {
  id: string;
  name: string;
  title: string;
  username: string;
  capacity: string;
  email: string;
  phone: string;
  active: string;
  openActions: string;
};

const parseCapacity = (v: string): number | null => {
  const n = Number(toLatinDigits(String(v ?? '')).trim());
  return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : Math.min(168, Math.max(0, n));
};

function OwnProfile({ member }: { member: WorkspaceMember }) {
  const { update, canEdit } = useWorkspace();
  const [capacity, setCapacity] = useState(member.weeklyCapacityHours === null ? '' : String(member.weeklyCapacityHours));
  const [email, setEmail] = useState(member.email);
  const [phone, setPhone] = useState(member.phone);
  const [error, setError] = useState('');
  const save = () => {
    const cap = parseCapacity(capacity);
    if (capacity.trim() && cap === null) return setError('ظرفیت باید عدد (ساعت در هفته) باشد.');
    setError('');
    update((ws) => {
      const m = ws.members.find((x) => x.id === member.id);
      if (m) Object.assign(m, { weeklyCapacityHours: cap, email: email.trim(), phone: phone.trim() });
    });
  };
  return (
    <Section title="اطلاعات من" icon={UserRoundCog} actions={canEdit ? <Button variant="primary" icon={Save} onClick={save}>ذخیره</Button> : null}>
      <form noValidate className="grid gap-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="ظرفیت هفتگی (ساعت)" htmlFor="me-capacity" error={error}>
          <input id="me-capacity" inputMode="numeric" className="field" disabled={!canEdit} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="مثلاً ۴۰" />
        </Field>
        <Field label="ایمیل" htmlFor="me-email">
          <input id="me-email" dir="ltr" className="field" disabled={!canEdit} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="تلفن" htmlFor="me-phone">
          <input id="me-phone" dir="ltr" className="field" disabled={!canEdit} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </form>
    </Section>
  );
}

export default function MembersPage() {
  const { workspace, update, isAdmin, me, canEdit } = useWorkspace();
  const openByMember = new Map<string, number>();
  for (const p of workspace.projects) {
    if (p.recordStatus !== 'active') continue;
    for (const a of p.actions) if (a.status === 'open' || a.status === 'in-progress') openByMember.set(a.assigneeId, (openByMember.get(a.assigneeId) ?? 0) + 1);
  }
  const rows: MemberRow[] = workspace.members.map((m) => ({
    id: m.id,
    name: m.name,
    title: m.title,
    username: m.username,
    capacity: m.weeklyCapacityHours === null ? '' : String(m.weeklyCapacityHours),
    email: m.email,
    phone: m.phone,
    active: m.active ? 'yes' : 'no',
    openActions: toPersianDigits((openByMember.get(m.id) ?? 0) + (m.name !== m.id ? openByMember.get(m.name) ?? 0 : 0)),
  }));
  const totalCapacity = workspace.members.filter((m) => m.active).reduce((s, m) => s + (m.weeklyCapacityHours ?? 0), 0);
  const missingCapacity = workspace.members.filter((m) => m.active && m.weeklyCapacityHours === null).length;

  return (
    <>
      <PageHeader
        icon={UsersRound}
        title="اعضا"
        subtitle={`${toPersianDigits(workspace.members.length)} عضو · ظرفیت کل ${toPersianDigits(totalCapacity)} ساعت در هفته`}
        actions={missingCapacity ? <Badge tone="warn" icon={Gauge}>{`${toPersianDigits(missingCapacity)} عضو بدون ظرفیت`}</Badge> : null}
      />
      <div className="flex flex-col gap-5">
        {!isAdmin && me ? <OwnProfile key={`${me.id}-${me.weeklyCapacityHours}-${me.email}-${me.phone}`} member={workspace.members.find((m) => m.id === me.id) ?? me} /> : null}
        <Section title="فهرست اعضای تیم" icon={UsersRound} count={toPersianDigits(workspace.members.length)}>
          <div data-testid="members-table">
            <ExcelTable<MemberRow>
              caption="اعضای تیم"
              rows={rows}
              readOnly={!isAdmin}
              createRow={() => ({ id: createProjectId(), name: '', title: '', username: '', capacity: '', email: '', phone: '', active: '', openActions: '' })}
              defaults={() => ({ active: 'yes' })}
              fit
              columns={[
                { key: 'name', label: 'نام', required: true, fitWidth: '11%' },
                { key: 'title', label: 'سمت', placeholder: 'مثلاً برنامه‌نویس', fitWidth: '10%' },
                { key: 'capacity', label: 'ظرفیت (ساعت/هفته)', type: 'number', fitWidth: '8%' },
                { key: 'openActions', label: 'اقدام باز', readOnly: true, fitWidth: '6%', render: (r) => <span className="px-2.5 text-muted">{r.openActions}</span> },
                { key: 'email', label: 'ایمیل', fitWidth: '14%', dir: 'ltr' },
                { key: 'phone', label: 'تلفن', fitWidth: '8.5%', dir: 'ltr' },
                { key: 'username', label: 'نام کاربری ورود', placeholder: 'مثلاً kamyar', fitWidth: '9%' },
                { key: 'active', label: 'وضعیت', type: 'select', fitWidth: '7.5%', options: [{ value: 'yes', label: 'فعال' }, { value: 'no', label: 'غیرفعال' }] },
                { key: 'id', label: 'شناسه', readOnly: true, render: (r) => <code dir="ltr" className="block truncate whitespace-nowrap px-2.5 text-start font-mono text-[11px] tracking-normal text-muted" title={r.id} data-testid="member-id">{r.id}</code> },
              ]}
              onChange={(next) =>
                update((ws) => {
                  const before = new Map(ws.members.map((m) => [m.id, m]));
                  ws.members = next.map((r): WorkspaceMember => ({
                    ...(before.get(r.id) ?? {}),
                    id: r.id,
                    name: r.name.trim(),
                    title: (r.title ?? '').trim(),
                    username: (r.username ?? '').trim(),
                    weeklyCapacityHours: parseCapacity(r.capacity),
                    email: (r.email ?? '').trim(),
                    phone: (r.phone ?? '').trim(),
                    active: r.active !== 'no',
                  }));
                })
              }
            />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <Lock className="size-3.5" aria-hidden />
            {isAdmin
              ? 'ظرفیت هفتگی در داشبورد کنار تعداد اقدام‌های باز هر نفر نشان داده می‌شود. حساب ورود از راه ستون «نام کاربری ورود» به عضو وصل می‌شود (یا با شناسهٔ عضو که در تنظیمات کاربران سرور برای آن حساب ثبت شده باشد).'
              : canEdit
                ? 'ویرایش فهرست فقط برای مدیر سامانه است؛ ظرفیت و اطلاعات تماس خودتان را در بخش «اطلاعات من» تغییر دهید.'
                : 'حساب شما فقط اجازهٔ مشاهده دارد.'}
          </p>
          {isAdmin ? (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <Info className="size-3.5" aria-hidden />
              حذف عضو ارجاع‌های قبلی (مالک، مسئول اقدام) را پاک نمی‌کند؛ برای کنار گذاشتن عضو، وضعیتش را «غیرفعال» کنید.
            </p>
          ) : null}
        </Section>
      </div>
    </>
  );
}
