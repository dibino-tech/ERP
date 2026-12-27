'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FileText,
  Flag,
  FolderOpen,
  HeartPulse,
  Check,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Link2,
  Plus,
  Video,
  ListTodo,
  Pencil,
  Save,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  computeHealth,
  effectiveHealth,
  nowTehran,
  weekStartOf,
} from '../../../../src/dashboard';
import { formatJalaliHuman, getTodayIsoTehran, toPersianDigits } from '../../../../src/jalali';
import {
  ACTION_STATUS_LABELS,
  AGREEMENT_STATUS_LABELS,
  ASSET_KIND_LABELS,
  MANUAL_HEALTH_LABELS,
  MEETING_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  PRD_STATUS_LABELS,
  stageLabel,
  toOptions,
} from '../../../../src/labels';
import { ACTION_ORIGIN_SUGGESTIONS } from '../../../../src/labels';
import { calculateProjectPriority, createProjectId,
  filterProjectActionsForDisplay,
  mergeVisibleActionEdits, getMilestoneWarnings, isHttpUrl } from '../../../../src/project-domain';
import type {
  ProjectAction,
  ProjectAddress,
  ProjectLink,
  ProjectMeeting,
  ProjectMilestone,
  MilestoneStatus,
  ProjectPriorityRatings,
} from '../../../../src/project-domain';
import type { PortalProject, WeeklyPulse } from '../../../../src/types';
import { Combobox } from '../../../../src/ui/combobox';
import { appendPreviousCodeNote, computeMeetingStatus, formatMeetingTimeRange, MEETING_COMPUTED_STATUS_LABELS, MEETING_DELIVERY_LABELS } from '../../../../src/erp-domain';
import { EmptyState } from '../../../../src/ui/empty-state';
import { BulkActionBar, FacetedFilterPopover } from '../../../../src/ui/smart/data-table-toolbar';
import { useToast } from '../../../../src/ui/toast';
import { MeetingDialog } from '../../../../src/ui/meetings/meeting-dialog';
import { CredentialDialog } from '../../../../src/ui/vault/credential-dialog';
import { VaultCard } from '../../../../src/ui/vault/vault-card';
import { ExcelTable } from '../../../../src/ui/excel-table';
import type { GridColumn } from '../../../../src/ui/excel-table';
import { applyDraft, draftFromProject, ProjectFields, RATING_OPTIONS, useMemberOptions, useProjectForm } from '../../../../src/ui/project-form';
import { touchProject } from '../../../../src/ui/project-helpers';
import { Badge, Button, cx, Field, Section, Segmented } from '../../../../src/ui/primitives';
import { OriginTag, StatusTag } from '../../../../src/ui/project-detail-parts';
import { CustomerNote, KeyDocsCard, LastPulseCard, ProjectHeader } from '../../../../src/ui/project-detail-parts';
import { useWorkspace } from '../../../../src/ui/workspace-context';

type Tab = 'milestones' | 'actions' | 'meetings' | 'pulses' | 'assets' | 'vault';

const nowIso = () => new Date().toISOString();

type PulseRow = Pick<WeeklyPulse, 'id' | 'weekStart' | 'health' | 'note' | 'author'>;

/** پالس هفتگی پروژه: جدول Excel‌مانند، ردیف خالی آخر برای ثبت هفتهٔ تازه. */
function Pulses({ project }: { project: PortalProject }) {
  const { workspace, update, me, user, memberName, can } = useWorkspace();
  const canEdit = can('projects.edit_own') || can('projects.edit_all');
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
        createRow={() => ({ id: createProjectId(), weekStart: '', health: '' as PulseRow['health'], note: '', author: '' })}
        defaults={() => ({ weekStart: weekStartOf(getTodayIsoTehran()), health: 'green' })}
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

function SpecValue({ label, children, wide, full }: { label: string; children: React.ReactNode; wide?: boolean; full?: boolean }) {
  // دسکتاپ (lg به بالا): برچسب و مقدار کنار هم در یک خط تا ارتفاع کمتر شود؛ موبایل مثل قبل زیر هم.
  return (
    <div
      className={cx(
        'flex min-w-0 flex-col gap-0.5',
        wide && 'col-span-2',
        full && 'col-span-full',
      )}
    >
      <dt className="shrink-0 text-[13px] font-semibold text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

const dash = <span className="text-muted">—</span>;

/** نمای فقط‌خواندنی مشخصات، امتیاز و سندها؛ ویرایش با دکمهٔ «ویرایش». */
function SpecView({ project }: { project: PortalProject }) {
  const { workspace, memberName } = useWorkspace();
  const customer = workspace.customers.find((c) => c.id === project.customerId)?.name ?? project.client;
  const score = calculateProjectPriority(project.ratings);
  const rating = (v: number | null) => (v === null ? dash : toPersianDigits(v));
  return (
    <div className="flex flex-col gap-4" data-testid="spec-view">
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3.5">
        <SpecValue label="مشتری">{customer || dash}</SpecValue>
        <SpecValue label="کد پروژه"><span dir="ltr">{project.code}</span></SpecValue>
        <SpecValue label="مرحله">{stageLabel(project.stage)}</SpecValue>
        <SpecValue label="سلامت دستی">{project.manualHealth ? MANUAL_HEALTH_LABELS[project.manualHealth] : 'خودکار (محاسبه‌شده)'}</SpecValue>
        <SpecValue label="وضعیت سفارش (تراز)">{project.orderStatus || dash}</SpecValue>
        <SpecValue label="بخش">{project.department || project.team || dash}</SpecValue>
        <SpecValue label="مالک پروژه">{project.owner ? memberName(project.owner) : dash}</SpecValue>
        <SpecValue label="مدیر فنی">{project.technicalManager ? memberName(project.technicalManager) : dash}</SpecValue>
        <SpecValue label="تاریخ ثبت / ددلاین نهایی" wide>
          {project.registeredAt ? formatJalaliHuman(project.registeredAt) : '—'}
          {' / '}
          {project.finalDeadline ? formatJalaliHuman(project.finalDeadline) : 'بدون ددلاین'}
        </SpecValue>
        <SpecValue label="برچسب‌ها" wide>
          {project.labels.length ? <span className="flex flex-wrap gap-1">{project.labels.map((l) => <Badge key={l}>{l}</Badge>)}</span> : dash}
        </SpecValue>
        <SpecValue label="توضیح" full>{project.desc ? <span className="whitespace-pre-line">{project.desc}</span> : dash}</SpecValue>
      </dl>
      <div className="border-t border-line pt-4">
        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold"><Star className="size-4 text-accent" aria-hidden />امتیاز اولویت: {score === null ? 'ناقص' : toPersianDigits(score)}</h3>
          <dl className="grid grid-cols-4 gap-2 text-center">
            {([['urgency', 'فوریت'], ['value', 'ارزش'], ['risk', 'ریسک'], ['dependency', 'وابستگی']] as const).map(([k, label]) => (
              <div key={k} className="rounded-tile bg-surface-2 px-2 py-1.5">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-bold">{rating(project.ratings[k])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

function Overview({ project, editing, setEditing }: { project: PortalProject; editing: boolean; setEditing: (v: boolean) => void }) {
  const { workspace, update } = useWorkspace();
  const form = useProjectForm(draftFromProject(project), project.id);
  const [ratings, setRatings] = useState<ProjectPriorityRatings>(project.ratings);
  const [docs, setDocs] = useState(project.keyDocuments);
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});
  const cancel = () => {
    form.setDraft(draftFromProject(project));
    setRatings(project.ratings);
    setDocs(project.keyDocuments);
    setDocErrors({});
    setEditing(false);
  };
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
      next.notes = appendPreviousCodeNote(cur.code, next.code, next.notes);
      next.desc = next.notes;
      next.ratings = ratings;
      next.keyDocuments = { ...docs, agreementUrl: docs.agreementUrl.trim() };
      touchProject(next);
      ws.projects[i] = next;
    });
    setEditing(false);
  };
  const score = calculateProjectPriority(ratings);
  const ratingField = (key: keyof ProjectPriorityRatings, label: string) => (
    <Field label={label}>
      <Combobox label={label} clearable value={ratings[key] === null ? '' : String(ratings[key])} options={RATING_OPTIONS} onChange={(v) => setRatings((r) => ({ ...r, [key]: v ? Number(v) : null }))} />
    </Field>
  );
  const docUrl = (key: 'prdUrl' | 'agreementUrl' | 'driveFolderUrl', label: string, hint?: string, placeholder = 'https://…') => (
    <Field label={label} htmlFor={`doc-${key}`} error={docErrors[key]} hint={hint}>
      <input id={`doc-${key}`} dir={key === 'agreementUrl' ? 'auto' : 'ltr'} className="field" value={docs[key]} aria-invalid={Boolean(docErrors[key]) || undefined} onChange={(e) => setDocs((d) => ({ ...d, [key]: e.target.value }))} placeholder={placeholder} />
    </Field>
  );
  const agreement = docs.agreementUrl.trim();
  const agreementNeedsStatus = Boolean(agreement) && docs.agreementStatus === 'none';

  if (!editing) {
    return (
      <Section
        title="مشخصات"
        icon={Info}
      >
        <SpecView project={project} />
      </Section>
    );
  }

  return (
    <Section
      title="ویرایش مشخصات"
      icon={Pencil}
      actions={
        <div className="flex gap-2">
          <Button icon={X} onClick={cancel}>انصراف</Button>
          <Button variant="primary" icon={Save} onClick={save} data-testid="save-project">ذخیره</Button>
        </div>
      }
    >
      <form noValidate className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <ProjectFields form={form} />
        <div className="grid gap-5 border-t border-line pt-4 xl:grid-cols-2">
          <div>
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold"><Star className="size-4 text-accent" aria-hidden />امتیاز اولویت: {score === null ? 'ناقص' : toPersianDigits(score)}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {ratingField('urgency', 'فوریت')}
              {ratingField('value', 'ارزش')}
              {ratingField('risk', 'ریسک')}
              {ratingField('dependency', 'وابستگی')}
            </div>
            <p className="mt-2 text-xs text-muted">امتیاز وقتی محاسبه می‌شود که هر چهار مورد پر باشد.</p>
          </div>
          <div>
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold"><FileText className="size-4 text-accent" aria-hidden />سندهای کلیدی</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {docUrl('prdUrl', 'لینک PRD')}
              <Field label="وضعیت PRD">
                <Combobox label="وضعیت PRD" value={docs.prdStatus} options={toOptions(PRD_STATUS_LABELS)} onChange={(v) => setDocs((d) => ({ ...d, prdStatus: (v || 'undefined') as typeof d.prdStatus }))} />
              </Field>
              {docUrl('agreementUrl', 'قرارداد (لینک یا نام فایل)', 'پس از ثبت لینک یا فایل، وضعیت قرارداد را هم تعیین کنید.', 'https://… یا contract.pdf')}
              <Field label="وضعیت قرارداد">
                <Combobox label="وضعیت قرارداد" value={docs.agreementStatus} options={toOptions(AGREEMENT_STATUS_LABELS)} onChange={(v) => setDocs((d) => ({ ...d, agreementStatus: (v || 'none') as typeof d.agreementStatus }))} invalid={agreementNeedsStatus} />
                {agreementNeedsStatus ? (
                  <p className="text-xs font-medium text-warn" data-testid="agreement-status-hint">
                    قرارداد ثبت شده ولی وضعیتش «ندارد» است؛ «ارسال‌شده» یا «امضاشده» را انتخاب کنید. تا آن موقع «ثبت‌شده/نامشخص» حساب می‌شود.
                  </p>
                ) : null}
              </Field>
              <div className="sm:col-span-2">{docUrl('driveFolderUrl', 'پوشهٔ درایو')}</div>
            </div>
          </div>
        </div>
      </form>
    </Section>
  );
}

const ACTIONS_TABLE_ID = 'project-actions-table';

/** تب «اقدام‌ها» را فعال می‌کند و صفحه را تا جدول اقدام‌ها اسکرول می‌دهد (حتی اگر تب هنوز رندر نشده باشد). */
function scrollToActionsTable() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.get('tab') !== 'actions') window.history.replaceState(null, '', '?tab=actions');
  let tries = 0;
  const go = () => {
    const el = document.getElementById(ACTIONS_TABLE_ID);
    if (el) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    } else if (tries++ < 20) {
      window.setTimeout(go, 50);
    }
  };
  window.requestAnimationFrame(go);
}

function useProjectTable<T>(projectId: string, key: 'milestoneDetails' | 'actions' | 'meetings' | 'assets' | 'addresses') {
  const { update } = useWorkspace();
  return (rows: T[]) =>
    update((ws) => {
      const p = ws.projects.find((x) => x.id === projectId);
      if (!p) return;
      (p[key] as unknown as T[]) = rows;
      touchProject(p);
    });
}

function Milestones({ project }: { project: PortalProject }) {
  const { can } = useWorkspace();
  const canEdit = can('projects.edit_own') || can('projects.edit_all');
  const save = useProjectTable<ProjectMilestone>(project.id, 'milestoneDetails');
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
        createRow={() => ({ id: createProjectId(), title: '', output: '', customerDeadline: '', developerDeadline: '', actualDeliveryDate: '', status: '' as MilestoneStatus, note: '', order: 0, createdAt: nowIso(), updatedAt: nowIso() })}
        defaults={() => ({ status: 'planned' })}
        columns={columns}
        onChange={(next) => save(next.map((r, i) => ({ ...r, order: i, updatedAt: nowIso() })))}
      />
    </Section>
  );
}

function Actions({ project }: { project: PortalProject }) {
  const { can } = useWorkspace();
  const canEdit = can('projects.edit_own') || can('projects.edit_all');
  const toast = useToast();
  const members = useMemberOptions(project.actions.map((a) => a.assigneeId));
  const save = useProjectTable<ProjectAction>(project.id, 'actions');
  const today = getTodayIsoTehran();
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { visible: filteredActions, hiddenDoneCount } = useMemo(
    () =>
      filterProjectActionsForDisplay(project.actions, {
        statusFilter,
        showDone,
        todayIso: today,
      }),
    [project.actions, statusFilter, showDone, today],
  );
  const isFiltered = statusFilter.length > 0 || (!showDone && hiddenDoneCount > 0);
  const openActions = project.actions.filter((a) => a.status === 'open' || a.status === 'in-progress');

  const bulkUpdateStatus = (nextStatus: ProjectAction['status']) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const prevSnapshot = project.actions.map((a) => ({ ...a }));
    save(
      project.actions.map((a) =>
        ids.includes(a.id)
          ? {
              ...a,
              status: nextStatus,
              completedAt: nextStatus === 'done' ? today : '',
            }
          : a,
      ),
    );
    setSelectedIds([]);
    toast(`${toPersianDigits(ids.length)} اقدام به وضعیت «${ACTION_STATUS_LABELS[nextStatus]}» تغییر کرد.`, 'ok', {
      action: {
        label: 'واگرد',
        onClick: () => save(prevSnapshot),
      },
    });
  };

  return (
    <Section
      id={ACTIONS_TABLE_ID}
      className="scroll-mt-24"
      headerClassName="max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5"
      title="اقدام‌ها"
      icon={ListTodo}
      count={
        isFiltered
          ? `${toPersianDigits(filteredActions.length)} از ${toPersianDigits(project.actions.length)}`
          : toPersianDigits(project.actions.length)
      }
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          {statusFilter.length === 0 ? (
            <Button
              size="sm"
              variant={showDone ? 'primary' : 'secondary'}
              icon={showDone ? EyeOff : Eye}
              aria-pressed={showDone}
              data-testid="toggle-show-done-actions"
              onClick={() => setShowDone((prev) => !prev)}
            >
              {showDone
                ? 'مخفی کردن انجام‌شده‌ها'
                : hiddenDoneCount > 0
                  ? `نمایش انجام‌شده‌ها (${toPersianDigits(hiddenDoneCount)})`
                  : 'نمایش انجام‌شده‌ها'}
            </Button>
          ) : null}
          <FacetedFilterPopover
            label="وضعیت"
            options={toOptions(ACTION_STATUS_LABELS)}
            selected={statusFilter}
            onChange={setStatusFilter}
          />
          {canEdit && openActions.length > 0 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setSelectedIds(selectedIds.length === openActions.length ? [] : openActions.map((a) => a.id))
              }
            >
              {selectedIds.length === openActions.length
                ? 'لغو انتخاب بازها'
                : `انتخاب بازها (${toPersianDigits(openActions.length)})`}
            </Button>
          ) : null}
        </div>
      }
    >
      <BulkActionBar count={selectedIds.length} onClear={() => setSelectedIds([])}>
        <Button size="sm" variant="secondary" onClick={() => bulkUpdateStatus('in-progress')}>
          تغییر به «در حال انجام»
        </Button>
        <Button size="sm" variant="primary" icon={Check} onClick={() => bulkUpdateStatus('done')}>
          ثبت به‌عنوان انجام‌شده
        </Button>
      </BulkActionBar>
      <ExcelTable<ProjectAction>
        caption="اقدام‌ها"
        className="pd-table"
        highlightNew
        cardQuery="(max-width: 1279px)"
        rows={filteredActions}
        rowClassName={(r) => (r.status === 'done' ? 'action-done-row' : undefined)}
        allowAdd={statusFilter.length === 0}
        readOnly={!canEdit}
        createRow={() => ({ id: createProjectId(), title: '', origin: '', assigneeId: '', createdAt: '', deadline: '', completedAt: '', status: '' as ProjectAction['status'], description: '' })}
        defaults={() => ({ createdAt: today, status: 'open' })}
        fit
        columns={[
          { key: 'title', label: 'اقدام', required: true, fitWidth: '18%', multiline: true },
          { key: 'origin', label: 'منشأ', placeholder: 'جلسه، تماس مشتری…', fitWidth: '6.5%', suggestions: ACTION_ORIGIN_SUGGESTIONS, adorn: (r) => <OriginTag origin={r.origin} /> },
          { key: 'assigneeId', label: 'مسئول', type: 'select', options: members, fitWidth: '9.5%' },
          { key: 'createdAt', label: 'ایجاد', type: 'date', fitWidth: '6.75rem' },
          { key: 'deadline', label: 'ددلاین', type: 'date', fitWidth: '6.75rem' },
          { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(ACTION_STATUS_LABELS), fitWidth: '6rem', adorn: (r) => <StatusTag status={r.status} /> },
          { key: 'completedAt', label: 'تکمیل', type: 'date', fitWidth: '6.75rem' },
          { key: 'description', label: 'توضیحات', multiline: true },
        ]}
        onChange={(rows) => {
          const visibleIds = new Set(filteredActions.map((a) => a.id));
          save(mergeVisibleActionEdits(project.actions, visibleIds, rows, today));
        }}
      />
      <CustomerNote actions={project.actions} />
    </Section>
  );
}

function Meetings({ project }: { project: PortalProject }) {
  const { workspace, can } = useWorkspace();
  const canEdit = can('projects.edit_own') || can('projects.edit_all');
  const save = useProjectTable<ProjectMeeting>(project.id, 'meetings');
  const [newMeetOpen, setNewMeetOpen] = useState(false);
  const erpProjectMeetings = (workspace.erpMeetings ?? [])
    .filter((m) => m.projectId === project.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="flex flex-col gap-5">
      <Section
        title="جلسات یکپارچهٔ این پروژه (تقویم و دوره‌ای)"
        icon={Video}
        count={toPersianDigits(erpProjectMeetings.length)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/meetings" className="text-xs font-semibold text-accent hover:underline">
              مدیریت همهٔ جلسات
            </Link>
            {canEdit ? (
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setNewMeetOpen(true)}>
                جلسهٔ جدید برای این پروژه
              </Button>
            ) : null}
          </div>
        }
      >
        {erpProjectMeetings.length === 0 ? (
          <p className="text-xs text-muted">
            هنوز جلسهٔ تقویمی برای این پروژه ساخته نشده است. با دکمهٔ «جلسهٔ جدید برای این پروژه» می‌توانید جلسهٔ
            موردی یا دوره‌ای با حاضرین همکار، مشتری و مهمان بسازید.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {erpProjectMeetings.map((m) => {
              const st = computeMeetingStatus(m);
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 p-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-sm">{m.title}</b>
                      <Badge tone={st === 'held' ? 'ok' : st === 'not-held' ? 'danger' : st === 'pending-status' ? 'warn' : 'info'}>
                        {MEETING_COMPUTED_STATUS_LABELS[st]}
                      </Badge>
                      <Badge tone="neutral">{MEETING_DELIVERY_LABELS[m.deliveryMode]}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {formatJalaliHuman(m.date)} · {formatMeetingTimeRange(m)}
                      {m.outcome ? ` · ${m.outcome.slice(0, 80)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {m.onlineUrl ? (
                      <a href={m.onlineUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent hover:underline">
                        لینک جلسه
                      </a>
                    ) : null}
                    <Link href="/meetings" className="text-xs font-semibold text-muted hover:text-accent">
                      جزئیات
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="جلسه‌ها" icon={Users} count={toPersianDigits(project.meetings.length)}>
        <ExcelTable<ProjectMeeting>
          caption="جلسه‌ها"
          rows={project.meetings}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), title: '', startsAt: '', onlineUrl: '', attendees: [], status: '' as ProjectMeeting['status'], outcome: '', minutesUrl: '', notHeldReason: '' })}
          defaults={() => ({ status: 'scheduled' })}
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

      <MeetingDialog
        key={`proj-meet-${project.id}-${newMeetOpen ? 'open' : 'closed'}`}
        open={newMeetOpen}
        defaultProjectId={project.id}
        onClose={() => setNewMeetOpen(false)}
      />
    </div>
  );
}

function Assets({ project }: { project: PortalProject }) {
  const { workspace, can } = useWorkspace();
  const canEdit = can('projects.edit_own') || can('projects.edit_all');
  const saveAssets = useProjectTable<ProjectLink>(project.id, 'assets');
  const saveAddresses = useProjectTable<ProjectAddress>(project.id, 'addresses');
  return (
    <div className="flex flex-col gap-5">
      <Section title="دارایی‌ها و لینک‌ها" icon={Link2} count={toPersianDigits(project.assets.length)}>
        <ExcelTable<ProjectLink>
          caption="دارایی‌ها"
          rows={project.assets}
          readOnly={!canEdit}
          createRow={() => ({ id: createProjectId(), title: '', url: '', kind: '' as ProjectLink['kind'], createdAt: nowIso(), description: '' })}
          defaults={() => ({ kind: 'document' })}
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
            {
              key: 'credentialId',
              label: 'اعتبارنامهٔ مرتبط در گاوصندوق',
              type: 'select',
              width: '220px',
              placeholder: 'انتخاب از گاوصندوق',
              options: (workspace.vaultCredentials ?? []).map((c) => ({ value: c.id, label: `${c.title} (${c.kind})` })),
            },
            { key: 'note', label: 'یادداشت', width: '220px' },
          ]}
          onChange={saveAddresses}
        />
        <p className="mt-2 text-xs text-muted">رمز عبور اینجا ذخیره نشود؛ فقط شناسهٔ مورد در گاوصندوق تیم.</p>
      </Section>
    </div>
  );
}


function ProjectVault({ project }: { project: PortalProject }) {
  const { workspace, refresh, can } = useWorkspace();
  const isAdmin = can('vault.manage');
  const [addOpen, setAddOpen] = useState(false);
  const creds = (workspace.vaultCredentials ?? []).filter((c) => c.projectId === project.id);
  const grants = workspace.vaultGrants ?? [];

  return (
    <Section
      title="گاوصندوق این پروژه"
      icon={KeyRound}
      count={toPersianDigits(creds.length)}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/vault" className="text-xs font-semibold text-accent hover:underline">
            باز کردن گاوصندوق کامل
          </Link>
          {isAdmin ? (
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>
              اعتبارنامهٔ جدید برای این پروژه
            </Button>
          ) : null}
        </div>
      }
    >
      <p className="mb-4 text-xs text-muted">
        فقط اعتبارنامه‌هایی که به شما دسترسی نفر‌به‌نفر داده شده است اینجا نمایش داده می‌شوند. عضویت در پروژه به‌تنهایی
        باعث نمایش رمزها نمی‌شود.
      </p>
      {creds.length === 0 ? (
        <EmptyState
          art="alerts"
          title="اعتبارنامهٔ مجازی برای این پروژه ندارید"
          text={isAdmin ? 'می‌توانید اعتبارنامه‌های این پروژه را ثبت و نفر‌به‌نفر به افراد مجاز تخصیص دهید.' : 'در صورت نیاز به دسترسی، با مدیر سامانه هماهنگ کنید.'}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {creds.map((cred) => (
            <VaultCard
              key={cred.id}
              credential={cred}
              projectName={project.name}
              grants={grants.filter((g) => g.credentialId === cred.id)}
              isAdmin={isAdmin}
            />
          ))}
        </div>
      )}
      {isAdmin ? (
        <CredentialDialog
          key={`proj-vault-${project.id}-${addOpen ? 'open' : 'closed'}`}
          open={addOpen}
          defaultProjectId={project.id}
          onClose={() => setAddOpen(false)}
          onSaved={() => void refresh()}
        />
      ) : null}
    </Section>
  );
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const [editing, setEditing] = useState(false);
  const { workspace, access, update, can } = useWorkspace();
  const isAdmin = can('projects.delete');
  const toast = useToast();
  const projectId = decodeURIComponent(id);
  const project = workspace.projects.find((p) => p.id === projectId);
  const partial = access.partialProjectIds.includes(projectId);
  // «مشخصات» تب جدا نیست و همیشه بالای صفحه دیده می‌شود؛ تاریخچه و فازها حذف شده‌اند.
  const tabs = useMemo(
    () =>
      partial
        ? ([{ value: 'actions', label: 'اقدام‌های من', icon: ListTodo }] as const)
        : ([
            // «اقدام‌ها» تب اول و پیش‌فرض صفحهٔ پروژه است.
            { value: 'actions', label: 'اقدام‌ها', icon: ListTodo },
            { value: 'milestones', label: 'مایلستون‌ها', icon: Flag },
            { value: 'meetings', label: 'جلسه‌ها', icon: Users },
            { value: 'pulses', label: 'پالس هفتگی', icon: HeartPulse },
            { value: 'assets', label: 'دارایی‌ها و آدرس‌ها', icon: Link2 },
            { value: 'vault', label: 'گاوصندوق', icon: KeyRound },
          ] as const),
    [partial],
  );
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = tabs.some((t) => t.value === requested) ? (requested as Tab) : tabs[0].value;

  const canEdit = can('projects.edit_own') || can('projects.edit_all');
  const openTab = (t: Tab) => () => window.history.replaceState(null, '', '?tab=' + t);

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

  const archive = (status: 'active' | 'archived') => {
    const prev = project.recordStatus;
    update((ws) => {
      const p = ws.projects.find((x) => x.id === project.id);
      if (!p) return;
      p.recordStatus = status;
      touchProject(p);
    });
    toast(status === 'archived' ? 'پروژه بایگانی شد.' : 'پروژه از بایگانی خارج شد.', 'ok', {
      action: {
        label: 'واگرد',
        onClick: () =>
          update((ws) => {
            const p = ws.projects.find((x) => x.id === project.id);
            if (!p) return;
            p.recordStatus = prev;
            touchProject(p);
          }),
      },
    });
  };

  return (
    <>
      <Link href="/projects" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted hover:text-accent">
        <ArrowRight className="size-4" aria-hidden />
        لیست پروژه‌ها
      </Link>
      <ProjectHeader
        project={project}
        health={health}
        computed={computed}
        partial={partial}
        onOpenActions={scrollToActionsTable}
        onEdit={canEdit ? () => setEditing(true) : undefined}
        actions={
          <>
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
        <div role="note" className="mb-4 flex items-start gap-2 rounded-tile border border-info/30 bg-info-soft p-3 text-sm text-info">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          شما مالک یا مدیر فنی این پروژه نیستید؛ فقط اقدام‌هایی که مسئولشان هستید نمایش داده می‌شود.
        </div>
      ) : null}
      {!partial ? (
        <div className="grid gap-section min-[1760px]:grid-cols-[minmax(0,1fr)_380px] min-[1760px]:items-start" data-testid="project-detail-grid">
          <div className="flex min-w-0 flex-col gap-4">
    <div className="mb-4">
      {/* تعویض تب فقط نشانی را با History API عوض می‌کند (بدون درخواست به سرور) تا کلیک فوری پاسخ دهد. */}
      <Segmented<Tab> label="بخش‌های پروژه" value={tab} options={tabs.map((t) => ({ ...t }))} onChange={(t) => window.history.replaceState(null, '', `?tab=${t}`)} />
    </div>
        {tab === 'milestones' ? <Milestones project={project} /> : null}
        {tab === 'actions' ? <Actions project={project} /> : null}
        {tab === 'meetings' ? <Meetings project={project} /> : null}
        {tab === 'pulses' ? <Pulses project={project} /> : null}
        {tab === 'assets' ? <Assets project={project} /> : null}
        {tab === 'vault' ? <ProjectVault project={project} /> : null}
          </div>
          <aside className="flex min-w-0 flex-col gap-section" data-testid="project-detail-side">
            {editing ? (
              <Overview key={project.updatedAt} project={project} editing setEditing={setEditing} />
            ) : (
              <>
                <Overview key={project.updatedAt} project={project} editing={false} setEditing={setEditing} />
                <KeyDocsCard project={project} onOpenVault={openTab('vault')} />
                <LastPulseCard project={project} onOpenPulses={openTab('pulses')} />
              </>
            )}
          </aside>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
    <div className="mb-4">
      {/* تعویض تب فقط نشانی را با History API عوض می‌کند (بدون درخواست به سرور) تا کلیک فوری پاسخ دهد. */}
      <Segmented<Tab> label="بخش‌های پروژه" value={tab} options={tabs.map((t) => ({ ...t }))} onChange={(t) => window.history.replaceState(null, '', `?tab=${t}`)} />
    </div>
        {tab === 'milestones' ? <Milestones project={project} /> : null}
        {tab === 'actions' ? <Actions project={project} /> : null}
        {tab === 'meetings' ? <Meetings project={project} /> : null}
        {tab === 'pulses' ? <Pulses project={project} /> : null}
        {tab === 'assets' ? <Assets project={project} /> : null}
        {tab === 'vault' ? <ProjectVault project={project} /> : null}
        </div>
      )}
    </>
  );
}
