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
import { departmentOptions, stageFilterOptions, stageLabel } from '../../../src/labels';
import { calculateProjectPriority, createProjectId } from '../../../src/project-domain';
import type { PortalProject } from '../../../src/types';
import { needsAttention, normalizeWorkspacePayload } from '../../../src/workspace-config';
import { Combobox } from '../../../src/ui/combobox';
import { Dialog } from '../../../src/ui/dialog';
import { EmptyState } from '../../../src/ui/empty-state';
import { applyDraft, newProjectDraft, ProjectFields, useProjectForm } from '../../../src/ui/project-form';
import { Badge, Button, cx, PageHeader, Segmented } from '../../../src/ui/primitives';
import { stageTone } from '../../../src/ui/project-helpers';
import { useWorkspace } from '../../../src/ui/workspace-context';

type Filter = 'all' | 'active' | 'attention' | 'done' | 'archived';
type Sort = 'manual' | 'priority' | 'deadline' | 'name';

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
    project.history = [{ id: createProjectId(), at: now, title: 'پروژه ساخته شد', actor: '', description: '', source: 'system' }];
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
  const { workspace, update, canEdit, memberName, access } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const team = params.get('team') ?? '';
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState('');
  const [stage, setStage] = useState('');
  const [sort, setSort] = useState<Sort>('manual');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [creating, setCreating] = useState(() => params.get('new') === '1' && canEdit);
  const dragId = useRef<string | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (params.get('focus') === 'search') search.current?.focus();
  }, [params]);

  const active = workspace.projects.filter((p) => p.recordStatus === 'active');
  const counts = {
    all: active.length,
    active: active.filter((p) => p.status === 'progress').length,
    attention: active.filter((p) => needsAttention(p)).length,
    done: active.filter((p) => p.status === 'done').length,
    archived: workspace.projects.length - active.length,
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = workspace.projects.filter((p) => {
      if (filter === 'archived') return p.recordStatus === 'archived';
      if (p.recordStatus === 'archived') return false;
      if (filter === 'active') return p.status === 'progress';
      if (filter === 'attention') return needsAttention(p);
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
    if (sort === 'deadline') sorted.sort((a, b) => (a.finalDeadline || '9999').localeCompare(b.finalDeadline || '9999'));
    if (sort === 'priority') sorted.sort((a, b) => (calculateProjectPriority(b.ratings) ?? -1) - (calculateProjectPriority(a.ratings) ?? -1));
    return sorted;
  }, [workspace.projects, filter, team, customer, stage, query, sort, memberName]);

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
            onChange={(v) => setSort((v || 'manual') as Sort)}
            options={[
              { value: 'manual', label: 'ترتیب دستی' },
              { value: 'priority', label: 'امتیاز اولویت' },
              { value: 'deadline', label: 'نزدیک‌ترین ددلاین' },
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
                  <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-accent-soft text-lg font-extrabold text-accent">
                    {p.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.logoUrl} alt="" className="size-full object-cover" />
                    ) : (
                      p.initials || p.name.slice(0, 1)
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/projects/${encodeURIComponent(p.id)}`} className="block truncate text-[15px] font-bold after:absolute after:inset-0 hover:text-accent">
                      {p.name}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      <span dir="ltr">{p.code}</span> · {p.client || 'بدون مشتری'}
                    </p>
                  </div>
                  {canDrag ? <GripVertical className="size-4 shrink-0 text-muted opacity-0 group-hover:opacity-100" aria-label="جابه‌جایی" /> : null}
                </div>
                <div className={cx('flex flex-wrap items-center gap-1.5', view === 'list' && 'sm:w-72')}>
                  <Badge tone={stageTone(p)}>{stageLabel(p.stage)}</Badge>
                  {p.orderStatus ? <Badge tone="info" icon={Receipt}>{p.orderStatus}</Badge> : null}
                  <Badge>{departmentOptions(p.department).find((o) => o.value === p.department)?.label ?? p.department}</Badge>
                  {partial ? <Badge tone="info">فقط اقدام‌های من</Badge> : null}
                  {p.labels.slice(0, 3).map((l) => (
                    <span key={l} className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: `color-mix(in srgb, var(--label-${labelColor(l)}, #e87532) 16%, transparent)`, color: `var(--label-${labelColor(l)}, #e87532)` }}>
                      {l}
                    </span>
                  ))}
                </div>
                {!partial ? (
                  <div className={cx(view === 'list' && 'sm:w-40')}>
                    <div className="mb-1 flex justify-between text-xs text-muted">
                      <span>پیشرفت</span>
                      <span>{toPersianDigits(p.progress)}٪</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${p.progress}%` }} />
                    </div>
                  </div>
                ) : null}
                <div className={cx('flex items-center justify-between gap-2 text-xs text-muted', view === 'list' && 'sm:w-64')}>
                  <span className="flex items-center gap-1">
                    <UserRound className="size-3.5" aria-hidden />
                    {p.owner ? memberName(p.owner) : 'بدون مالک'}
                  </span>
                  <span className={cx('flex items-center gap-1', needsAttention(p) && 'font-semibold text-danger')}>
                    <CalendarClock className="size-3.5" aria-hidden />
                    {p.finalDeadline ? formatJalaliHuman(p.finalDeadline) : 'بدون ددلاین'}
                  </span>
                  {score !== null ? (
                    <span className="flex items-center gap-1 font-semibold text-accent">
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
