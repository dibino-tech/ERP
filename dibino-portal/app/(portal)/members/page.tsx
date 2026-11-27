'use client';

import { useState } from 'react';
import { Info, Lock, Save, UserRoundCog, UsersRound } from 'lucide-react';
import { toPersianDigits } from '../../../src/jalali';
import { ACCESS_LEVEL_OPTIONS, memberRoleOptions } from '../../../src/labels';
import type { UserRole, WorkspaceMember } from '../../../src/types';
import { createProjectId } from '../../../src/project-domain';
import { ExcelTable } from '../../../src/ui/excel-table';
import { Button, Field, PageHeader, Section } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

/** فرم اعضا فقط چهار فیلد دارد؛ بقیهٔ داده‌های عضو (نام کاربری، ظرفیت، تلفن، وضعیت) دست‌نخورده نگه داشته می‌شود. */
type MemberRow = {
  id: string;
  name: string;
  email: string;
  accessLevel: string;
  title: string;
};

const toAccessLevel = (v: string): UserRole | '' => (v === 'admin' || v === 'editor' || v === 'viewer' ? v : '');

function OwnProfile({ member }: { member: WorkspaceMember }) {
  const { update, canEdit } = useWorkspace();
  const [email, setEmail] = useState(member.email);
  const save = () => {
    update((ws) => {
      const m = ws.members.find((x) => x.id === member.id);
      if (m) m.email = email.trim();
    });
  };
  return (
    <Section title="اطلاعات من" icon={UserRoundCog} actions={canEdit ? <Button variant="primary" icon={Save} onClick={save}>ذخیره</Button> : null}>
      <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="ایمیل" htmlFor="me-email">
          <input id="me-email" dir="ltr" className="field" placeholder="ایمیل شما" disabled={!canEdit} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      </form>
    </Section>
  );
}

export default function MembersPage() {
  const { workspace, update, isAdmin, me, canEdit } = useWorkspace();
  const rows: MemberRow[] = workspace.members.map((m) => ({ id: m.id, name: m.name, email: m.email, accessLevel: m.accessLevel, title: m.title }));
  const roleOptions = memberRoleOptions(workspace.members.map((m) => m.title));

  return (
    <>
      <PageHeader icon={UsersRound} title="اعضا" subtitle={`${toPersianDigits(workspace.members.length)} عضو`} />
      <div className="flex flex-col gap-5">
        {!isAdmin && me ? <OwnProfile key={`${me.id}-${me.email}`} member={workspace.members.find((m) => m.id === me.id) ?? me} /> : null}
        <Section title="فهرست اعضای تیم" icon={UsersRound} count={toPersianDigits(workspace.members.length)}>
          <div data-testid="members-table">
            <ExcelTable<MemberRow>
              caption="اعضای تیم"
              rows={rows}
              readOnly={!isAdmin}
              createRow={() => ({ id: createProjectId(), name: '', email: '', accessLevel: '', title: '' })}
              fit
              columns={[
                { key: 'name', label: 'نام', required: true, fitWidth: '24%' },
                { key: 'email', label: 'ایمیل', fitWidth: '30%', dir: 'ltr', placeholder: 'ایمیل عضو' },
                { key: 'accessLevel', label: 'سطح دسترسی', type: 'select', options: ACCESS_LEVEL_OPTIONS, fitWidth: '20%', placeholder: 'طبق حساب ورود' },
                { key: 'title', label: 'نقش', type: 'select', options: roleOptions, placeholder: 'نقش تعیین نشده' },
              ]}
              onChange={(next) =>
                update((ws) => {
                  const before = new Map(ws.members.map((m) => [m.id, m]));
                  ws.members = next.map((r): WorkspaceMember => {
                    const prev = before.get(r.id);
                    return {
                      id: r.id,
                      username: prev?.username ?? '',
                      active: prev?.active ?? true,
                      weeklyCapacityHours: prev?.weeklyCapacityHours ?? null,
                      phone: prev?.phone ?? '',
                      name: r.name.trim(),
                      email: (r.email ?? '').trim(),
                      accessLevel: toAccessLevel(r.accessLevel ?? ''),
                      title: (r.title ?? '').trim(),
                    };
                  });
                })
              }
            />
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {isAdmin
              ? 'سطح دسترسی روی حساب ورود همان عضو اعمال می‌شود (خالی یعنی طبق حساب ورود). حساب‌هایی که در سرور مدیر سامانه تعریف شده‌اند همیشه مدیر می‌مانند. ساخت حساب ورود و رمز همچنان فقط در تنظیمات سرور است.'
              : canEdit
                ? 'ویرایش فهرست فقط برای مدیر سامانه است؛ ایمیل خودتان را در بخش «اطلاعات من» تغییر دهید.'
                : 'حساب شما فقط اجازهٔ مشاهده دارد.'}
          </p>
          {isAdmin ? (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <Info className="size-3.5" aria-hidden />
              حذف عضو ارجاع‌های قبلی (مالک، مسئول اقدام) را پاک نمی‌کند.
            </p>
          ) : null}
        </Section>
      </div>
    </>
  );
}
