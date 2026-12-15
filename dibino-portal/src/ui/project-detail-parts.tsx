'use client';

/**
 * بخش‌های صفحهٔ جزئیات پروژه به سبک طرح نگار (صحنهٔ «جزئیات پروژه» در ویدیوی معرفی Loop):
 * کارت سرصفحه با ردیف مشخصات، کارت «سندهای کلیدی و دارایی‌ها»، کارت «آخرین پالس» و جعبهٔ نکتهٔ مشتری.
 * همهٔ دادهها از همان workspace واقعی می‌آیند؛ چیزی ساختگی نیست.
 */
import {
  Activity,
  BriefcaseBusiness,
  CalendarClock,
  ExternalLink,
  File as FileIcon,
  FileText,
  Flag,
  Folder,
  Globe,
  KeyRound,
  ListTodo,
  Pencil,
  MessageSquare,
  Paperclip,
  Palette,
  Phone,
  Video,
  Zap,
  Sparkles,
} from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import type { LucideProps } from 'lucide-react';
import {
  AGREEMENT_STATE_LABELS,
  agreementState,
  HEALTH_LABELS,
  latestPulseByProject,
  prdState,
  PROGRESS_BASIS_LABELS,
  projectInsight,
} from '../dashboard';
import type { ProjectHealth } from '../dashboard';
import { formatJalaliHuman, toPersianDigits } from '../jalali';
import { ACTION_STATUS_LABELS, ASSET_KIND_LABELS, MANUAL_HEALTH_LABELS, PRD_STATUS_LABELS, stageLabel, tarazLabel } from '../labels';
import { isHttpUrl } from '../project-domain';
import type { ProjectAction } from '../project-domain';
import type { PortalProject } from '../types';
import { Badge, cx } from './primitives';
import type { Tone } from './primitives';
import { TypeText } from './motion';
import { useWorkspace } from './workspace-context';
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { prefersReducedMotion } from './motion';

export const HEALTH_TONE: Record<ProjectHealth, Tone> = { critical: 'danger', 'at-risk': 'warn', healthy: 'ok', paused: 'neutral', done: 'info' };
export const HEALTH_DOT: Record<ProjectHealth, string> = { critical: 'bg-danger', 'at-risk': 'bg-warn', healthy: 'bg-ok', paused: 'bg-muted', done: 'bg-info' };

type Icon = ComponentType<LucideProps>;

const TONE_PILL: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
};

/** نشان گرد با نقطهٔ رنگی (pill طرح): سالم، در خطر، بحرانی … */
export function StatusPill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-0.5 text-sm font-bold', TONE_PILL[tone], className)}>
      <span className="size-2 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

export function ProjectHeader({
  project,
  health,
  computed,
  partial,
  actions,
  onOpenActions,
  onEdit,
}: {
  project: PortalProject;
  health: { health: ProjectHealth; source: 'manual' | 'computed' };
  computed: { health: ProjectHealth; reasons: string[] };
  partial: boolean;
  actions: ReactNode;
  onOpenActions: () => void;
  onEdit?: () => void;
}) {
  const { memberName } = useWorkspace();
  const ins = projectInsight(project);
  const reasons = ins.attentionReasons.length ? ins.attentionReasons : ins.reasons;
  const critical = health.health === 'critical';
  return (
    <section className={cx('card mb-5 p-4 sm:p-card lg:p-[var(--space-card-lg)]', critical && 'health-ring')} data-testid="project-header">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:gap-y-4">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3 sm:gap-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-accent-soft text-accent sm:size-14">
          <BriefcaseBusiness className="size-6 sm:size-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-[length:var(--text-display)] font-extrabold leading-tight">{project.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
            <span>کد پروژه: <b dir="ltr" className="font-semibold text-fg">{project.code}</b></span>
            <span>مشتری: <b className="font-semibold text-fg">{project.client || 'بدون مشتری'}</b></span>
            <span>مرحله: <b className="font-semibold text-fg">{stageLabel(project.stage)}</b></span>
            {!partial ? <span>مدیر فنی: <b className="font-semibold text-fg">{project.technicalManager ? memberName(project.technicalManager) : '—'}</b></span> : null}
            {!partial ? <span>مالک: <b className="font-semibold text-fg">{project.owner ? memberName(project.owner) : '—'}</b></span> : null}
            <Badge tone={project.orderStatus ? 'info' : 'neutral'}>{tarazLabel(project.orderStatus)}</Badge>
            {project.recordStatus === 'archived' ? <Badge>بایگانی</Badge> : null}
          </div>
        </div>
        </div>
        <div className="pd-header-actions flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {!partial ? (
            <span
              title={health.source === 'manual' ? 'سلامت دستی (محاسبه‌شده: ' + HEALTH_LABELS[computed.health] + ')' : computed.reasons.length ? 'محاسبه‌شده: ' + computed.reasons.join('، ') : 'محاسبه‌شده'}
              data-testid="project-health"
            >
              <StatusPill tone={HEALTH_TONE[health.health]}>
                {HEALTH_LABELS[health.health]} · {health.source === 'manual' ? 'دستی' : 'خودکار'}
              </StatusPill>
            </span>
          ) : null}
          {onEdit ? (
            <button type="button" onClick={onEdit} data-testid="edit-project" className="press inline-flex min-h-10 items-center gap-2 rounded-control border border-line bg-surface-2 px-4 text-sm font-bold hover:border-accent hover:text-accent">
              <Pencil className="size-4" aria-hidden />
              ویرایش
            </button>
          ) : null}
          {actions}
        </div>
      </div>
      {!partial ? (
        <div className="mt-5 border-t border-line pt-4" data-testid="project-summary">
          <div className="grid gap-4 sm:grid-cols-3">
            <button type="button" onClick={onOpenActions} className="press -m-2 flex min-w-0 flex-col gap-0.5 rounded-tile p-2 text-start hover:bg-accent-soft/50">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><ListTodo className="size-3.5" aria-hidden />اقدام‌ها</span>
              <span className="text-base"><b>{toPersianDigits(ins.openActions)}</b> باز{ins.overdueActions ? <b className="ms-2 text-danger">{toPersianDigits(ins.overdueActions) + ' معوق'}</b> : null}</span>
              <span className="text-xs text-muted">{'از ' + toPersianDigits(project.actions.length) + ' اقدام ثبت‌شده'}</span>
            </button>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><Flag className="size-3.5" aria-hidden />موعد / مایلستون بعدی</span>
              {ins.next ? (
                <>
                  <b className="truncate text-base" title={ins.next.title}>{ins.next.kind === 'final' ? 'ددلاین نهایی' : ins.next.title}</b>
                  <span className={cx('text-xs', ins.next.overdue ? 'font-semibold text-danger' : 'text-muted')}>{ins.next.date ? formatJalaliHuman(ins.next.date) + (ins.next.overdue ? ' · گذشته' : '') : 'بدون تاریخ'}</span>
                </>
              ) : (
                <span className="text-sm text-muted">مایلستون یا ددلاینی ثبت نشده</span>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1.5" title={ins.progressBasis ? PROGRESS_BASIS_LABELS[ins.progressBasis] : 'مبنایی برای محاسبهٔ پیشرفت نیست'}>
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><CalendarClock className="size-3.5" aria-hidden />{project.finalDeadline ? 'ددلاین نهایی ' + formatJalaliHuman(project.finalDeadline) : 'بدون ددلاین نهایی'}</span>
              <span className="text-base" data-testid="summary-progress">پیشرفت: <b>{ins.progress === null ? '—' : toPersianDigits(ins.progress) + '٪'}</b></span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                {ins.progress !== null ? <span data-grow-x className="block h-full rounded-full bg-accent bg-brand" style={{ width: ins.progress + '%' }} /> : null}
              </span>
            </div>
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted" title={reasons.join('، ')}>
            <span className={cx('size-2.5 shrink-0 rounded-full', HEALTH_DOT[ins.health])} aria-hidden />
            <span className="truncate">{ins.healthSource === 'manual' ? 'دستی · خودکار: ' + HEALTH_LABELS[ins.computedHealth] + ' · ' : ''}{reasons.length ? reasons.join('، ') : 'ریسک فعالی دیده نشد'}</span>
          </p>
        </div>
      ) : null}
    </section>
  );
}

function DocItem({
  icon: IconCmp,
  tint,
  title,
  sub,
  go,
  href,
  onClick,
  tile,
  testId,
}: {
  icon?: Icon;
  tint?: string;
  title: string;
  sub?: ReactNode;
  go?: string;
  href?: string;
  onClick?: () => void;
  tile?: ReactNode;
  testId?: string;
}) {
  const inner = (
    <>
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-[11px]', tint)}>{tile ?? (IconCmp ? <IconCmp className="size-5" aria-hidden /> : null)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        {sub ? <small className="block truncate text-[13px] font-medium leading-snug text-muted">{sub}</small> : null}
      </span>
      {go ? <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-accent">{go}{href ? <ExternalLink className="size-3.5" aria-hidden /> : null}</span> : null}
    </>
  );
  const cls = 'press flex w-full items-center gap-3 rounded-tile bg-surface-2 px-3 py-2.5 text-start hover:bg-accent-soft';
  if (href) return <a data-doc-item href={href} target="_blank" rel="noreferrer" className={cls} data-testid={testId}>{inner}</a>;
  if (onClick) return <button type="button" data-doc-item onClick={onClick} className={cls} data-testid={testId}>{inner}</button>;
  return <div data-doc-item className={cls} data-testid={testId}>{inner}</div>;
}

const GDRIVE = (
  <svg viewBox="0 0 87.3 78" className="size-[22px]" aria-hidden>
    <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
    <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
    <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
    <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
    <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
    <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
  </svg>
);

const ASSET_ICON: Record<string, { icon: Icon; tint: string }> = {
  document: { icon: FileText, tint: 'bg-info-soft text-info' },
  'drive-file': { icon: Sparkles, tint: 'bg-accent-soft text-accent' },
  website: { icon: Globe, tint: 'bg-ok-soft text-ok' },
  design: { icon: Palette, tint: 'bg-accent-soft text-accent' },
  other: { icon: Paperclip, tint: 'bg-surface text-muted' },
};

/** ورود پشت‌سرهم ردیف‌های سندها (مثل صحنهٔ درایو ویدیو). */
function useDocReveal(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;
    const items = root.querySelectorAll<HTMLElement>('[data-doc-item]');
    if (!items.length) return;
    const tween = gsap.fromTo(items, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.07, delay: 0.15, ease: 'power3.out', clearProps: 'opacity,transform' });
    return () => {
      tween.kill();
      gsap.set(items, { clearProps: 'opacity,transform' });
    };
  }, [ref]);
}

/** «سندهای کلیدی و دارایی‌ها»: پوشهٔ درایو، PRD، قرارداد، دارایی‌ها و میانبر گاوصندوق (همه از دادهٔ واقعی پروژه). */
export function KeyDocsCard({ project, onOpenVault }: { project: PortalProject; onOpenVault: () => void }) {
  const { workspace } = useWorkspace();
  const kd = project.keyDocuments;
  const agreement = kd.agreementUrl.trim();
  const ag = agreementState(kd);
  const prd = prdState(kd);
  const creds = (workspace.vaultCredentials ?? []).filter((c) => c.projectId === project.id);
  const assets = project.assets.slice(0, 6);
  const ref = useRef<HTMLElement>(null);
  useDocReveal(ref);
  return (
    <section ref={ref} className="card p-card sm:p-[var(--space-card-lg)]" data-testid="key-docs">
      <h2 className="mb-4 flex items-center gap-2.5 text-lg font-extrabold">
        <Folder className="size-[18px] text-accent" aria-hidden />
        سندهای کلیدی و دارایی‌ها
      </h2>
      <div className="flex flex-col gap-2.5">
        {kd.driveFolderUrl ? (
          <DocItem tile={GDRIVE} tint="bg-white" title="پوشهٔ درایو" sub={isHttpUrl(kd.driveFolderUrl) ? new URL(kd.driveFolderUrl).hostname : kd.driveFolderUrl} go="بازکردن" href={isHttpUrl(kd.driveFolderUrl) ? kd.driveFolderUrl : undefined} />
        ) : null}
        <DocItem
          icon={FileText}
          tint="bg-info-soft text-info"
          title="PRD"
          sub={prd === 'missing' ? 'بدون PRD' : PRD_STATUS_LABELS[kd.prdStatus]}
          go={kd.prdUrl ? 'بازکردن PRD' : undefined}
          href={kd.prdUrl && isHttpUrl(kd.prdUrl) ? kd.prdUrl : undefined}
        />
        {agreement && !isHttpUrl(agreement) ? (
          <DocItem icon={FileIcon} tint="bg-ok-soft text-ok" title="قرارداد" sub={<span data-testid="agreement-text">{'فایل/متن: ' + agreement}</span>} go={AGREEMENT_STATE_LABELS[ag]} />
        ) : (
          <DocItem
            icon={FileIcon}
            tint={ag === 'signed' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}
            title="قرارداد"
            sub={AGREEMENT_STATE_LABELS[ag]}
            go={agreement ? 'بازکردن' : undefined}
            href={agreement || undefined}
            testId={agreement ? 'agreement-link' : undefined}
          />
        )}
        {assets.map((a) => {
          const t = ASSET_ICON[a.kind] ?? ASSET_ICON.other!;
          return <DocItem key={a.id} icon={t.icon} tint={t.tint} title={a.title || 'بدون عنوان'} sub={ASSET_KIND_LABELS[a.kind] ?? a.kind} go="بازکردن" href={isHttpUrl(a.url) ? a.url : undefined} />;
        })}
        <DocItem icon={KeyRound} tint="bg-warn-soft text-warn" title="دسترسی‌ها در گاوصندوق" sub={toPersianDigits(creds.length) + ' اعتبارنامه'} go="نمایش" onClick={onOpenVault} />
      </div>
    </section>
  );
}

/** «آخرین پالس»؛ فقط وقتی پالسی ثبت شده باشد داده نشان می‌دهد. */
export function LastPulseCard({ project, onOpenPulses }: { project: PortalProject; onOpenPulses: () => void }) {
  const { workspace, memberName } = useWorkspace();
  const pulse = latestPulseByProject(workspace.pulses.filter((x) => x.projectId === project.id)).get(project.id) ?? null;
  return (
    <section className="card p-card sm:p-[var(--space-card-lg)]" data-testid="last-pulse">
      <h2 className="mb-3 flex items-center gap-2.5 text-lg font-extrabold">
        <Activity className="size-[18px] text-accent" aria-hidden />
        آخرین پالس
        <button type="button" onClick={onOpenPulses} className="ms-auto inline-flex min-h-10 items-center px-1 text-xs font-semibold text-accent hover:underline">همهٔ پالس‌ها</button>
      </h2>
      {pulse ? (
        <div className="text-[15px] text-muted">
          <span className="flex flex-wrap items-center gap-2">
            {'هفتهٔ ' + formatJalaliHuman(pulse.weekStart)}
            <StatusPill tone={pulse.health === 'green' ? 'ok' : pulse.health === 'yellow' ? 'warn' : 'danger'} className="!py-0 text-xs">{MANUAL_HEALTH_LABELS[pulse.health]}</StatusPill>
          </span>
          <p className="mt-1.5 text-fg">{pulse.note || 'بدون یادداشت'}</p>
          {pulse.author ? <p className="mt-0.5 text-xs">{memberName(pulse.author)}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-muted">هنوز پالسی ثبت نشده</p>
      )}
    </section>
  );
}

/**
 * نکتهٔ مشتری به‌شکل اقدام: آخرین اقدامی که منشأش «تماس …» است و توضیح دارد.
 * (در داده فقط تاریخ ایجاد هست، نه ساعت؛ پس ساعت نمایش داده نمی‌شود.)
 */
export function CustomerNote({ actions }: { actions: ProjectAction[] }) {
  const note = actions
    .filter((a) => /تماس/.test(a.origin) && a.description.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!note) return null;
  return (
    <div className="mt-4 rounded-tile border border-line bg-surface-2 px-4 py-3.5" data-testid="customer-note" data-no-reveal>
      <div className="mb-1 flex items-start gap-2 text-sm font-semibold text-muted">
        <MessageSquare className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 break-words">
          {'توضیحات · منشأ: ' + note.origin + (note.createdAt ? ' (' + formatJalaliHuman(note.createdAt) + ')' : '')}
        </span>
      </div>
      <p className="text-base leading-relaxed"><TypeText text={note.description.trim()} speed={45} /></p>
    </div>
  );
}


/** pill وضعیت اقدام، هم‌رنگ طرح: باز آبی، در حال انجام زرد، انجام‌شده سبز. */
export function StatusTag({ status }: { status: string }) {
  if (!status) return null;
  const cls = status === 'open' ? 'pd-status-open' : status === 'in-progress' ? 'pd-status-in-progress' : status === 'done' ? 'pd-status-done' : 'pd-status-other';
  return <span className={'pd-status ' + cls}>{ACTION_STATUS_LABELS[status as keyof typeof ACTION_STATUS_LABELS] ?? status}</span>;
}

/** منشأ اقدام با آیکون؛ «تماس مشتری» با رنگ تأکیدی مثل طرح. */
export function OriginTag({ origin }: { origin: string }) {
  if (!origin) return null;
  const o = origin.trim();
  const IconCmp = /تماس/.test(o) ? Phone : /جلسه/.test(o) ? Video : /prd/i.test(o) ? FileText : /سریع/.test(o) ? Zap : /پیام/.test(o) ? MessageSquare : null;
  return (
    <span className={cx('pd-origin text-sm', /تماس.*مشتری|مشتری.*تماس/.test(o) && 'pd-origin-customer')}>
      {IconCmp ? <IconCmp className="size-3.5" aria-hidden /> : null}
      {o}
    </span>
  );
}
