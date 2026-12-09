'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Archive,
  CalendarClock,
  CircleDot,
  FolderKanban,
  GripVertical,
  LayoutGrid,
  List,
  ListChecks,
  Plus,
  Receipt,
  Search,
  Star,
  TriangleAlert,
  UserRound,
  CircleCheck,
} from 'lucide-react';
import { formatJalaliHuman, toPersianDigits } from '../../../src/jalali';
import { departmentOptions, stageFilterOptions, stageLabel, tarazLabel } from '../../../src/labels';
import { calculateProjectPriority, createProjectId } from '../../../src/project-domain';
import type { PortalProject } from '../../../src/types';
import { normalizeWorkspacePayload } from '../../../src/workspace-config';
import { comparePriority, HEALTH_LABELS, nowTehran, PROGRESS_BASIS_LABELS, projectInsight } from '../../../src/dashboard';
import type { ProjectHealth, ProjectInsight } from '../../../src/dashboard';
import { Combobox } from '../../../src/ui/combobox';
import { Dialog } from '../../../src/ui/dialog';
import { EmptyState } from '../../../src/ui/empty-state';
import { applyDraft, newProjectDraft, ProjectFields, useProjectForm } from '../../../src/ui/project-form';
import { Badge, Button, cx, PageHeader, Segmented } from '../../../src/ui/primitives';
import { stageTone } from '../../../src/ui/project-helpers';
import { useWorkspace } from '../../../src/ui/workspace-context';

type Filter = 'all' | 'active' | 'attention' | 'done' | 'archived';
type Sort = 'manual' | 'priority' | 'deadline' | 'name';

const DOT: Record<ProjectHealth, string> = { critical: 'bg-danger', 'at-risk': 'bg-warn', healthy: 'bg-ok', paused: 'bg-muted', done: 'bg-info' };

function HealthDot({ health, manual, reasons }: { health: ProjectHealth; manual: boolean; reasons: string[] }) {
  const label = `سلامت: ${HEALTH_LABELS[health]}${manual ? ' (دستی)' : ''}${reasons.length ? ` · ${reasons.join('، ')}` : ''}`;
  return <span className={cx('inline-block size-2.5 shrink-0 rounded-full', DOT[health])} role="img" aria-label={label} title={label} data-testid="health-dot" data-health={health} />;
}

function CreateProject({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { workspace, update, me, isAdmin } = useWorkspace();
  const router = useRouter();
  const form = useProjectForm(newProjectDraft(workspace.settings.codePrefix, workspace.projects.map((p) => p.code), isAdmin ? '' : me?.id ?? ''));
  const submit = () => {
    if (!form.validate()) return;
    const id = createProjectId();
    const customer = workspace.customers.find((c) => c.id === form.draft.customerId);
    const now = new Date().toISOString();
    const base = normalizeWorkspacePayload({ projects: [{ id, name: form.draft.name || 'پروژه', stage: form.draft.stage }] }).projects[0] as PortalProject;
    const project = applyDraft({ ...base, createdAt: now, order: workspace.projects.length, defaultOrder: workspace.projects.length, tone: (workspace.projects.length % 14) + 1 }, form.draft, customer?.name ?? '');
    update((ws) => {
      ws.projects.push(project);
    });
    onClose();
    router.push(`/projects/${encodeURIComponent(id)}`);
  };
  return (
    <Dialog
      open={open}
      title="پروژهٔ جدید"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>انصراف</Button>
          <Button variant="primary" icon={Plus} onClick={submit}>
            ساخت پروژه
          </Button>
        </>
      }
    >
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <ProjectFields form={form} compact />
      </form>
    </Dialog>
  );
}

export default function ProjectsPage() {
  const { workspace, update, canEdit, memberName, access, user } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const team = params.get('team') ?? '';
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState(() => params.get('customer') ?? '');
  const [stage, setStage] = useState('');
  // پیش‌فرض: امتیاز اولویت (مثل داشبورد)؛ ترتیب دستی همچنان قابل انتخاب است.
  const [sort, setSort] = useState<Sort>('priority');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  // نحوهٔ نمایش و ترتیب چیدمان برای هر کاربر در مرورگر ذخیره می‌شود تا با رفتن به تب دیگر،
  // جزئیات پروژه، Refresh یا بستن و باز کردن سیستم حفظ شود.
  const prefsKey = user?.username ? `portal:projects-list-prefs:${user.username}` : '';
  const [prefsReady, setPrefsReady] = useState(false);
  /* eslint-disable react-hooks/set-state-in-effect -- خواندن localStorage فقط بعد از mount ممکن است (SSR/hydration) */
  useEffect(() => {
    if (!prefsKey) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(prefsKey) ?? 'null') as { sort?: string; view?: string } | null;
      if (saved?.sort && ['manual', 'priority', 'deadline', 'name'].includes(saved.sort)) setSort(saved.sort as Sort);
      if (saved?.view === 'grid' || saved?.view === 'list') setView(saved.view);
    } catch {
      // ذخیره‌سازی در دسترس نیست؛ مقدار پیش‌فرض می‌ماند.
    }
    setPrefsReady(true);
  }, [prefsKey]);
  /* eslint-enable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!prefsKey || !prefsReady) return;
    try {
      window.localStorage.setItem(prefsKey, JSON.stringify({ sort, view }));
    } catch {
      // نادیده گرفته می‌شود.
    }
  }, [prefsKey, prefsReady, sort, view]);
  const [creating, setCreating] = useState(() => params.get('new') === '1' && canEdit);
  const dragId = useRef<string | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (params.get('focus') === 'search') search.current?.focus();
  }, [params]);

  const insights = useMemo(() => {
    const now = nowTehran();
    return new Map<string, ProjectInsight>(workspace.projects.map((p) => [p.id, projectInsight(p, { now })]));
  }, [workspace.projects]);
  const attentionOf = (p: PortalProject) => p.recordStatus === 'active' && Boolean(insights.get(p.id)?.attention);
  const active = workspace.projects.filter((p) => p.recordStatus === 'active');
  const counts = {
    all: active.length,
    active: active.filter((p) => p.status === 'progress').length,
    attention: active.filter(attentionOf).length,
    done: active.filter((p) => p.status === 'done').length,
    archived: workspace.projects.length - active.length,
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = workspace.projects.filter((p) => {
      if (filter === 'archived') return p.recordStatus === 'archived';
      if (p.recordStatus === 'archived') return false;
      if (filter === 'active') return p.status === 'progress';
      if (filter === 'attention') return attentionOf(p);
      if (filter === 'done') return p.status === 'done';
      return true;
    });
    if (team) out = out.filter((p) => (p.department || p.team) === team);
    if (customer) out = out.filter((p) => p.customerId === customer);
    if (stage) out = out.filter((p) => (stage === 'none' ? p.stage === '' : p.stage === stage));
    if (q) out = out.filter((p) => `${p.name} ${p.client} ${p.code} ${memberName(p.owner)} ${p.labels.join(' ')}`.toLowerCase().includes(q));
    const sorted = [...out];
    if (sort === 'manual') sorted.sort((a, b) => a.order - b.order);
    if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    const nextDate = (p: PortalProject) => insights.get(p.id)?.next?.date || '9999';
    if (sort === 'deadline') sorted.sort((a, b) => nextDate(a).localeCompare(nextDate(b)) || a.order - b.order);
    if (sort === 'priority')
      sorted.sort((a, b) =>
        comparePriority(
          { score: calculateProjectPriority(a.ratings), overdueActions: insights.get(a.id)?.overdueActions ?? 0, order: a.order },
          { score: calculateProjectPriority(b.ratings), overdueActions: insights.get(b.id)?.overdueActions ?? 0, order: b.order },
        ),
      );
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.projects, filter, team, customer, stage, query, sort, memberName, insights]);

  const canDrag = canEdit && sort === 'manual' && access.scope === 'all';
  const drop = (targetId: string) => {
    const from = dragId.current;
    dragId.current = null;
    if (!from || from === targetId) return;
    update((ws) => {
      const ordered = [...ws.projects].sort((a, b) => a.order - b.order);
      const fi = ordered.findIndex((p) => p.id === from);
      const ti = ordered.findIndex((p) => p.id === targetId);
      const [moved] = ordered.splice(fi, 1);
      if (moved) ordered.splice(ti, 0, moved);
      ordered.forEach((p, i) => (p.order = i));
    });
  };

  const labelColor = (name: string) => workspace.labels.find((l) => l.name === name)?.color ?? 'orange';

  return (
    <>
      <PageHeader
        icon={FolderKanban}
        title={team ? `پروژه‌های ${team}` : 'لیست پروژه‌ها'}
        subtitle={`${toPersianDigits(list.length)} پروژه در این نما`}
        actions={
          <>
            {team ? <Button onClick={() => router.push('/projects')}>همهٔ بخش‌ها</Button> : null}
            {canEdit ? (
              <Button variant="primary" icon={Plus} onClick={() => setCreating(true)} data-testid="new-project">
                پروژهٔ جدید
              </Button>
            ) : null}
          </>
        }
      />
      <div className="card mb-5 flex flex-col gap-3 p-3">
        <Segmented<Filter>
          label="وضعیت پروژه"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'همه', count: toPersianDigits(counts.all), icon: ListChecks },
            { value: 'active', label: 'در حال انجام', count: toPersianDigits(counts.active), icon: CircleDot },
            { value: 'attention', label: 'نیازمند توجه', count: toPersianDigits(counts.attention), icon: TriangleAlert },
            { value: 'done', label: 'تکمیل‌شده', count: toPersianDigits(counts.done), icon: CircleCheck },
            { value: 'archived', label: 'بایگانی', count: toPersianDigits(counts.archived), icon: Archive },
          ]}
        />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
          <label className="field flex items-center gap-2 !py-0">
            <Search className="size-4 text-muted" aria-hidden />
            <input id="project-search" ref={search} aria-label="جست‌وجوی پروژه" placeholder="جست‌وجوی نام، کد، مشتری یا مالک…" className="h-10 flex-1 bg-transparent outline-none" value={query} onChange={(e) => setQuery(e.target.value)} />
            <kbd className="hidden text-xs text-muted lg:inline">Ctrl K</kbd>
          </label>
          <Combobox label="فیلتر مشتری" placeholder="همهٔ مشتریان" clearable value={customer} onChange={setCustomer} options={workspace.customers.map((c) => ({ value: c.id, label: c.name }))} />
          <Combobox label="فیلتر مرحله" placeholder="همهٔ مرحله‌ها" clearable value={stage} onChange={setStage} options={stageFilterOptions()} />
          <Combobox
            label="مرتب‌سازی"
            value={sort}
            onChange={(v) => setSort((v || 'priority') as Sort)}
            options={[
              { value: 'priority', label: 'امتیاز اولویت' },
              { value: 'deadline', label: 'نزدیک‌ترین موعد' },
              { value: 'manual', label: 'ترتیب دستی' },
              { value: 'name', label: 'نام پروژه' },
            ]}
          />
          <div className="flex justify-end gap-1 rounded-xl bg-surface-2 p-1">
            <button type="button" aria-label="نمای کارتی" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={cx('grid size-9 place-items-center rounded-lg', view === 'grid' ? 'bg-surface text-accent shadow-sm' : 'text-muted')}>
              <LayoutGrid className="size-4" aria-hidden />
            </button>
            <button type="button" aria-label="نمای فهرستی" aria-pressed={view === 'list'} onClick={() => setView('list')} className={cx('grid size-9 place-items-center rounded-lg', view === 'list' ? 'bg-surface text-accent shadow-sm' : 'text-muted')}>
              <List className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            art="projects"
            title={workspace.projects.length ? 'پروژه‌ای با این فیلترها نیست' : 'هنوز پروژه‌ای ثبت نشده'}
            text={workspace.projects.length ? 'جست‌وجو یا فیلترها را تغییر دهید.' : 'اولین پروژه را بسازید تا در داشبورد و زمان‌بندی دیده شود.'}
            action={canEdit ? <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>پروژهٔ جدید</Button> : null}
          />
        </div>
      ) : (
        <div className={view === 'grid' ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'flex flex-col gap-2'}>
          {list.map((p) => {
            const score = calculateProjectPriority(p.ratings);
            const partial = access.partialProjectIds.includes(p.id);
            const ins = insights.get(p.id);
            return (
              <article
                key={p.id}
                draggable={canDrag}
                onDragStart={() => (dragId.current = p.id)}
                onDragOver={(e) => canDrag && e.preventDefault()}
                onDrop={() => drop(p.id)}
                className={cx('card group relative flex gap-3 p-4 transition-shadow hover:shadow-lg', view === 'grid' ? 'flex-col' : 'flex-col sm:flex-row sm:items-center')}
                data-testid="project-card"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-accent-soft text-lg font-extrabold text-accent">
                    {p.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.logoUrl} alt="" className="size-full object-cover" />
                    ) : (
                      p.initials || p.name.slice(0, 1)
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {ins ? <HealthDot health={ins.health} manual={ins.healthSource === 'manual'} reasons={ins.attentionReasons.length ? ins.attentionReasons : ins.reasons} /> : null}
                      <Link href={`/projects/${encodeURIComponent(p.id)}`} prefetch className="block truncate text-[15px] font-bold after:absolute after:inset-0 hover:text-accent">
                        {p.name}
                      </Link>
                    </span>
                    <p className="truncate text-xs text-muted">
                      <span dir="ltr">{p.code}</span> · {p.client || 'بدون مشتری'}
                    </p>
                  </div>
                  {canDrag ? <GripVertical className="size-4 shrink-0 text-muted opacity-0 group-hover:opacity-100" aria-label="جابه‌جایی" /> : null}
                </div>
                <div className={cx('flex flex-wrap items-center gap-1.5', view === 'list' && 'sm:w-72')}>
                  <Badge tone={stageTone(p)}>{stageLabel(p.stage)}</Badge>
                  <Badge tone={p.orderStatus ? 'info' : 'neutral'} icon={Receipt}>{tarazLabel(p.orderStatus)}</Badge>
                  <Badge>{departmentOptions(p.department).find((o) => o.value === p.department)?.label ?? p.department}</Badge>
                  {partial ? <Badge tone="info">فقط اقدام‌های من</Badge> : null}
                  {p.labels.slice(0, 3).map((l) => (
                    <span key={l} className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: `color-mix(in srgb, var(--label-${labelColor(l)}, #e87532) 16%, transparent)`, color: `var(--label-${labelColor(l)}, #e87532)` }}>
                      {l}
                    </span>
                  ))}
                </div>
                {ins ? (
                  <div className={cx('grid grid-cols-2 gap-2 text-xs', view === 'list' && 'sm:w-80')} data-testid="project-card-stats">
                    <span className="flex items-center gap-1 text-muted">
                      <ListChecks className="size-3.5" aria-hidden />
                      {`${toPersianDigits(ins.openActions)} اقدام باز`}
                      {ins.overdueActions ? <b className="text-danger">{`، ${toPersianDigits(ins.overdueActions)} معوق`}</b> : null}
                    </span>
                    <span className={cx('flex min-w-0 items-center gap-1', ins.next?.overdue ? 'font-semibold text-danger' : 'text-muted')} title={ins.next ? ins.next.title : undefined}>
                      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">
                        {ins.next ? `${ins.next.kind === 'final' ? 'ددلاین نهایی' : ins.next.title}${ins.next.date ? `: ${formatJalaliHuman(ins.next.date)}` : ' (بدون تاریخ)'}` : 'بدون موعد ثبت‌شده'}
                      </span>
                    </span>
                  </div>
                ) : null}
                <div className={cx('flex items-center gap-3 text-xs text-muted', view === 'list' && 'sm:w-64')}>
                  <div className="min-w-0 flex-1" title={ins?.progressBasis ? PROGRESS_BASIS_LABELS[ins.progressBasis] : 'نه مایلستون دارد نه اقدام؛ مبنایی برای پیشرفت نیست'}>
                    <div className="mb-1 flex justify-between">
                      <span>پیشرفت</span>
                      <span data-testid="project-progress">{ins?.progress === null || ins?.progress === undefined ? '—' : `${toPersianDigits(ins.progress)}٪`}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                      {ins?.progress !== null && ins?.progress !== undefined ? <div className="h-full rounded-full bg-accent" style={{ width: `${ins.progress}%` }} /> : null}
                    </div>
                  </div>
                  <span className="flex items-center gap-1">
                    <UserRound className="size-3.5" aria-hidden />
                    {p.owner ? memberName(p.owner) : 'بدون مالک'}
                  </span>
                  {score !== null ? (
                    <span className="flex items-center gap-1 font-semibold text-accent" title="امتیاز اولویت">
                      <Star className="size-3.5" aria-hidden />
                      {toPersianDigits(score)}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {creating ? <CreateProject open onClose={() => setCreating(false)} /> : null}
    </>
  );
}
