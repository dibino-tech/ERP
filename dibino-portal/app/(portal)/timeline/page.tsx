'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarRange } from 'lucide-react';
import { formatJalaliHuman, getTodayIsoTehran, gregorianToJalali, JALALI_MONTHS, toPersianDigits } from '../../../src/jalali';
import { departmentOptions, STAGE_LABELS } from '../../../src/labels';
import { Combobox } from '../../../src/ui/combobox';
import { EmptyState } from '../../../src/ui/empty-state';
import { PageHeader, cx } from '../../../src/ui/primitives';
import { stageTone } from '../../../src/ui/project-helpers';
import { useWorkspace } from '../../../src/ui/workspace-context';

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const toneBar: Record<string, string> = {
  ok: 'bg-ok',
  neutral: 'bg-muted',
  danger: 'bg-danger',
  info: 'bg-info',
  accent: 'bg-accent',
  warn: 'bg-warn',
};

export default function TimelinePage() {
  const { workspace, access } = useWorkspace();
  const [department, setDepartment] = useState('');
  const today = getTodayIsoTehran();
  const rows = useMemo(
    () =>
      workspace.projects
        .filter((p) => p.recordStatus === 'active' && !access.partialProjectIds.includes(p.id))
        .filter((p) => !department || (p.department || p.team) === department)
        .filter((p) => p.registeredAt || p.finalDeadline || p.milestoneDetails.length)
        .sort((a, b) => (a.registeredAt || a.finalDeadline).localeCompare(b.registeredAt || b.finalDeadline)),
    [workspace.projects, department, access.partialProjectIds],
  );

  const dates = rows.flatMap((p) => [p.registeredAt, p.finalDeadline, ...p.milestoneDetails.map((m) => m.customerDeadline)]).filter(Boolean);
  const start = dates.length ? Math.min(toMs(today), ...dates.map(toMs)) - 7 * DAY : toMs(today) - 30 * DAY;
  const end = dates.length ? Math.max(toMs(today), ...dates.map(toMs)) + 14 * DAY : toMs(today) + 60 * DAY;
  const span = Math.max(end - start, DAY);
  const pos = (iso: string) => ((toMs(iso) - start) / span) * 100;

  const months: Array<{ label: string; at: number }> = [];
  for (let t = start; t <= end; t += DAY) {
    const d = new Date(t);
    const [jy, jm, jd] = gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    if (jd === 1 || t === start) months.push({ label: `${JALALI_MONTHS[jm - 1]} ${toPersianDigits(jy)}`, at: ((t - start) / span) * 100 });
  }

  return (
    <>
      <PageHeader
        icon={CalendarRange}
        title="زمان‌بندی"
        subtitle="بازهٔ ثبت تا ددلاین نهایی هر پروژه، با ددلاین مایلستون‌ها"
        actions={
          <div className="w-56">
            <Combobox label="فیلتر بخش" placeholder="همهٔ بخش‌ها" clearable value={department} onChange={setDepartment} options={departmentOptions()} />
          </div>
        }
      />
      {rows.length === 0 ? (
        <div className="card">
          <EmptyState art="calendar" title="پروژه‌ای با تاریخ ثبت نشده" text="برای دیدن زمان‌بندی، تاریخ ثبت یا ددلاین پروژه‌ها را وارد کنید." />
        </div>
      ) : (
        <div className="card overflow-x-auto p-4">
          <div className="min-w-[760px]">
            <div className="relative ms-[220px] h-8 border-b border-line text-xs text-muted">
              {months.map((m) => (
                <span key={`${m.label}-${m.at}`} className="absolute top-1 whitespace-nowrap border-s border-line ps-1" style={{ insetInlineStart: `${m.at}%` }}>
                  {m.label}
                </span>
              ))}
            </div>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 z-10 ms-[220px] w-[calc(100%-220px)]">
                <div className="absolute inset-y-0 w-px bg-danger" style={{ insetInlineStart: `${pos(today)}%` }} title="امروز" />
              </div>
              {rows.map((p) => {
                const s = p.registeredAt || p.finalDeadline;
                const e = p.finalDeadline || p.registeredAt;
                const left = pos(s);
                const width = Math.max(pos(e) - left, 0.8);
                return (
                  <div key={p.id} className="flex h-12 items-center border-b border-line/60">
                    <Link href={`/projects/${encodeURIComponent(p.id)}`} className="w-[220px] shrink-0 truncate pe-3 text-sm font-semibold hover:text-accent">
                      {p.name}
                      <span className="block truncate text-xs font-normal text-muted">{STAGE_LABELS[p.stage]}</span>
                    </Link>
                    <div className="relative h-full flex-1">
                      <div
                        className={cx('absolute top-1/2 h-3 -translate-y-1/2 rounded-full opacity-80', toneBar[stageTone(p)])}
                        style={{ insetInlineStart: `${left}%`, width: `${width}%` }}
                        title={`${formatJalaliHuman(s)} تا ${formatJalaliHuman(e)}`}
                      />
                      {p.milestoneDetails
                        .filter((m) => m.customerDeadline)
                        .map((m) => (
                          <span
                            key={m.id}
                            className={cx('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-surface', m.status === 'delivered' ? 'bg-ok' : 'bg-fg')}
                            style={{ insetInlineStart: `${pos(m.customerDeadline)}%` }}
                            title={`${m.title}: ${formatJalaliHuman(m.customerDeadline)}`}
                          />
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-6 rounded-full bg-accent" />بازهٔ پروژه</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rotate-45 bg-fg" />مایلستون</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rotate-45 bg-ok" />تحویل‌شده</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-px bg-danger" />امروز</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
