'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Calculator,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  FileText,
  Flag,
  FolderOpen,
  Hand,
  HeartPulse,
  History,
  Info,
  Link2,
  ListTodo,
  Paperclip,
  Receipt,
  Save,
  Star,
  Users,
} from 'lucide-react';
import { computeHealth, effectiveHealth, HEALTH_LABELS, nowTehran, weekStartOf } from '../../../../src/dashboard';
import type { ProjectHealth } from '../../../../src/dashboard';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../../src/jalali';
import {
  ACTION_STATUS_LABELS,
  AGREEMENT_STATUS_LABELS,
  ASSET_KIND_LABELS,
  MANUAL_HEALTH_LABELS,
  MEETING_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  PHASE_STATUS_LABELS,
  PRD_STATUS_LABELS,
  stageLabel,
  toOptions,
} from '../../../../src/labels';
import { calculateProjectPriority, createProjectId, getMilestoneWarnings, isHttpUrl } from '../../../../src/project-domain';
import type {
  ProjectAction,
  ProjectAddress,
  ProjectLink,
  ProjectMeeting,
  ProjectMilestone,
  ProjectPhase,
  ProjectPriorityRatings,
} from '../../../../src/project-domain';
import type { PortalProject, WeeklyPulse } from '../../../../src/types';
import type { Tone } from '../../../../src/ui/primitives';
import { Combobox } from '../../../../src/ui/combobox';
import { EmptyState } from '../../../../src/ui/empty-state';
import { ExcelTable } from '../../../../src/ui/excel-table';
import type { GridColumn } from '../../../../src/ui/excel-table';
import { applyDraft, draftFromProject, ProjectFields, RATING_OPTIONS, useMemberOptions, useProjectForm } from '../../../../src/ui/project-form';
import { stageTone, touchProject } from '../../../../src/ui/project-helpers';
import { Badge, Button, Field, PageHeader, Section, Segmented } from '../../../../src/ui/primitives';
import { useWorkspace } from '../../../../src/ui/workspace-context';

type Tab = 'overview' | 'milestones' | 'actions' | 'meetings' | 'assets' | 'history';

const nowIso = () => new Date().toISOString();
const HEALTH_TONE: Record<ProjectHealth, Tone> = { critical: 'danger', 'at-risk': 'warn', healthy: 'ok', paused: 'neutral', done: 'info' };

type PulseRow = Pick<WeeklyPulse, 'id' | 'weekStart' | 'health' | 'note' | 'author'>;

/** پالس هفتگی پروژه: جدول Excel‌مانند، ردیف خالی آخر برای ثبت هفتهٔ تازه. */
function Pulses({ project }: { project: PortalProject }) {
  const { workspace, update, canEdit, me, user, memberName } = useWorkspace();
  const rows: PulseRow[] = workspace.pulses
    .filter((x) => x.projectId === project.id)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .map(({ id, weekStart, health, note, author }) => ({ id, weekStart, health, note, author }));
  return (
    <Section title="پالس هفتگی" icon={HeartPulse} count={toPersianDigits(rows.length)}>
      <ExcelTable<PulseRow>
        caption="پالس هفتگی پروژه"
        rows={rows}
        readOnly={!canEdit}
        createRow={() => ({ id: createProjectId(), weekStart: weekStartOf(getTodayIsoTehran()), health: 'green', note: '', author: '' })}
        columns={[
          { key: 'weekStart', label: 'هفته (شروع شنبه)', type: 'date', required: true },
          { key: 'health', label: 'وضعیت', type: 'select', required: true, options: toOptions(MANUAL_HEALTH_LABELS) },
          { key: 'note', label: 'یادداشت کوتاه', width: '320px', placeholder: 'برای ثبت پالس این هفته بنویسید…' },
          { key: 'author', label: 'نویسنده', readOnly: true, width: '120px', render: (r) => <span className="px-2.5 text-muted">{r.author ? memberName(r.author) : '—'}</span> },
        ]}
        onChange={(next) =>
          update((ws) => {
            const now = nowIso();
            const before = new Map(ws.pulses.map((x) => [x.id, x]));
            const others = ws.pulses.filter((x) => x.projectId !== project.id);
            const mine = next.map((r): WeeklyPulse => {
              const prev = before.get(r.id);
              const changed = !prev || prev.weekStart !== r.weekStart || prev.health !== r.health || prev.note !== r.note;
              return {
                id: r.id,
                projectId: project.id,
                weekStart: weekStartOf(r.weekStart) || weekStartOf(getTodayIsoTehran()),
                health: r.health,
                note: (r.note ?? '').slice(0, 1000),
                author: prev?.author || me?.id || user.displayName,
                createdAt: prev?.createdAt || now,
                updatedAt: changed ? now : prev?.updatedAt || now,
              };
            });
            ws.pulses = [...others, ...mine];
          })
        }
      />
      <p className="mt-2 text-xs text-muted">هر تاریخی که وارد شود به شنبهٔ همان هفته گرد می‌شود. آخرین پالس هر پروژه در داشبورد نمایش داده می‌شود.</p>
    </Section>
  );
}

function Overview({ project }: { project: PortalProject }) {
  const { workspace, update, canEdit, user } = useWorkspace();
  const form = useProjectForm(draftFromProject(project), project.id);
  const [ratings, setRatings] = useState<ProjectPriorityRatings>(project.ratings);
  const [docs, setDocs] = useState(project.keyDocuments);
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});
  const save = () => {
    if (!form.validate()) return;
    const de: Record<string, string> = {};
    // قرارداد می‌تواند لینک یا متن آزاد (مثلاً نام فایل) باشد؛ بقیه فقط لینک.
    for (const k of ['prdUrl', 'driveFolderUrl'] as const) if (docs[k] && !isHttpUrl(docs[k])) de[k] = 'فقط نشانی http یا https.';
    setDocErrors(de);
    if (Object.keys(de).length) return;
    const customer = workspace.customers.find((c) => c.id === form.draft.customerId);
    update((ws) => {
      const i = ws.projects.findIndex((p) => p.id === project.id);
      const cur = ws.projects[i];
      if (!cur) return;
      const next = applyDraft(cur, form.draft, customer?.name ?? cur.client);
      next.ratings = ratings;
      next.keyDocuments = { ...docs, agreementUrl: docs.agreementUrl.trim() };
      touchProject(next, 'مشخصات پروژه به‌روزرسانی شد', user.displayName);
      ws.projects[i] = next;
    });
  };
  const score = calculateProjectPriority(ratings);
  const ratingField = (key: keyof ProjectPriorityRatings, label: string) => (
    <Field label={label}>
      <Combobox label={label} clearable value={ratings[key] === null ? '' : String(ratings[key])} options={RATING_OPTIONS} disabled={!canEdit} onChange={(v) => setRatings((r) => ({ ...r, [key]: v ? Number(v) : null }))} />
    </Field>
  );
  const docUrl = (key: 'prdUrl' | 'agreementUrl' | 'driveFolderUrl', label: string, hint?: string, placeholder = 'https://…') => (
    <Field label={label} htmlFor={`doc-${key}`} error={docErrors[key]} hint={hint}>
      <input id={`doc-${key}`} dir={key === 'agreementUrl' ? 'auto' : 'ltr'} className="field" disabled={!canEdit} value={docs[key]} aria-invalid={Boolean(docErrors[key]) || undefined} onChange={(e) => setDocs((d) => ({ ...d, [key]: e.target.value }))} placeholder={placeholder} />
    </Field>
  );
  const agreement = docs.agreementUrl.trim();
  return (
    <div className="flex flex-col gap-5">
      <Section title="مشخصات" icon={Info} actions={canEdit ? <Button variant="primary" icon={Save} onClick={save} data-testid="save-project">ذخیره</Button> : null}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
          <ProjectFields form={form} disabled={!canEdit} />
        </form>
      </Section>
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="امتیاز اولویت" icon={Star} count={score === null ? 'ناقص' : toPersianDigits(score)}>
          <div className="grid gap-3 sm:grid-cols-2">
            {ratingField('urgency', 'فوریت')}
            {ratingField('value', 'ارزش')}
            {ratingField('risk', 'ریسک')}
            {ratingField('dependency', 'وابستگی')}
          </div>
          <p className="mt-3 text-xs text-muted">امتیاز وقتی محاسبه می‌شود که هر چهار مورد پر باشد. برای ذخیره، دکمهٔ «ذخیره» بالای صفحه را بزنید.</p>
        </Section>
        <Section title="سندهای کلیدی" icon={FileText}>
          <div className="grid gap-3 sm:grid-cols-2">
            {docUrl('prdUrl', 'لینک PRD')}
            <Field label="وضعیت PRD">
              <Combobox label="وضعیت PRD" value={docs.prdStatus} options={toOptions(PRD_STATUS_LABELS)} disabled={!canEdit} onChange={(v) => setDocs((d) => ({ ...d, prdStatus: (v || 'undefined') as typeof d.prdStatus }))} />
            </Field>
            <div className="flex flex-col gap-1.5">
              {docUrl('agreementUrl', 'قرارداد (لینک یا نام فایل)', undefined, 'https://… یا contract.pdf')}
              {agreement ? (
                isHttpUrl(agreement) ? (
                  <a href={agreement} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline" data-testid="agreement-link">
                    <ExternalLink className="size-3.5" aria-hidden />
                    بازکردن قرارداد
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted" data-testid="agreement-text">
                    <Paperclip className="size-3.5" aria-hidden />
                    {`فایل/متن: ${agreement}`}
                  </span>
                )
              ) : null}
            </div>
            <Field label="وضعیت قرارداد">
              <Combobox label="وضعیت قرارداد" value={docs.agreementStatus} options={toOptions(AGREEMENT_STATUS_LABELS)} disabled={!canEdit} onChange={(v) => setDocs((d) => ({ ...d, agreementStatus: (v || 'none') as typeof d.agreementStatus }))} />
            </Field>
            <div className="sm:col-span-2">{docUrl('driveFolderUrl', 'پوشهٔ درایو')}</div>
          </div>
        </Section>
      </div>
      <Pulses project={project} />
      <Section title="فازها" icon={ClipboardList} count={toPersianDigits(project.phases.length)}>
        <ExcelTable<ProjectPhase>
          caption="فازهای پروژه"
          rows={[...project.phases].sort((a, b) => a.order - b.order)}
          readOnly={!canEdit}
          reorderable
          createRow={() => ({ id: createProjectId(), title: '', description: '', status: 'planned', order: 0 })}
          columns={[
            { key: 'title', label: 'عنوان فاز', required: true, width: '220px' },
            { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(PHASE_STATUS_LABELS) },
            { key: 'description', label: 'توضیح', width: '280px' },
          ]}
          onChange={(rows) =>
            update((ws) => {
              const p = ws.projects.find((x) => x.id === project.id);
              if (!p) return;
              p.phases = rows.map((r, i) => ({ ...r, order: i }));
              touchProject(p);
            })
          }
        />
      </Section>
    </div>
  );
}

function useProjectTable<T>(projectId: string, key: 'milestoneDetails' | 'actions' | 'meetings' | 'assets' | 'addresses', historyTitle: string) {
  const { update, user } = useWorkspace();
  return (rows: T[]) =>
    update((ws) => {
      const p = ws.projects.find((x) => x.id === projectId);
      if (!p) return;
      (p[key] as unknown as T[]) = rows;
      touchProject(p, historyTitle, user.displayName);
    });
}

function Milestones({ project }: { project: PortalProject }) {
  const { canEdit } = useWorkspace();
  const save = useProjectTable<ProjectMilestone>(project.id, 'milestoneDetails', 'مایلستون‌ها به‌روزرسانی شد');
  const rows = [...project.milestoneDetails].sort((a, b) => a.order - b.order);
  const columns: Array<GridColumn<ProjectMilestone>> = [
    { key: 'title', label: 'عنوان', required: true, width: '200px' },
    { key: 'output', label: 'خروجی', width: '200px' },
    { key: 'customerDeadline', label: 'ددلاین مشتری', type: 'date' },
    { key: 'developerDeadline', label: 'ددلاین برنامه‌نویس', type: 'date' },
    { key: 'actualDeliveryDate', label: 'تحویل واقعی', type: 'date' },
    { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(MILESTONE_STATUS_LABELS) },
    {
      key: 'note',
      label: 'هشدار',
      width: '160px',
      render: (m) => {
        const w = getMilestoneWarnings(m);
        return w.length ? <span className="px-2.5 text-xs font-semibold text-danger">{w.join('، ')}</span> : <span className="px-2.5 text-xs text-muted">—</span>;
      },
    },
  ];
  return (
    <Section title="مایلستون‌ها" icon={Flag} count={toPersianDigits(rows.length)}>
      <ExcelTable<ProjectMilestone>
        caption="مایلستون‌ها"
        rows={rows}
        readOnly={!canEdit}
        reorderable
        createRow={() => ({ id: createProjectId(), title: '', output: '', customerDeadline: '', developerDeadline: '', actualDeliveryDate: '', status: 'planned', note: '', order: 0, createdAt: nowIso(), updatedAt: nowIso() })}
        columns={columns}
        onChange={(next) => save(next.map((r, i) => ({ ...r, order: i, updatedAt: nowIso() })))}
      />
    </Section>
  );
}

function Actions({ project }: { project: PortalProject }) {
  const { canEdit } = useWorkspace();
  const members = useMemberOptions(project.actions.map((a) => a.assigneeId));
  const save = useProjectTable<ProjectAction>(project.id, 'actions', 'اقدام‌ها به‌روزرسانی شد');
  const today = getTodayIsoTehran();
  return (
    <Section title="اقدام‌ها" icon={ListTodo} count={toPersianDigits(project.actions.length)}>
      <ExcelTable<ProjectAction>
        caption="اقدام‌ها"
        rows={project.actions}
        readOnly={!canEdit}
        createRow={() => ({ id: createProjectId(), title: '', origin: '', assigneeId: '', createdAt: today, deadline: '', completedAt: '', status: 'open', description: '' })}
        columns={[
          { key: 'title', label: 'اقدام', required: true, width: '220px' },
          { key: 'origin', label: 'منشأ', width: '140px', placeholder: 'جلسه، تماس…' },
          { key: 'assigneeId', label: 'مسئول', type: 'select', options: members },
          { key: 'createdAt', label: 'ایجاد', type: 'date' },
          { key: 'deadline', label: 'ددلاین', type: 'date' },
          { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(ACTION_STATUS_LABELS) },
          { key: 'completedAt', label: 'تکمیل', type: 'date' },
          { key: 'description', label: 'توضیح', width: '220px' },
        ]}
        onChange={(rows) =>
          save(rows.map((r) => (r.status === 'done' && !r.completedAt ? { ...r, completedAt: today } : r)))
        }
      />
    </Section>
  );
}

function Meetings({ project }: { project: PortalProject }) {
  const { canEdit } = useWorkspace();
  const save = useProjectTable<ProjectMeeting>(project.id, 'meetings', 'جلسه‌ها به‌روزرسانی شد');
  return (
    <Section title="جلسه‌ها" icon={Users} count={toPersianDigits(project.meetings.length)}>
      <ExcelTable<ProjectMeeting>
        caption="جلسه‌ها"
        rows={project.meetings}
        readOnly={!canEdit}
        createRow={() => ({ id: createProjectId(), title: '', startsAt: '', onlineUrl: '', attendees: [], status: 'scheduled', outcome: '', minutesUrl: '', notHeldReason: '' })}
        columns={[
          { key: 'title', label: 'موضوع', required: true, width: '200px' },
          { key: 'startsAt', label: 'زمان جلسه', type: 'datetime', width: '230px' },
          { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(MEETING_STATUS_LABELS) },
          { key: 'attendees', label: 'حاضران', type: 'list', width: '200px' },
          { key: 'onlineUrl', label: 'لینک جلسه', type: 'url', width: '180px' },
          { key: 'outcome', label: 'نتیجه', width: '220px' },
          { key: 'minutesUrl', label: 'صورت‌جلسه', type: 'url', width: '180px' },
          { key: 'notHeldReason', label: 'دلیل برگزار نشدن', width: '180px' },
        ]}
        onChange={save}
      />
    </Section>
  );
}

function Assets({ project }: { project: PortalProject }) {
  const { canEdit } = useWorkspace();
  const saveAssets = useProjectTable<ProjectLink>(project.id, 'assets', 'دارایی‌ها به‌روزرسانی شد');
  const saveAddresses = useProjectTable<ProjectAddress>(project.id, 'addresses', 'آدرس‌ها به‌روزرسانی شد');
  return (
    <div className="flex flex-col gap-5">
      <Section title="دارایی‌ها و لینک‌ها" icon={Link2} count={toPersianDigits(project.assets.length)}>
        <ExcelTable<ProjectLink>
          caption="دارایی‌ها"
          rows={project.assets}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), title: '', url: '', kind: 'document', createdAt: nowIso(), description: '' })}
          columns={[
            { key: 'title', label: 'عنوان', required: true, width: '200px' },
            { key: 'kind', label: 'نوع', type: 'select', options: toOptions(ASSET_KIND_LABELS) },
            { key: 'url', label: 'نشانی', type: 'url', required: true, width: '240px' },
            { key: 'description', label: 'توضیح', width: '220px' },
          ]}
          onChange={saveAssets}
        />
      </Section>
      <Section title="آدرس‌ها و دسترسی‌ها" icon={FolderOpen} count={toPersianDigits(project.addresses.length)}>
        <ExcelTable<ProjectAddress>
          caption="آدرس‌ها"
          rows={project.addresses}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), title: '', url: '', credentialId: '', note: '' })}
          columns={[
            { key: 'title', label: 'عنوان', required: true, width: '200px' },
            { key: 'url', label: 'نشانی', type: 'url', required: true, width: '240px' },
            { key: 'credentialId', label: 'شناسهٔ دسترسی در گاوصندوق', width: '200px', placeholder: 'فقط شناسه، نه رمز' },
            { key: 'note', label: 'یادداشت', width: '220px' },
          ]}
          onChange={saveAddresses}
        />
        <p className="mt-2 text-xs text-muted">رمز عبور اینجا ذخیره نشود؛ فقط شناسهٔ مورد در گاوصندوق تیم.</p>
      </Section>
    </div>
  );
}

function HistoryTab({ project }: { project: PortalProject }) {
  if (!project.history.length) return <div className="card"><EmptyState art="calendar" title="هنوز رویدادی ثبت نشده" /></div>;
  return (
    <Section title="تاریخچه" icon={History} count={toPersianDigits(project.history.length)}>
      <ol className="relative flex flex-col gap-3 border-s border-line ps-4">
        {project.history.map((h) => (
          <li key={h.id} className="relative">
            <span className="absolute -start-[21px] top-1.5 size-2.5 rounded-full bg-accent" aria-hidden />
            <p className="text-sm font-semibold">{h.title}</p>
            <p className="text-xs text-muted">
              {formatJalaliHuman(h.at.slice(0, 10))}
              {h.actor ? ` · ${h.actor}` : ''}
            </p>
            {h.description ? <p className="mt-1 text-sm text-muted">{h.description}</p> : null}
          </li>
        ))}
      </ol>
    </Section>
  );
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { workspace, access, update, isAdmin, user, memberName } = useWorkspace();
  const projectId = decodeURIComponent(id);
  const project = workspace.projects.find((p) => p.id === projectId);
  const partial = access.partialProjectIds.includes(projectId);
  const tabs = useMemo(
    () =>
      partial
        ? ([{ value: 'actions', label: 'اقدام‌های من', icon: ListTodo }] as const)
        : ([
            { value: 'overview', label: 'مشخصات', icon: Info },
            { value: 'milestones', label: 'مایلستون‌ها', icon: Flag },
            { value: 'actions', label: 'اقدام‌ها', icon: ListTodo },
            { value: 'meetings', label: 'جلسه‌ها', icon: Users },
            { value: 'assets', label: 'دارایی‌ها و آدرس‌ها', icon: Link2 },
            { value: 'history', label: 'تاریخچه', icon: History },
          ] as const),
    [partial],
  );
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = tabs.some((t) => t.value === requested) ? (requested as Tab) : tabs[0].value;

  if (!project) {
    return (
      <div className="card">
        <EmptyState art="projects" title="پروژه پیدا نشد" text="ممکن است حذف شده باشد یا به آن دسترسی نداشته باشید." action={<Link href="/projects" className="font-semibold text-accent">بازگشت به لیست پروژه‌ها</Link>} />
      </div>
    );
  }

  const now = nowTehran();
  const computed = computeHealth(project, now.slice(0, 10), now);
  const health = effectiveHealth(project, computed.health);

  const archive = (status: 'active' | 'archived') =>
    update((ws) => {
      const p = ws.projects.find((x) => x.id === project.id);
      if (!p) return;
      p.recordStatus = status;
      touchProject(p, status === 'archived' ? 'پروژه بایگانی شد' : 'پروژه از بایگانی خارج شد', user.displayName);
    });

  return (
    <>
      <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-accent">
        <ArrowRight className="size-4" aria-hidden />
        لیست پروژه‌ها
      </Link>
      <PageHeader
        icon={FolderOpen}
        title={project.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr">{project.code}</span>
            <span>·</span>
            <span>{project.client || 'بدون مشتری'}</span>
            <Badge tone={stageTone(project)}>{stageLabel(project.stage)}</Badge>
            {!partial ? (
              <span title={health.source === 'manual' ? `سلامت دستی (محاسبه‌شده: ${HEALTH_LABELS[computed.health]})` : computed.reasons.length ? `محاسبه‌شده: ${computed.reasons.join('، ')}` : 'محاسبه‌شده'} data-testid="project-health">
                <Badge tone={HEALTH_TONE[health.health]} icon={health.source === 'manual' ? Hand : Calculator}>
                  {`${HEALTH_LABELS[health.health]} · ${health.source === 'manual' ? 'دستی' : 'خودکار'}`}
                </Badge>
              </span>
            ) : null}
            {project.orderStatus ? <Badge tone="info" icon={Receipt}>{`سفارش: ${project.orderStatus}`}</Badge> : null}
            {project.recordStatus === 'archived' ? <Badge>بایگانی</Badge> : null}
          </span>
        }
        actions={
          <>
            {project.keyDocuments.driveFolderUrl ? (
              <a href={project.keyDocuments.driveFolderUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold hover:border-accent hover:text-accent">
                <ExternalLink className="size-4" aria-hidden />
                پوشهٔ درایو
              </a>
            ) : null}
            {isAdmin ? (
              project.recordStatus === 'active' ? (
                <Button icon={Archive} onClick={() => archive('archived')}>بایگانی</Button>
              ) : (
                <Button icon={ArchiveRestore} onClick={() => archive('active')}>خروج از بایگانی</Button>
              )
            ) : null}
          </>
        }
      />
      {partial ? (
        <div role="note" className="mb-4 flex items-start gap-2 rounded-2xl border border-info/30 bg-info-soft p-3 text-sm text-info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          شما مالک یا مدیر فنی این پروژه نیستید؛ فقط اقدام‌هایی که مسئولشان هستید نمایش داده می‌شود.
        </div>
      ) : (
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <div className="card p-3 text-sm"><span className="text-muted">مالک: </span>{memberName(project.owner) || '—'}</div>
          <div className="card p-3 text-sm"><span className="text-muted">مدیر فنی: </span>{memberName(project.technicalManager) || '—'}</div>
          <div className="card flex items-center gap-1 p-3 text-sm"><CalendarClock className="size-4 text-muted" aria-hidden />{project.finalDeadline ? formatJalaliHuman(project.finalDeadline) : 'بدون ددلاین'}</div>
          <div className="card p-3 text-sm"><span className="text-muted">پیشرفت: </span>{toPersianDigits(project.progress)}٪</div>
        </div>
      )}
      <div className="mb-5">
        <Segmented<Tab> label="بخش‌های پروژه" value={tab} options={tabs.map((t) => ({ ...t }))} onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })} />
      </div>
      {tab === 'overview' ? <Overview key={project.updatedAt} project={project} /> : null}
      {tab === 'milestones' ? <Milestones project={project} /> : null}
      {tab === 'actions' ? <Actions project={project} /> : null}
      {tab === 'meetings' ? <Meetings project={project} /> : null}
      {tab === 'assets' ? <Assets project={project} /> : null}
      {tab === 'history' ? <HistoryTab project={project} /> : null}
    </>
  );
}
