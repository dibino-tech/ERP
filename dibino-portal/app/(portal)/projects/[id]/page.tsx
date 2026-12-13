'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Calculator,
  CalendarClock,
  ExternalLink,
  FileText,
  Flag,
  FolderOpen,
  Hand,
  HeartPulse,
  Check,
  Info,
  KeyRound,
  Link2,
  Plus,
  Video,
  ListTodo,
  Paperclip,
  Pencil,
  Receipt,
  Save,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  AGREEMENT_STATE_LABELS,
  agreementState,
  computeHealth,
  effectiveHealth,
  HEALTH_LABELS,
  latestPulseByProject,
  nowTehran,
  prdState,
  PROGRESS_BASIS_LABELS,
  projectInsight,
  weekStartOf,
} from '../../../../src/dashboard';
import type { ProjectHealth } from '../../../../src/dashboard';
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
  tarazLabel,
  toOptions,
} from '../../../../src/labels';
import { ACTION_ORIGIN_SUGGESTIONS } from '../../../../src/labels';
import { calculateProjectPriority, createProjectId, getMilestoneWarnings, isHttpUrl } from '../../../../src/project-domain';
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
import type { Tone } from '../../../../src/ui/primitives';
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
import { stageTone, touchProject } from '../../../../src/ui/project-helpers';
import { Badge, Button, cx, Field, PageHeader, Section, Segmented } from '../../../../src/ui/primitives';
import { useWorkspace } from '../../../../src/ui/workspace-context';

type Tab = 'milestones' | 'actions' | 'meetings' | 'pulses' | 'assets' | 'vault';

const nowIso = () => new Date().toISOString();
const HEALTH_TONE: Record<ProjectHealth, Tone> = { critical: 'danger', 'at-risk': 'warn', healthy: 'ok', paused: 'neutral', done: 'info' };
const HEALTH_DOT: Record<ProjectHealth, string> = { critical: 'bg-danger', 'at-risk': 'bg-warn', healthy: 'bg-ok', paused: 'bg-muted', done: 'bg-info' };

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
        'flex min-w-0 flex-col gap-0.5 lg:flex-row lg:items-baseline lg:gap-2',
        wide && 'sm:col-span-2 lg:col-span-2',
        full && 'col-span-full',
      )}
    >
      <dt className="shrink-0 text-xs font-semibold text-muted lg:after:content-[':']">{label}</dt>
      <dd className="min-w-0 break-words text-sm lg:leading-snug">{children}</dd>
    </div>
  );
}

const dash = <span className="text-muted">—</span>;

/** نمای فقط‌خواندنی مشخصات، امتیاز و سندها؛ ویرایش با دکمهٔ «ویرایش». */
function SpecView({ project }: { project: PortalProject }) {
  const { workspace, memberName } = useWorkspace();
  const customer = workspace.customers.find((c) => c.id === project.customerId)?.name ?? project.client;
  const score = calculateProjectPriority(project.ratings);
  const kd = project.keyDocuments;
  const agreement = kd.agreementUrl.trim();
  const ag = agreementState(kd);
  const prd = prdState(kd);
  const rating = (v: number | null) => (v === null ? dash : toPersianDigits(v));
  return (
    <div className="flex flex-col gap-5 lg:gap-2.5" data-testid="spec-view">
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-1.5">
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
      <div className="grid gap-4 border-t border-line pt-4 lg:flex lg:flex-wrap lg:items-center lg:gap-x-8 lg:gap-y-1.5 lg:pt-2">
        <div className="lg:flex lg:items-center lg:gap-3">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold lg:mb-0 lg:shrink-0"><Star className="size-4 text-accent" aria-hidden />امتیاز اولویت: {score === null ? 'ناقص' : toPersianDigits(score)}</h3>
          <dl className="grid grid-cols-4 gap-2 text-center lg:flex lg:gap-1.5">
            {([['urgency', 'فوریت'], ['value', 'ارزش'], ['risk', 'ریسک'], ['dependency', 'وابستگی']] as const).map(([k, label]) => (
              <div key={k} className="rounded-xl bg-surface-2/60 px-2 py-1.5 lg:flex lg:items-baseline lg:gap-1.5 lg:rounded-lg lg:px-2.5 lg:py-0.5">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-bold">{rating(project.ratings[k])}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="lg:flex lg:min-w-0 lg:flex-1 lg:items-center lg:gap-3">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold lg:mb-0 lg:shrink-0"><FileText className="size-4 text-accent" aria-hidden />سندهای کلیدی</h3>
          <dl className="grid gap-2 text-sm lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <dt className="text-muted">PRD:</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Badge tone={prd === 'approved' ? 'ok' : prd === 'unapproved' ? 'info' : 'warn'}>{prd === 'missing' ? 'بدون PRD' : PRD_STATUS_LABELS[kd.prdStatus]}</Badge>
                {kd.prdUrl ? <a href={kd.prdUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"><ExternalLink className="size-3.5" aria-hidden />بازکردن PRD</a> : null}
              </dd>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <dt className="text-muted">قرارداد:</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Badge tone={ag === 'signed' ? 'ok' : ag === 'none' ? 'warn' : 'info'}>{AGREEMENT_STATE_LABELS[ag]}</Badge>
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
              </dd>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <dt className="text-muted">پوشهٔ درایو:</dt>
              <dd>{kd.driveFolderUrl ? <a href={kd.driveFolderUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"><ExternalLink className="size-3.5" aria-hidden />بازکردن</a> : dash}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

function Overview({ project }: { project: PortalProject }) {
  const { workspace, update, canEdit } = useWorkspace();
  const [editing, setEditing] = useState(false);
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
        className="lg:p-4 lg:[&>div:first-child]:mb-2.5"
        actions={canEdit ? <Button icon={Pencil} onClick={() => setEditing(true)} data-testid="edit-project">ویرایش</Button> : null}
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

/** خلاصهٔ فقط‌خواندنی بالای صفحه: اقدام‌ها، سلامت و ریسک، موعد بعدی، آخرین پالس. */
function ProjectSummary({ project }: { project: PortalProject }) {
  const { workspace, memberName } = useWorkspace();
  const ins = projectInsight(project);
  const pulse = latestPulseByProject(workspace.pulses.filter((x) => x.projectId === project.id)).get(project.id) ?? null;
  const reasons = ins.attentionReasons.length ? ins.attentionReasons : ins.reasons;
  const card = 'card flex min-w-0 flex-col gap-1 p-3';
  return (
    <div className="mb-4 flex flex-col gap-2" data-testid="project-summary">
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className={card}>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted"><HeartPulse className="size-3.5" aria-hidden />سلامت و ریسک</span>
          <span className="flex items-center gap-2">
            <span className={cx('size-2.5 rounded-full', HEALTH_DOT[ins.health])} aria-hidden />
            <b>{HEALTH_LABELS[ins.health]}</b>
            <span className="text-xs text-muted">{ins.healthSource === 'manual' ? `دستی · خودکار: ${HEALTH_LABELS[ins.computedHealth]}` : 'خودکار'}</span>
          </span>
          <span className="truncate text-xs text-muted" title={reasons.join('، ')}>{reasons.length ? reasons.join('، ') : 'ریسک فعالی دیده نشد'}</span>
        </div>
        <a
          href={`/projects/${encodeURIComponent(project.id)}?tab=actions`}
          onClick={(e) => {
            e.preventDefault();
            scrollToActionsTable();
          }}
          className={cx(card, 'hover:border-accent')}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted"><ListTodo className="size-3.5" aria-hidden />اقدام‌ها</span>
          <span><b>{toPersianDigits(ins.openActions)}</b> باز{ins.overdueActions ? <b className="ms-2 text-danger">{`${toPersianDigits(ins.overdueActions)} معوق`}</b> : null}</span>
          <span className="text-xs text-muted">{`از ${toPersianDigits(project.actions.length)} اقدام ثبت‌شده`}</span>
        </a>
        <div className={card}>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted"><Flag className="size-3.5" aria-hidden />موعد / مایلستون بعدی</span>
          {ins.next ? (
            <>
              <b className="truncate" title={ins.next.title}>{ins.next.kind === 'final' ? 'ددلاین نهایی' : ins.next.title}</b>
              <span className={cx('text-xs', ins.next.overdue ? 'font-semibold text-danger' : 'text-muted')}>{ins.next.date ? `${formatJalaliHuman(ins.next.date)}${ins.next.overdue ? ' · گذشته' : ''}` : 'بدون تاریخ'}</span>
            </>
          ) : (
            <span className="text-sm text-muted">مایلستون یا ددلاینی ثبت نشده</span>
          )}
        </div>
        <div className={card}>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted"><HeartPulse className="size-3.5" aria-hidden />آخرین پالس</span>
          {pulse ? (
            <>
              <span className="flex items-center gap-2"><Badge tone={pulse.health === 'green' ? 'ok' : pulse.health === 'yellow' ? 'warn' : 'danger'}>{MANUAL_HEALTH_LABELS[pulse.health]}</Badge><span className="text-xs text-muted">{`هفتهٔ ${formatJalaliHuman(pulse.weekStart)}`}</span></span>
              <span className="truncate text-xs text-muted" title={pulse.note}>{pulse.note || 'بدون یادداشت'}{pulse.author ? ` · ${memberName(pulse.author)}` : ''}</span>
            </>
          ) : (
            <span className="text-sm text-muted">هنوز پالسی ثبت نشده</span>
          )}
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted">
        <span>مالک: <b className="text-fg">{project.owner ? memberName(project.owner) : '—'}</b></span>
        <span>مدیر فنی: <b className="text-fg">{project.technicalManager ? memberName(project.technicalManager) : '—'}</b></span>
        <span className="flex items-center gap-1"><CalendarClock className="size-3.5" aria-hidden />{project.finalDeadline ? `ددلاین نهایی ${formatJalaliHuman(project.finalDeadline)}` : 'بدون ددلاین نهایی'}</span>
        <span title={ins.progressBasis ? PROGRESS_BASIS_LABELS[ins.progressBasis] : 'مبنایی برای محاسبهٔ پیشرفت نیست'} data-testid="summary-progress">پیشرفت: <b className="text-fg">{ins.progress === null ? '—' : `${toPersianDigits(ins.progress)}٪`}</b></span>
      </p>
    </div>
  );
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
  const { canEdit } = useWorkspace();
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
  const { canEdit } = useWorkspace();
  const toast = useToast();
  const members = useMemberOptions(project.actions.map((a) => a.assigneeId));
  const save = useProjectTable<ProjectAction>(project.id, 'actions');
  const today = getTodayIsoTehran();
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const filteredActions = statusFilter.length
    ? project.actions.filter((a) => statusFilter.includes(a.status))
    : project.actions;
  const openActions = project.actions.filter((a) => a.status === 'open' || a.status === 'in-progress');

  const bulkUpdateStatus = (nextStatus: ProjectAction['status']) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const prevSnapshot = project.actions.map((a) => ({ ...a }));
    save(
      project.actions.map((a) =>
        ids.includes(a.id)
          ? { ...a, status: nextStatus, completedAt: nextStatus === 'done' ? today : a.completedAt }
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
      title="اقدام‌ها"
      icon={ListTodo}
      count={
        statusFilter.length
          ? `${toPersianDigits(filteredActions.length)} از ${toPersianDigits(project.actions.length)}`
          : toPersianDigits(project.actions.length)
      }
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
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
        rows={filteredActions}
        allowAdd={statusFilter.length === 0}
        readOnly={!canEdit}
        createRow={() => ({ id: createProjectId(), title: '', origin: '', assigneeId: '', createdAt: '', deadline: '', completedAt: '', status: '' as ProjectAction['status'], description: '' })}
        defaults={() => ({ createdAt: today, status: 'open' })}
        fit
        columns={[
          { key: 'title', label: 'اقدام', required: true },
          { key: 'origin', label: 'منشأ', placeholder: 'جلسه، تماس مشتری…', fitWidth: '8%', suggestions: ACTION_ORIGIN_SUGGESTIONS },
          { key: 'assigneeId', label: 'مسئول', type: 'select', options: members, fitWidth: '10%' },
          { key: 'createdAt', label: 'ایجاد', type: 'date', fitWidth: '7.25rem' },
          { key: 'deadline', label: 'ددلاین', type: 'date', fitWidth: '7.25rem' },
          { key: 'status', label: 'وضعیت', type: 'select', options: toOptions(ACTION_STATUS_LABELS), fitWidth: '6.75rem' },
          { key: 'completedAt', label: 'تکمیل', type: 'date', fitWidth: '7.25rem' },
          { key: 'description', label: 'توضیحات', fitWidth: '20%', clamp: true },
        ]}
        onChange={(rows) => {
          const stamped = rows.map((r) => (r.status === 'done' && !r.completedAt ? { ...r, completedAt: today } : r));
          if (statusFilter.length === 0) {
            save(stamped);
            return;
          }
          const hidden = project.actions.filter((a) => !statusFilter.includes(a.status));
          save([...hidden, ...stamped]);
        }}
      />
    </Section>
  );
}

function Meetings({ project }: { project: PortalProject }) {
  const { workspace, canEdit } = useWorkspace();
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
  const { workspace, canEdit } = useWorkspace();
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
  const { workspace, isAdmin, refresh } = useWorkspace();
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
  const { workspace, access, update, isAdmin } = useWorkspace();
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
            <Badge tone={project.orderStatus ? 'info' : 'neutral'} icon={Receipt}>{tarazLabel(project.orderStatus)}</Badge>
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
        <ProjectSummary project={project} />
      )}
      {!partial ? (
        <div className="mb-5">
          <Overview key={project.updatedAt} project={project} />
        </div>
      ) : null}
      <div className="mb-5">
        {/* تعویض تب فقط نشانی را با History API عوض می‌کند (بدون درخواست به سرور) تا کلیک فوری پاسخ دهد. */}
        <Segmented<Tab> label="بخش‌های پروژه" value={tab} options={tabs.map((t) => ({ ...t }))} onChange={(t) => window.history.replaceState(null, '', `?tab=${t}`)} />
      </div>
      {tab === 'milestones' ? <Milestones project={project} /> : null}
      {tab === 'actions' ? <Actions project={project} /> : null}
      {tab === 'meetings' ? <Meetings project={project} /> : null}
      {tab === 'pulses' ? <Pulses project={project} /> : null}
      {tab === 'assets' ? <Assets project={project} /> : null}
      {tab === 'vault' ? <ProjectVault project={project} /> : null}
    </>
  );
}
