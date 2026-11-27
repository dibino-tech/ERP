import { attachProjectSections } from './project-profile';
import { clearFormErrors, installFormValidation, setFieldError } from './form-validation';
import { installSearchableSelects } from './searchable-select';
import { createLabelPicker } from './label-picker';
import { ApiError } from './api-client';
import {
  calculateProjectPriority,
  calculateProjectProgress,
  createProjectId,
  getMilestoneWarnings,
  getNextProjectCode,
  isHttpUrl,
} from './project-domain';
import type { ProjectStage } from './project-domain';
import {
  attachJalaliPicker,
  formatJalaliHuman,
  getCurrentPersianYear,
  getTodayIsoTehran,
  isoToJalaliString,
  jalaliStringToIso,
  toPersianDigits,
} from './jalali';
import {
  escapeHtml,
  sanitizeHttpUrl,
  sanitizeLabelColor,
  sanitizePlainText,
} from './sanitize';
import {
  createEmptyWorkspace,
  mergeWorkspaces,
  needsAttention,
  stageToStatus,
} from './workspace-config';
import {
  ConflictError,
  fetchSession,
  fetchWorkspace,
  loginRequest,
  logoutRequest,
  saveWorkspaceApi,
} from './api-client';
import type {
  AuthUser,
  CustomerRecord,
  PortalProject,
  WorkspacePayload,
} from './types';

type ViewMode = 'overview' | 'projects' | 'timeline' | 'milestones';
type FilterMode = 'all' | 'active' | 'attention' | 'done' | 'archived';
type MilestoneFilterMode = 'all' | 'planned' | 'in-progress' | 'delivered' | 'overdue';

const STAGE_LABELS: Record<ProjectStage, string> = {
  prd: 'PRD',
  pricing: 'قیمت‌دهی',
  order: 'ثبت سفارش',
  'in-progress': 'در حال توسعه',
  handover: 'در حال تحویل',
  support: 'پشتیبانی',
  paused: 'متوقف',
  'awaiting-payment': 'در انتظار تسویه',
  completed: 'انجام‌شده',
};

const FILTER_LABELS: Record<FilterMode, string> = {
  all: 'همه‌ی وضعیت‌ها',
  active: 'در حال انجام',
  attention: 'نیازمند توجه',
  done: 'تکمیل‌شده',
  archived: 'بایگانی',
};

const TAB_COLOR_PALETTE: Record<string, string> = {
  orange: '#e87532',
  copper: '#bd6037',
  brown: '#805333',
  sand: '#b37a35',
};

function mustEl<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);
  return el;
}

export function initPortal(): () => void {
  let workspace: WorkspacePayload = createEmptyWorkspace();
  let currentUser: AuthUser | null = null;
  let storageMode: 'file' | 'remote-api' = 'file';
  let currentFilter: FilterMode = 'all';
  let currentQuery = '';
  let activeView: ViewMode = 'overview';
  let milestoneFilter: MilestoneFilterMode = 'all';
  let dragId: string | null = null;
  let toastTimer: number | undefined;
  let saveQueue: Promise<void> = Promise.resolve();

  const detachJalali = attachJalaliPicker(document);
  const detachValidation = installFormValidation(document);
  const detachSelects = installSearchableSelects(document);
  type SortMode = 'manual' | 'name' | 'deadline';
  let sortMode: SortMode = 'manual';
  let customerFilter = '';
  let teamFilter = '';
  const createLabelsPicker = createLabelPicker(mustEl<HTMLElement>('#project-label-picker'), {
    name: 'labels',
    labels: () => workspace.labels,
    value: [],
  });
  const grid = mustEl<HTMLElement>('#project-grid');
  const timelineView = mustEl<HTMLElement>('#timeline-view');
  const milestonesView = mustEl<HTMLElement>('#milestones-view');
  const emptyState = mustEl<HTMLElement>('#empty-state');
  const projectsToolbar = mustEl<HTMLElement>('#projects-toolbar');
  const activeFilterRow = mustEl<HTMLElement>('#active-filter-row');
  const dragHint = mustEl<HTMLElement>('#drag-hint');
  const viewToggle = mustEl<HTMLButtonElement>('#view-toggle');
  const themeToggle = mustEl<HTMLButtonElement>('#theme-toggle');
  const authBackdrop = mustEl<HTMLElement>('#auth-backdrop');
  const authError = mustEl<HTMLElement>('#auth-error');
  const authDevHint = mustEl<HTMLElement>('#auth-dev-hint');
  const syncBadge = mustEl<HTMLElement>('#sync-status-badge');
  const footerSyncStatus = mustEl<HTMLElement>('#footer-sync-status');

  const toast = (msg: string, duration = 2800): void => {
    const node = document.querySelector<HTMLElement>('#toast');
    const text = node?.querySelector('b');
    if (!node || !text) return;
    text.textContent = msg;
    node.classList.add('show');
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => node.classList.remove('show'), duration);
  };

  const setSyncIndicator = (status: 'synced' | 'saving' | 'error'): void => {
    syncBadge.dataset.state = status;
    const modeLabel = storageMode === 'remote-api' ? 'متصل به API کارفرما' : 'ذخیره روی سرور';
    if (status === 'saving') {
      syncBadge.textContent = '● در حال همگام‌سازی…';
      footerSyncStatus.innerHTML = '<i></i> در حال ذخیره روی سرور…';
    } else if (status === 'error') {
      syncBadge.textContent = '● خطا در اتصال سرور';
      footerSyncStatus.innerHTML = '<i></i> خطا در همگام‌سازی';
    } else {
      syncBadge.textContent = `● ${modeLabel}`;
      footerSyncStatus.innerHTML = `<i></i> ${escapeHtml(modeLabel)}`;
    }
  };

  /** آخرین نسخه‌ای که سرور تأیید کرده؛ مبنای ادغام سه‌طرفه هنگام تعارض. */
  let serverBase: WorkspacePayload = structuredClone(workspace);
  let dirty = false;

  const isReadOnly = (): boolean => currentUser?.role === 'viewer';

  const applyServerWorkspace = (next: WorkspacePayload): void => {
    workspace = structuredClone(next);
    serverBase = structuredClone(next);
  };

  const flushSave = async (): Promise<void> => {
    for (let attempt = 0; attempt < 3 && dirty; attempt += 1) {
      dirty = false;
      const snapshot: WorkspacePayload = structuredClone(workspace);
      try {
        const res = await saveWorkspaceApi(snapshot, serverBase.revision);
        storageMode = res.storageMode;
        serverBase = structuredClone(res.workspace);
        workspace.revision = res.workspace.revision;
        workspace.updatedAt = res.workspace.updatedAt;
        setSyncIndicator('synced');
        return;
      } catch (reason: unknown) {
        if (!(reason instanceof ConflictError)) throw reason;
        // کاربر دیگری هم‌زمان ذخیره کرده: تغییرات ما روی نسخهٔ جدید سرور ادغام می‌شود.
        const { merged, conflicts } = mergeWorkspaces(serverBase, workspace, reason.current);
        workspace = merged;
        serverBase = structuredClone(reason.current);
        refreshAll();
        if (conflicts.length) {
          toast(
            `هم‌زمان کاربر دیگری ${toPersianDigits(conflicts.length)} مورد مشترک را تغییر داده بود؛ برای آن موارد نسخهٔ سرور نگه داشته شد.`,
            6000,
          );
        } else {
          toast('تغییرات کاربر دیگر دریافت و با تغییرات شما ادغام شد.');
        }
        dirty = JSON.stringify(merged) !== JSON.stringify(reason.current);
      }
    }
    if (!dirty) setSyncIndicator('synced');
  };

  const persistWorkspace = (): void => {
    if (!currentUser) return;
    if (isReadOnly()) {
      toast('حساب شما فقط اجازهٔ مشاهده دارد؛ تغییرات ذخیره نمی‌شود.');
      workspace = structuredClone(serverBase);
      refreshAll();
      return;
    }
    dirty = true;
    setSyncIndicator('saving');
    saveQueue = saveQueue
      .then(flushSave)
      .catch((reason: unknown) => {
        setSyncIndicator('error');
        if (reason instanceof Error && reason.message === 'UNAUTHORIZED') {
          showLogin(false, 'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.');
          return;
        }
        toast(reason instanceof Error ? reason.message : 'ذخیره‌سازی در سرور ناموفق بود.');
      });
  };

  /** دریافت دوره‌ای تغییرات دیگران وقتی کاربر در حال ویرایش نیست. */
  const pollTimer = window.setInterval(() => {
    if (!currentUser || dirty || document.hidden) return;
    const active = document.activeElement;
    if (active && active.closest('form')) return;
    void fetchWorkspace()
      .then((res) => {
        if (dirty || res.workspace.revision === serverBase.revision) return;
        applyServerWorkspace(res.workspace);
        refreshAll();
      })
      .catch(() => undefined);
  }, 30000);

  const applyTheme = (theme: 'light' | 'dark'): void => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('portal-theme', theme);
    } catch {
      // ignore storage errors for UI-only preference
    }
    const brandLogo = document.querySelector<HTMLImageElement>('.brand-logo');
    if (brandLogo) {
      brandLogo.src = theme === 'light' ? '/dibino-logo-light.png' : '/dibino-logo.png';
    }
    themeToggle.textContent = theme === 'dark' ? '☼' : '☾';
    themeToggle.setAttribute('aria-label', theme === 'dark' ? 'فعال‌کردن حالت روشن' : 'فعال‌کردن حالت تیره');
    themeToggle.title = theme === 'dark' ? 'حالت روشن' : 'حالت تیره';
  };

  const applyTabColors = (): void => {
    const actionsColor = TAB_COLOR_PALETTE[workspace.tabColors.actions] ?? '#e87532';
    const meetingsColor = TAB_COLOR_PALETTE[workspace.tabColors.meetings] ?? '#bd6037';
    document.documentElement.style.setProperty('--actions-tab-color', actionsColor);
    document.documentElement.style.setProperty('--meetings-tab-color', meetingsColor);
  };

  const applyWorkspaceSettingsToUi = (): void => {
    const s = workspace.settings;
    mustEl('#brand-subtitle').textContent = s.workspaceSubtitle;
    mustEl('#workspace-name').textContent = s.workspaceName;
    mustEl('#workspace-subtitle').textContent = s.workspaceSubtitle;
    mustEl('#workspace-badge').textContent = s.workspaceBadge || s.workspaceName.slice(0, 1) || 'پ';
    mustEl('#help-card-title').textContent = s.workspaceName;
    mustEl('#stat-portfolio-badge').textContent = s.workspaceName;
    mustEl('#footer-copyright').textContent = `© ${toPersianDigits(getCurrentPersianYear())} ${s.footerLabel}`;
    mustEl('#footer-drive-hint').textContent = s.driveHint;
    document.title = `${s.workspaceName} | ${s.footerLabel}`;
  };

  const applyUserToUi = (user: AuthUser | null): void => {
    const displayName = user?.displayName || 'کاربر';
    const role = user?.roleLabel || 'اعضای تیم';
    document.documentElement.dataset.readonly = user?.role === 'viewer' ? 'true' : 'false';
    const initial = displayName.slice(0, 1) || 'ک';
    mustEl('#current-user-name').textContent = displayName;
    mustEl('#current-user-role').textContent = role;
    mustEl('#current-user-avatar').textContent = initial;
    mustEl('#topbar-user-name').textContent = displayName;
    mustEl('#topbar-user-avatar').textContent = initial;
  };

  const customerIdFor = (name: string): string => {
    const trimmed = sanitizePlainText(name, 140);
    let customer = workspace.customers.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (!customer) {
      customer = { id: createProjectId(), name: trimmed, status: 'active' };
      workspace.customers.push(customer);
    }
    return customer.id;
  };

  const isActiveCustomer = (name: string): boolean =>
    workspace.customers.some(
      (c) => c.status === 'active' && c.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );

  const labelTone = (p: PortalProject): string =>
    needsAttention(p)
      ? 'label-attention'
      : p.status === 'paused'
        ? 'label-muted'
      : p.status === 'planning'
        ? 'label-plan'
        : p.status === 'done'
          ? 'label-done'
          : 'label-progress';

  const labelText = (p: PortalProject): string =>
    p.labels[0] || STAGE_LABELS[p.stage] || 'در حال توسعه';

  const labelClass = (p: PortalProject): string => {
    const tag = workspace.labels.find((x) => x.name === labelText(p));
    return tag ? `label-${sanitizeLabelColor(tag.color)}` : labelTone(p);
  };

  /** همهٔ برچسب‌های پروژه (یا مرحله، اگر برچسبی ندارد). */
  const renderLabelChips = (p: PortalProject): string =>
    p.labels.length
      ? p.labels
          .map((name) => {
            const tag = workspace.labels.find((x) => x.name === name);
            return `<span class="label label-${sanitizeLabelColor(tag?.color ?? 'orange')}"><i></i>${escapeHtml(name)}</span>`;
          })
          .join('')
      : `<span class="label ${labelClass(p)}"><i></i>${escapeHtml(labelText(p))}</span>`;

  const filteredProjects = (): PortalProject[] => {
    const q = currentQuery.trim().toLowerCase();
    return workspace.projects.filter((p) => {
      const isArchived = p.recordStatus === 'archived';
      const match =
        currentFilter === 'archived'
          ? isArchived
          : !isArchived &&
            (currentFilter === 'all' ||
              (currentFilter === 'active' && p.status === 'progress') ||
              (currentFilter === 'attention' && needsAttention(p)) ||
              (currentFilter === 'done' && p.status === 'done'));
      if (!match) return false;
      if (customerFilter && p.customerId !== customerFilter) return false;
      if (teamFilter && (p.team || p.department) !== teamFilter) return false;
      if (!q) return true;
      return `${p.name} ${p.client} ${p.code} ${p.team} ${p.owner} ${p.labels.join(' ')}`
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      // مرتب‌سازی فقط روی نمایش اعمال می‌شود و ترتیب ذخیره‌شده را عوض نمی‌کند.
      if (sortMode === 'name') return a.name.localeCompare(b.name, 'fa');
      if (sortMode === 'deadline') return (a.finalDeadline || '9999').localeCompare(b.finalDeadline || '9999');
      return 0;
    });
  };

  const renderDashboardStats = (): void => {
    const activeRecords = workspace.projects.filter((p) => p.recordStatus !== 'archived');
    const active = activeRecords.filter((p) => p.status !== 'done');
    const progress = activeRecords.filter((p) => p.status === 'progress');
    const attention = activeRecords.filter((p) => needsAttention(p));
    const done = activeRecords.filter((p) => p.status === 'done');
    const archived = workspace.projects.filter((p) => p.recordStatus === 'archived');
    const totalMilestones = activeRecords.reduce((sum, p) => sum + p.milestoneDetails.length, 0);

    mustEl('#today-date').textContent = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Tehran',
    }).format(new Date());

    mustEl('#stat-total').textContent = toPersianDigits(active.length);
    mustEl('#stat-progress').textContent = toPersianDigits(progress.length);
    mustEl('#stat-progress-total').textContent = toPersianDigits(active.length);
    mustEl('#stat-attention').textContent = toPersianDigits(attention.length);
    mustEl('#stat-milestones').textContent = toPersianDigits(totalMilestones);
    mustEl('#project-count').textContent = toPersianDigits(activeRecords.length);
    mustEl('#count-all').textContent = toPersianDigits(activeRecords.length);
    mustEl('#count-progress').textContent = toPersianDigits(progress.length);
    mustEl('#count-attention').textContent = toPersianDigits(attention.length);
    mustEl('#count-done').textContent = toPersianDigits(done.length);
    mustEl('#count-archived').textContent = toPersianDigits(archived.length);

    mustEl<HTMLElement>('#stat-progress-bar').style.width = `${active.length ? Math.round((progress.length / active.length) * 100) : 0}%`;
    mustEl<HTMLElement>('#stat-attention-bar').style.width = `${active.length ? Math.round((attention.length / active.length) * 100) : 0}%`;

    mustEl('#active-filter-status').textContent = FILTER_LABELS[currentFilter];
    const queryChip = mustEl('#active-filter-query');
    queryChip.textContent = currentQuery.trim() ? `جست‌وجو: ${currentQuery.trim()}` : '';
    queryChip.hidden = !currentQuery.trim();
    const customerName = workspace.customers.find((c) => c.id === customerFilter)?.name;
    mustEl('#active-filter-customer').textContent = customerName
      ? `مشتری: ${customerName}`
      : teamFilter
        ? `بخش: ${teamFilter}`
        : 'همه‌ی مشتریان';
    const indicator = document.querySelector<HTMLElement>('.filter-indicator');
    if (indicator) indicator.hidden = !(customerFilter || teamFilter || sortMode !== 'manual');
  };

  const renderProjects = (): void => {
    renderDashboardStats();
    grid.innerHTML = '';
    const list = filteredProjects();
    mustEl('#visible-count').textContent = toPersianDigits(list.length);

    if (activeView === 'overview' || activeView === 'projects') {
      emptyState.hidden = list.length > 0;
    }

    list.forEach((p) => {
      const card = document.createElement('article');
      card.className = 'project-card';
      card.draggable = !isReadOnly() && sortMode === 'manual';
      card.dataset.id = p.id;

      const score = calculateProjectPriority(p.ratings);
      const safeLogo = sanitizeHttpUrl(p.logoUrl);
      const hasMilestones = p.milestoneDetails.length > 0;
      const ownerLabel = p.owner || 'تعیین نشده';
      const ownerInitial = p.owner ? p.owner.slice(0, 1) : '—';
      const dueLabel = p.finalDeadline ? formatJalaliHuman(p.finalDeadline) : 'بدون ددلاین';
      const safeTone = Math.min(14, Math.max(1, Number(p.tone) || 1));

      card.innerHTML = `
        <span class="drag-handle" aria-label="کشیدن کارت">⠿</span>
        <div class="card-top">
          <div class="project-brand">
            <div class="project-logo logo-${safeTone}">
              ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="لوگوی ${escapeHtml(p.name)}">` : escapeHtml(p.initials || p.name.slice(0, 1))}
            </div>
            <div>
              <button type="button" class="project-open" aria-label="باز کردن پروژه ${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>
              <div class="project-client">${escapeHtml(p.client)} <span>·</span> ${escapeHtml(p.code)}</div>
            </div>
          </div>
        </div>
        <div class="card-labels">
          <span class="label ${labelClass(p)}"><i></i>${escapeHtml(labelText(p))}</span>
          <span class="label label-muted">${escapeHtml(p.team || 'داخلی')}</span>
          ${score === null ? '' : `<span class="label label-priority">اولویت ${toPersianDigits(score)}</span>`}
        </div>
        <div class="card-progress">
          <div class="progress-heading">
            <span>${hasMilestones ? 'پیشرفت پروژه' : 'مایلستون ثبت نشده'}</span>
            <strong>${hasMilestones ? `${toPersianDigits(p.progress)}٪` : '—'}</strong>
          </div>
          <div class="progress-track"><i style="width:${Math.min(100, Math.max(0, p.progress))}%"></i></div>
        </div>
        <div class="card-footer">
          <span class="card-team"><span class="team-avatar">${escapeHtml(ownerInitial)}</span>${escapeHtml(ownerLabel)}</span>
          <span class="card-date ${needsAttention(p) ? 'warning' : ''}">◷ ${escapeHtml(dueLabel)}</span>
        </div>
      `;

      card.querySelector('.project-open')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openDrawer(p.id);
      });
      card.addEventListener('click', (e) => {
        if (!(e.target as HTMLElement | null)?.closest('button')) openDrawer(p.id);
      });
      card.addEventListener('dragstart', (e) => {
        dragId = p.id;
        card.classList.add('dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        dragId = null;
        card.classList.remove('dragging');
        document.querySelectorAll('.drag-over').forEach((x) => x.classList.remove('drag-over'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        if (!dragId || dragId === p.id) return;
        const from = workspace.projects.findIndex((x) => x.id === dragId);
        const to = workspace.projects.findIndex((x) => x.id === p.id);
        if (from < 0 || to < 0) return;
        const [moved] = workspace.projects.splice(from, 1);
        if (!moved) return;
        workspace.projects.splice(to, 0, moved);
        workspace.projects.forEach((item, index) => {
          item.order = index;
        });
        persistWorkspace();
        renderProjects();
        toast('ترتیب پروژه‌ها ذخیره شد');
      });
      grid.append(card);
    });
  };

  const renderFocus = (): void => {
    const todayIso = getTodayIsoTehran();
    const attention = workspace.projects
      .filter(
        (p) =>
          p.recordStatus !== 'archived' &&
          needsAttention(p, todayIso),
      )
      .slice(0, 4);
    const icons = ['◷', '⌁', '!'];
    const kinds = ['orange', 'purple', 'blue'];
    mustEl('#focus-count').textContent = attention.length
      ? `${toPersianDigits(attention.length)} پروژه برای پیگیری`
      : 'مورد فوری ثبت نشده';
    const focusList = mustEl('#focus-list');
    focusList.innerHTML = attention.length
      ? attention
          .map(
            (p, i) => `
          <div class="focus-item" data-id="${escapeHtml(p.id)}">
            <span class="focus-symbol ${kinds[i % 3]}">${icons[i % 3]}</span>
            <span class="focus-text">
              <b>${escapeHtml(labelText(p))} · ${escapeHtml(p.name)}</b>
              <small>${escapeHtml(p.owner || 'بدون مسئول')} <span>·</span> ${escapeHtml(p.finalDeadline ? formatJalaliHuman(p.finalDeadline) : 'بدون موعد')}</small>
            </span>
            <span class="focus-arrow">←</span>
          </div>`,
          )
          .join('')
      : '<p class="rail-empty">پروژه‌های متوقف یا گذشته از ددلاین به‌صورت خودکار اینجا نمایش داده می‌شوند.</p>';

    focusList.querySelectorAll<HTMLElement>('.focus-item').forEach((n) => {
      n.onclick = () => {
        if (n.dataset.id) openDrawer(n.dataset.id);
      };
    });
  };

  const renderSidebarMilestones = (): void => {
    const upcoming = workspace.projects
      .filter((p) => p.recordStatus !== 'archived' && p.status !== 'done')
      .flatMap((p) =>
        p.milestoneDetails
          .filter((m) => m.status !== 'delivered')
          .slice(0, 2)
          .map((m) => ({
            p,
            title: m.title,
            dueIso: m.customerDeadline || m.developerDeadline || '',
          })),
      )
      .sort((a, b) => (a.dueIso || '9999').localeCompare(b.dueIso || '9999'))
      .slice(0, 6);

    const listEl = mustEl('#milestone-list');
    listEl.innerHTML = upcoming.length
      ? upcoming
          .map(
            ({ p, title, dueIso }) => `
          <div class="milestone-item" data-id="${escapeHtml(p.id)}">
            <span class="milestone-dot ${needsAttention(p) ? 'orange' : ''}"></span>
            <div class="milestone-info">
              <b>${escapeHtml(title)}</b>
              <small>${escapeHtml(p.name)}</small>
            </div>
            <span class="milestone-date ${needsAttention(p) ? 'soon' : ''}">${escapeHtml(dueIso ? formatJalaliHuman(dueIso) : 'بدون ددلاین')}</span>
          </div>`,
          )
          .join('')
      : '<p class="rail-empty">هنوز مایلستون بازی ثبت نشده است.</p>';

    listEl.querySelectorAll<HTMLElement>('.milestone-item').forEach((node) => {
      node.onclick = () => {
        if (node.dataset.id) openDrawer(node.dataset.id);
      };
    });
  };

  const renderTimelineView = (): void => {
    const active = workspace.projects.filter((p) => p.recordStatus !== 'archived');
    mustEl('#visible-count').textContent = toPersianDigits(active.length);

    if (!active.length) {
      timelineView.innerHTML = `
        <div class="empty-state">
          <div>◷</div>
          <b>جدول زمان‌بندی هنوز خالی است</b>
          <span>اولین پروژه را بسازید و ددلاین شمسی آن را ثبت کنید تا برنامهٔ زمانی پروژه‌ها اینجا نمایش داده شود.</span>
          <button type="button" class="primary-button" data-quick-add-project>＋ ساخت پروژه</button>
        </div>`;
      timelineView.querySelector('[data-quick-add-project]')?.addEventListener('click', openCreateProjectModal);
      return;
    }

    const todayIso = getTodayIsoTehran();
    const overdue = active
      .filter((p) => p.finalDeadline && p.finalDeadline < todayIso && p.status !== 'done')
      .sort((a, b) => a.finalDeadline.localeCompare(b.finalDeadline));
    const upcoming = active
      .filter((p) => p.finalDeadline && p.finalDeadline >= todayIso && p.status !== 'done')
      .sort((a, b) => a.finalDeadline.localeCompare(b.finalDeadline));
    const done = active.filter((p) => p.status === 'done');
    const undated = active.filter((p) => !p.finalDeadline && p.status !== 'done');

    const renderGroup = (title: string, items: PortalProject[], highlightOverdue = false): string => {
      if (!items.length) return '';
      return `
        <section class="timeline-bucket">
          <h4>${escapeHtml(title)} (${toPersianDigits(items.length)})</h4>
          ${items
            .map(
              (p) => `
            <article class="schedule-row" data-open-project="${escapeHtml(p.id)}">
              <div class="schedule-row-title">
                <strong>${escapeHtml(p.name)}</strong>
                <small>${escapeHtml(p.client)} · ${escapeHtml(p.code)} · ${escapeHtml(STAGE_LABELS[p.stage])}</small>
              </div>
              <div class="schedule-row-progress">
                <div class="progress-heading"><span>پیشرفت</span><strong>${toPersianDigits(p.progress)}٪</strong></div>
                <div class="progress-track"><i style="width:${Math.min(100, Math.max(0, p.progress))}%"></i></div>
              </div>
              <span class="label label-muted">ثبت: ${escapeHtml(formatJalaliHuman(p.registeredAt))}</span>
              <time class="milestone-date ${highlightOverdue ? 'soon' : ''}">ددلاین: ${escapeHtml(formatJalaliHuman(p.finalDeadline))}</time>
            </article>`,
            )
            .join('')}
        </section>`;
    };

    timelineView.innerHTML = `
      <div class="view-panel">
        ${renderGroup('گذشته از موعد (نیازمند پیگیری فوری)', overdue, true)}
        ${renderGroup('زمان‌بندی‌شدهٔ پیش‌رو', upcoming)}
        ${renderGroup('بدون ددلاین نهایی', undated)}
        ${renderGroup('پروژه‌های تکمیل‌شده', done)}
      </div>`;

    timelineView.querySelectorAll<HTMLElement>('[data-open-project]').forEach((row) => {
      row.addEventListener('click', () => {
        if (row.dataset.openProject) openDrawer(row.dataset.openProject);
      });
    });
  };

  const renderMilestonesView = (): void => {
    const todayIso = getTodayIsoTehran();
    const allRows = workspace.projects
      .filter((p) => p.recordStatus !== 'archived')
      .flatMap((project) =>
        [...project.milestoneDetails]
          .sort((a, b) => a.order - b.order)
          .map((milestone) => {
            const warnings = getMilestoneWarnings(milestone);
            const isOverdue =
              milestone.status !== 'delivered' &&
              Boolean(
                (milestone.customerDeadline && milestone.customerDeadline < todayIso) ||
                  (milestone.developerDeadline && milestone.developerDeadline < todayIso),
              );
            return { project, milestone, warnings, isOverdue };
          }),
      );

    const visible = allRows.filter((row) => {
      if (milestoneFilter === 'all') return true;
      if (milestoneFilter === 'overdue') return row.isOverdue;
      return row.milestone.status === milestoneFilter;
    });

    mustEl('#visible-count').textContent = toPersianDigits(visible.length);

    const filters: Array<[MilestoneFilterMode, string]> = [
      ['all', `همه (${toPersianDigits(allRows.length)})`],
      ['planned', 'برنامه‌ریزی'],
      ['in-progress', 'در حال انجام'],
      ['delivered', 'تحویل‌شده'],
      ['overdue', 'معوق'],
    ];

    milestonesView.innerHTML = `
      <div class="view-panel">
        <div class="view-filter-bar">
          ${filters
            .map(
              ([key, label]) =>
                `<button type="button" class="secondary-button${milestoneFilter === key ? ' is-active' : ''}" data-ms-filter="${key}">${escapeHtml(label)}</button>`,
            )
            .join('')}
        </div>
        ${
          visible.length
            ? visible
                .map(({ project, milestone, warnings, isOverdue }) => {
                  const statusLabel =
                    milestone.status === 'delivered'
                      ? 'تحویل‌شده'
                      : milestone.status === 'in-progress'
                        ? 'در حال انجام'
                        : 'برنامه‌ریزی';
                  const badgeClass = isOverdue
                    ? 'label-red'
                    : milestone.status === 'delivered'
                      ? 'label-green'
                      : 'label-orange';
                  return `
                    <article class="milestone-board-row">
                      <div class="schedule-row-title">
                        <button type="button" class="project-open" data-open-project="${escapeHtml(project.id)}">${escapeHtml(milestone.title)}</button>
                        <small>${escapeHtml(project.name)} · ${escapeHtml(project.client)}</small>
                        ${warnings.map((w) => `<span class="project-warning">${escapeHtml(w)}</span>`).join('')}
                      </div>
                      <div class="milestone-board-dates">
                        <small>ددلاین مشتری: ${escapeHtml(formatJalaliHuman(milestone.customerDeadline))}</small>
                        <small>ددلاین فنی: ${escapeHtml(formatJalaliHuman(milestone.developerDeadline))}</small>
                      </div>
                      <span class="label ${badgeClass}"><i></i>${escapeHtml(isOverdue ? 'معوق' : statusLabel)}</span>
                      <button type="button" class="secondary-button" data-toggle-ms="${escapeHtml(milestone.id)}" data-project-id="${escapeHtml(project.id)}">
                        ${milestone.status === 'delivered' ? 'بازکردن مجدد' : 'ثبت تحویل'}
                      </button>
                    </article>`;
                })
                .join('')
            : `<div class="empty-state">
                <div>⚑</div>
                <b>مایلستونی در این بخش ثبت نشده است</b>
                <span>روی هر پروژه کلیک کنید و از تب «مایلستون‌ها» نقطهٔ عطف جدید تعریف کنید.</span>
              </div>`
        }
      </div>`;

    milestonesView.querySelectorAll<HTMLButtonElement>('[data-ms-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        milestoneFilter = (btn.dataset.msFilter || 'all') as MilestoneFilterMode;
        renderMilestonesView();
      });
    });

    milestonesView.querySelectorAll<HTMLButtonElement>('[data-toggle-ms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.projectId;
        const mid = btn.dataset.toggleMs;
        const project = workspace.projects.find((p) => p.id === pid);
        const ms = project?.milestoneDetails.find((m) => m.id === mid);
        if (!project || !ms) return;
        ms.status = ms.status === 'delivered' ? 'in-progress' : 'delivered';
        ms.actualDeliveryDate = ms.status === 'delivered' ? getTodayIsoTehran() : '';
        ms.updatedAt = new Date().toISOString();
        project.progress = calculateProjectProgress(project.milestoneDetails);
        project.updatedAt = new Date().toISOString();
        project.history.push({
          id: createProjectId(),
          at: new Date().toISOString(),
          title: ms.status === 'delivered' ? 'مایلستون تحویل شد' : 'مایلستون دوباره باز شد',
          actor: currentUser?.displayName || 'کاربر سامانه',
          description: ms.title,
          source: 'system',
        });
        persistWorkspace();
        refreshAll();
        toast('وضعیت مایلستون به‌روزرسانی شد');
      });
    });

    milestonesView.querySelectorAll<HTMLElement>('[data-open-project]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.openProject) openDrawer(btn.dataset.openProject);
      });
    });
  };

  const refreshAll = (): void => {
    applyWorkspaceSettingsToUi();
    applyTabColors();
    renderProjects();
    renderFocus();
    renderSidebarMilestones();
    if (activeView === 'timeline') renderTimelineView();
    if (activeView === 'milestones') renderMilestonesView();
  };

  const closeDrawer = (): void => {
    mustEl('#drawer-backdrop').hidden = true;
  };

  const openDrawer = (projectId: string): void => {
    const p = workspace.projects.find((x) => x.id === projectId);
    if (!p) return;
    const drawer = mustEl<HTMLElement>('#project-drawer');
    const safeLogo = sanitizeHttpUrl(p.logoUrl);
    const safeTone = Math.min(14, Math.max(1, Number(p.tone) || 1));

    drawer.innerHTML = `
      <div class="drawer-cover">
        <button type="button" class="drawer-close" aria-label="بستن">×</button>
        <div class="cover-shapes"></div>
      </div>
      <div class="drawer-content">
        <div class="drawer-title-row">
          <div class="project-logo drawer-logo logo-${safeTone}">
            ${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="لوگوی ${escapeHtml(p.name)}">` : escapeHtml(p.initials || p.name.slice(0, 1))}
          </div>
          <div>
            <h2>${escapeHtml(p.name)}</h2>
            <small>${escapeHtml(p.client)} · ${escapeHtml(p.code)}</small>
          </div>
        </div>
        <div class="drawer-labels">
          <span class="drawer-label-list">${renderLabelChips(p)}</span>
          <span class="label label-muted">${escapeHtml(p.team || 'داخلی')}</span>
          <span class="label label-muted">${escapeHtml(STAGE_LABELS[p.stage])}</span>
          <button type="button" class="add-label-chip" data-action="assign-label">＋ برچسب</button>
        </div>
      </div>`;

    mustEl('#drawer-backdrop').hidden = false;
    drawer.querySelector<HTMLButtonElement>('.drawer-close')?.addEventListener('click', closeDrawer);
    drawer.querySelector<HTMLButtonElement>('[data-action="assign-label"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const existing = drawer.querySelector('.drawer-label-popover');
      if (existing) {
        existing.remove();
        return;
      }
      const pop = document.createElement('div');
      pop.className = 'drawer-label-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'افزودن یا حذف برچسب');
      pop.innerHTML = '<b>برچسب‌های پروژه</b><div class="drawer-label-picker"></div><small>با کلیک روی هر برچسب اضافه یا حذف می‌شود.</small>';
      (e.currentTarget as HTMLElement).closest('.drawer-labels')?.append(pop);
      const picker = createLabelPicker(pop.querySelector<HTMLElement>('.drawer-label-picker') as HTMLElement, {
        labels: () => workspace.labels,
        value: p.labels,
        onChange: (next) => {
          p.labels = next;
          p.updatedAt = new Date().toISOString();
          persistWorkspace();
          refreshAll();
          const labelsRow = drawer.querySelector('.drawer-label-list');
          if (labelsRow) labelsRow.innerHTML = renderLabelChips(p);
        },
      });
      picker.focus();
    });

    attachProjectSections(drawer, p, {
      save: persistWorkspace,
      refresh: refreshAll,
      open: openDrawer,
      notify: toast,
      allProjects: () => workspace.projects,
      customerIdFor,
      isActiveCustomer,
      actorName: () => currentUser?.displayName || 'کاربر سامانه',
      customerNames: () => workspace.customers.filter((c) => c.status === 'active').map((c) => c.name),
      labels: () => workspace.labels,
    });
  };

  const switchView = (view: ViewMode): void => {
    activeView = view;
    const names: Record<ViewMode, string> = {
      overview: 'نمای کلی',
      projects: 'همه پروژه‌ها',
      timeline: 'زمان‌بندی',
      milestones: 'مایلستون‌ها',
    };
    const headings: Record<ViewMode, { title: string; hint: string }> = {
      overview: { title: 'پروژه‌های شما', hint: 'برای تغییر ترتیب، کارت‌ها را بکشید و رها کنید.' },
      projects: { title: 'همه پروژه‌ها', hint: 'فیلتر، جست‌وجو یا مرتب‌سازی روی کل پروژه‌ها.' },
      timeline: { title: 'زمان‌بندی پروژه‌ها (شمسی)', hint: 'نمای زمانی بر اساس تاریخ ثبت و ددلاین نهایی هر پروژه.' },
      milestones: { title: 'تابلوی مایلستون‌ها', hint: 'پیگیری و ثبت تحویل نقاط عطف همهٔ پروژه‌ها در یک نما.' },
    };

    mustEl('#crumb-title').textContent = names[view];
    mustEl('#page-title').innerHTML = `${escapeHtml(view === 'overview' ? 'نمای کلی پروژه‌ها' : names[view])} <span class="wave">✳</span>`;
    mustEl('#projects-panel-title').textContent = headings[view].title;
    mustEl('#projects-panel-hint').textContent = headings[view].hint;

    document.querySelectorAll<HTMLElement>('.nav-item[data-view]').forEach((n) => {
      n.classList.toggle('active', n.dataset.view === view);
    });

    const isProjectList = view === 'overview' || view === 'projects';
    grid.hidden = !isProjectList;
    projectsToolbar.hidden = !isProjectList;
    activeFilterRow.hidden = !isProjectList;
    dragHint.hidden = !isProjectList;
    viewToggle.hidden = !isProjectList;
    timelineView.hidden = view !== 'timeline';
    milestonesView.hidden = view !== 'milestones';

    if (view === 'timeline') {
      emptyState.hidden = true;
      renderTimelineView();
    } else if (view === 'milestones') {
      emptyState.hidden = true;
      renderMilestonesView();
    } else {
      renderProjects();
    }
  };

  const fillFilterSelects = (): void => {
    const customerSelect = mustEl<HTMLSelectElement>('#filter-customer');
    customerSelect.innerHTML =
      '<option value="">همهٔ مشتریان</option>' +
      workspace.customers
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.status === 'archived' ? ' (بایگانی)' : ''}</option>`)
        .join('');
    customerSelect.value = customerFilter;
    const teams = Array.from(new Set(workspace.projects.map((p) => p.team || p.department).filter(Boolean)));
    const teamSelect = mustEl<HTMLSelectElement>('#filter-team');
    teamSelect.innerHTML =
      '<option value="">همهٔ بخش‌ها</option>' +
      teams.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
    teamSelect.value = teamFilter;
  };

  const renderCustomers = (): void => {
    const list = mustEl<HTMLElement>('#customer-list');
    list.innerHTML =
      workspace.customers
        .map(
          (c) => `
        <div class="managed-label customer-row">
          <span>
            <b>${escapeHtml(c.name)}</b>
            <small>${c.status === 'archived' ? 'بایگانی‌شده' : 'فعال'}${c.phone ? ` · ${escapeHtml(c.phone)}` : ''}</small>
          </span>
          <button type="button" data-edit-customer="${escapeHtml(c.id)}">ویرایش</button>
          <button type="button" data-archive-customer="${escapeHtml(c.id)}">${c.status === 'archived' ? 'بازگردانی' : 'بایگانی'}</button>
        </div>`,
        )
        .join('') || '<p class="rail-empty">هنوز مشتری‌ای ثبت نشده است.</p>';

    mustEl('#project-customers').innerHTML = workspace.customers
      .filter((c) => c.status === 'active')
      .map((c) => `<option value="${escapeHtml(c.name)}"></option>`)
      .join('');
    fillFilterSelects();

    list.querySelectorAll<HTMLButtonElement>('[data-edit-customer]').forEach((button) => {
      button.onclick = () => {
        const customer = workspace.customers.find((c) => c.id === button.dataset.editCustomer);
        if (!customer) return;
        const form = mustEl<HTMLFormElement>('#customer-form');
        const setField = (name: string, val: string) => {
          const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
          if (el) el.value = val;
        };
        setField('id', customer.id);
        setField('name', customer.name);
        setField('phone', customer.phone || '');
        setField('representative', customer.representative || '');
        setField('notes', customer.notes || '');
      };
    });

    list.querySelectorAll<HTMLButtonElement>('[data-archive-customer]').forEach((button) => {
      button.onclick = () => {
        const customer = workspace.customers.find((c) => c.id === button.dataset.archiveCustomer);
        if (!customer) return;
        customer.status = customer.status === 'archived' ? 'active' : 'archived';
        persistWorkspace();
        renderCustomers();
      };
    });
  };

  const renderLabelManager = (): void => {
    const container = mustEl<HTMLElement>('#label-manager-list');
    container.innerHTML =
      workspace.labels
        .map(
          (tag, i) => `
        <div class="managed-label">
          <span class="label label-${sanitizeLabelColor(tag.color)}"><i></i>${escapeHtml(tag.name)}</span>
          <button type="button" data-remove-label="${i}" aria-label="حذف برچسب">×</button>
        </div>`,
        )
        .join('') || '<p class="rail-empty">هنوز برچسبی تعریف نشده است. از فرم زیر برچسب دلخواه خود را اضافه کنید.</p>';

    container.querySelectorAll<HTMLButtonElement>('[data-remove-label]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.removeLabel);
        if (!Number.isInteger(idx) || idx < 0) return;
        workspace.labels.splice(idx, 1);
        persistWorkspace();
        renderLabelManager();
        refreshAll();
      };
    });
  };

  const showLabelsModal = (): void => {
    renderLabelManager();
    const settingsForm = mustEl<HTMLFormElement>('#workspace-settings-form');
    const s = workspace.settings;
    const setSettingsField = (name: string, value: string) => {
      const el = settingsForm.elements.namedItem(name) as HTMLInputElement | null;
      if (el) el.value = value;
    };
    setSettingsField('workspaceName', s.workspaceName);
    setSettingsField('workspaceSubtitle', s.workspaceSubtitle);
    setSettingsField('codePrefix', s.codePrefix);
    setSettingsField('footerLabel', s.footerLabel);

    const colorsForm = mustEl<HTMLFormElement>('#tab-color-form');
    const actionsInput = colorsForm.elements.namedItem('actions') as HTMLSelectElement | null;
    const meetingsInput = colorsForm.elements.namedItem('meetings') as HTMLSelectElement | null;
    if (actionsInput) actionsInput.value = workspace.tabColors.actions;
    if (meetingsInput) meetingsInput.value = workspace.tabColors.meetings;

    mustEl('#labels-backdrop').hidden = false;
  };

  const fillCustomerSelect = (select: HTMLSelectElement | null, current: string): void => {
    if (!select) return;
    const names = workspace.customers.filter((c) => c.status === 'active').map((c) => c.name);
    if (current && !names.includes(current)) names.unshift(current);
    select.innerHTML =
      '<option value="">انتخاب مشتری فعال</option>' +
      names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
    select.value = current;
  };

  const openCreateProjectModal = (): void => {
    const form = mustEl<HTMLFormElement>('#project-form');
    clearFormErrors(form);
    createLabelsPicker.setValue([]);
    fillCustomerSelect(form.elements.namedItem('client') as HTMLSelectElement | null, '');
    const codeInput = form.elements.namedItem('code') as HTMLInputElement | null;
    if (codeInput && !codeInput.value) {
      codeInput.value = getNextProjectCode(
        workspace.projects.map((p) => p.code || p.id),
        workspace.settings.codePrefix,
      );
    }
    const ownerInput = form.elements.namedItem('owner') as HTMLInputElement | null;
    if (ownerInput && !ownerInput.value && currentUser?.displayName) {
      ownerInput.value = currentUser.displayName;
    }
    const regInput = form.elements.namedItem('registeredAt') as HTMLInputElement | null;
    if (regInput && !regInput.value) {
      regInput.value = isoToJalaliString(getTodayIsoTehran());
    }

    const advanced = form.querySelector<HTMLDetailsElement>('.modal-advanced-details');
    if (advanced) advanced.open = false;

    mustEl('#modal-backdrop').hidden = false;
  };

  const showLogin = (devMode: boolean, message = ''): void => {
    currentUser = null;
    applyUserToUi(null);
    authBackdrop.hidden = false;
    if (message) {
      authError.textContent = message;
      authError.hidden = false;
    } else {
      authError.hidden = true;
    }
    if (devMode) {
      authDevHint.textContent = 'حالت توسعه: نام کاربری admin و رمز پیش‌فرض ChangeMe@1405 (قابل تغییر در .env.local)';
      authDevHint.hidden = false;
    } else {
      authDevHint.hidden = true;
    }
  };

  const loadAuthenticatedWorkspace = async (): Promise<void> => {
    try {
      const res = await fetchWorkspace();
      applyServerWorkspace(res.workspace);
      storageMode = res.storageMode;
      authBackdrop.hidden = true;
      setSyncIndicator('synced');
      refreshAll();
    } catch (reason: unknown) {
      if (reason instanceof Error && reason.message === 'UNAUTHORIZED') {
        showLogin(false);
        return;
      }
      setSyncIndicator('error');
      toast(reason instanceof Error ? reason.message : 'خطا در دریافت داده‌ها از سرور');
    }
  };

  // --- Event bindings ---
  document.querySelectorAll<HTMLElement>('.nav-item[data-view]').forEach((n) => {
    n.addEventListener('click', () => {
      const view = n.dataset.view as ViewMode | undefined;
      if (view) switchView(view);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-open-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const view = button.dataset.openView as ViewMode | undefined;
      if (!view) return;
      switchView(view);
      if (view === 'projects') {
        currentFilter = 'attention';
        document.querySelectorAll<HTMLElement>('.filter-tab').forEach((tab) => {
          tab.classList.toggle('selected', tab.dataset.filter === 'attention');
        });
        renderProjects();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('.space-item[data-team-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.teamFilter || '';
      switchView('projects');
      teamFilter = teamFilter === team ? '' : team;
      document.querySelectorAll<HTMLElement>('.space-item[data-team-filter]').forEach((x) => {
        x.classList.toggle('active', x.dataset.teamFilter === teamFilter);
      });
      renderProjects();
    });
  });

  document.querySelectorAll<HTMLElement>('.filter-tab').forEach((n) => {
    n.addEventListener('click', () => {
      currentFilter = (n.dataset.filter || 'all') as FilterMode;
      document.querySelectorAll<HTMLElement>('.filter-tab').forEach((x) => {
        x.classList.toggle('selected', x === n);
      });
      renderProjects();
    });
  });

  mustEl<HTMLInputElement>('#search').addEventListener('input', (e) => {
    currentQuery = (e.target as HTMLInputElement).value;
    renderProjects();
  });

  mustEl<HTMLButtonElement>('#reset-order').onclick = () => {
    workspace.projects.sort((a, b) => (a.defaultOrder ?? a.order) - (b.defaultOrder ?? b.order));
    persistWorkspace();
    renderProjects();
    toast('چیدمان اولیه بازگردانی شد');
  };

  const sortButton = mustEl<HTMLButtonElement>('#sort-button');
  const filterSort = mustEl<HTMLSelectElement>('#filter-sort');
  const setSortMode = (mode: SortMode): void => {
    sortMode = mode;
    filterSort.value = mode;
    sortButton.setAttribute('aria-pressed', String(mode !== 'manual'));
    sortButton.querySelector('span')!.textContent = mode === 'name' ? 'مرتب: نام' : mode === 'deadline' ? 'مرتب: ددلاین' : 'مرتب‌سازی';
    renderProjects();
  };
  sortButton.onclick = () => {
    // فقط ترتیب نمایش عوض می‌شود؛ ترتیب ذخیره‌شده (کشیدن و رها کردن) دست نمی‌خورد.
    setSortMode(sortMode === 'manual' ? 'name' : sortMode === 'name' ? 'deadline' : 'manual');
    toast(sortMode === 'manual' ? 'نمایش به ترتیب دستی برگشت' : 'مرتب‌سازی فقط روی نمایش اعمال شد');
  };
  filterSort.addEventListener('change', () => setSortMode(filterSort.value as SortMode));

  const filterButton = mustEl<HTMLButtonElement>('.filter-button');
  const filterPanel = mustEl<HTMLElement>('#filter-panel');
  filterButton.onclick = (e) => {
    e.stopPropagation();
    fillFilterSelects();
    filterPanel.hidden = !filterPanel.hidden;
    filterButton.setAttribute('aria-expanded', String(!filterPanel.hidden));
  };
  const onDocClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!filterPanel.hidden && target && !target.closest('.filter-popover-host')) {
      filterPanel.hidden = true;
      filterButton.setAttribute('aria-expanded', 'false');
    }
    const labelPop = document.querySelector<HTMLElement>('.drawer-label-popover');
    if (labelPop && target && !target.closest('.drawer-label-popover') && !target.closest('[data-action="assign-label"]')) {
      labelPop.remove();
    }
  };
  document.addEventListener('click', onDocClick);
  mustEl<HTMLSelectElement>('#filter-customer').addEventListener('change', (e) => {
    customerFilter = (e.target as HTMLSelectElement).value;
    renderProjects();
  });
  mustEl<HTMLSelectElement>('#filter-team').addEventListener('change', (e) => {
    teamFilter = (e.target as HTMLSelectElement).value;
    renderProjects();
  });

  viewToggle.onclick = () => {
    const isList = grid.classList.toggle('list-view');
    viewToggle.innerHTML = isList
      ? '☰ <span>نمای فشرده</span> ⌄'
      : '▦ <span>نمای کارت‌ها</span> ⌄';
  };

  mustEl<HTMLButtonElement>('.clear-filter').onclick = () => {
    currentQuery = '';
    currentFilter = 'all';
    customerFilter = '';
    teamFilter = '';
    mustEl<HTMLSelectElement>('#filter-customer').value = '';
    mustEl<HTMLSelectElement>('#filter-team').value = '';
    setSortMode('manual');
    mustEl<HTMLInputElement>('#search').value = '';
    document.querySelectorAll<HTMLElement>('.filter-tab').forEach((x, i) => {
      x.classList.toggle('selected', i === 0);
    });
    renderProjects();
  };

  mustEl<HTMLButtonElement>('#add-project').onclick = openCreateProjectModal;
  mustEl<HTMLButtonElement>('#empty-add-project').onclick = openCreateProjectModal;

  themeToggle.onclick = () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  };

  mustEl<HTMLButtonElement>('#logout-button').onclick = async () => {
    await logoutRequest();
    workspace = createEmptyWorkspace();
    refreshAll();
    const session = await fetchSession();
    showLogin(Boolean(session.devMode));
    toast('با موفقیت خارج شدید');
  };

  mustEl<HTMLButtonElement>('.drive-callout button').onclick = () => {
    const project = workspace.projects.find(
      (p) => p.recordStatus !== 'archived' && isHttpUrl(p.keyDocuments.driveFolderUrl),
    );
    if (project) {
      const safe = sanitizeHttpUrl(project.keyDocuments.driveFolderUrl);
      if (safe) window.open(safe, '_blank', 'noopener,noreferrer');
    } else {
      toast('هنوز پوشهٔ مستندات برای پروژه‌ای ثبت نشده است.');
    }
  };

  mustEl<HTMLButtonElement>('#manage-customers').onclick = () => {
    renderCustomers();
    mustEl('#customer-backdrop').hidden = false;
  };
  mustEl<HTMLButtonElement>('.customer-close').onclick = () => {
    mustEl('#customer-backdrop').hidden = true;
  };
  mustEl<HTMLElement>('#customer-backdrop').onclick = (e) => {
    if ((e.target as HTMLElement | null)?.id === 'customer-backdrop') {
      mustEl('#customer-backdrop').hidden = true;
    }
  };
  mustEl<HTMLButtonElement>('#customer-form-reset').onclick = () => {
    const form = mustEl<HTMLFormElement>('#customer-form');
    form.reset();
    const idInput = form.elements.namedItem('id') as HTMLInputElement | null;
    if (idInput) idInput.value = '';
  };

  mustEl<HTMLFormElement>('#customer-form').onsubmit = (e) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const id = String(data.get('id') ?? '').trim();
    const name = sanitizePlainText(data.get('name'), 140);
    if (!name) return;
    if (workspace.customers.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== id)) {
      setFieldError(form, 'name', 'مشتری دیگری با این نام ثبت شده است.');
      return;
    }
    let customer: CustomerRecord | undefined = workspace.customers.find((c) => c.id === id);
    if (!customer) {
      customer = { id: createProjectId(), name, status: 'active' };
      workspace.customers.push(customer);
    }
    const oldName = customer.name;
    customer.name = name;
    customer.phone = sanitizePlainText(data.get('phone'), 40);
    customer.representative = sanitizePlainText(data.get('representative'), 100);
    customer.notes = sanitizePlainText(data.get('notes'), 1000);
    const targetCustomerId = customer.id;
    if (oldName && oldName !== name) {
      workspace.projects
        .filter((p) => p.customerId === targetCustomerId)
        .forEach((p) => {
          p.client = name;
          p.updatedAt = new Date().toISOString();
        });
    }
    persistWorkspace();
    form.reset();
    const idInput = form.elements.namedItem('id') as HTMLInputElement | null;
    if (idInput) idInput.value = '';
    renderCustomers();
    refreshAll();
    toast('اطلاعات مشتری ذخیره شد');
  };

  mustEl<HTMLButtonElement>('#manage-labels').onclick = showLabelsModal;
  mustEl<HTMLButtonElement>('.settings-open').onclick = showLabelsModal;
  mustEl<HTMLButtonElement>('.labels-close').onclick = () => {
    mustEl('#labels-backdrop').hidden = true;
  };
  mustEl<HTMLElement>('#labels-backdrop').onclick = (e) => {
    if ((e.target as HTMLElement | null)?.id === 'labels-backdrop') {
      mustEl('#labels-backdrop').hidden = true;
    }
  };

  mustEl<HTMLFormElement>('#workspace-settings-form').onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const name = sanitizePlainText(data.get('workspaceName'), 80);
    if (!name) return;
    workspace.settings = {
      ...workspace.settings,
      workspaceName: name,
      workspaceSubtitle: sanitizePlainText(data.get('workspaceSubtitle'), 80) || workspace.settings.workspaceSubtitle,
      workspaceBadge: name.slice(0, 1) || 'پ',
      codePrefix:
        sanitizePlainText(data.get('codePrefix'), 10)
          .replace(/[^A-Za-z0-9]/g, '')
          .toUpperCase() || workspace.settings.codePrefix,
      footerLabel: sanitizePlainText(data.get('footerLabel'), 100) || workspace.settings.footerLabel,
    };
    persistWorkspace();
    applyWorkspaceSettingsToUi();
    toast('تنظیمات فضای کاری ذخیره شد');
  };

  mustEl<HTMLFormElement>('#label-form').onsubmit = (e) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const form = new FormData(formEl);
    const name = sanitizePlainText(form.get('label'), 50);
    if (!name) return;
    if (workspace.labels.some((x) => x.name === name)) {
      setFieldError(formEl, 'label', 'این برچسب از قبل وجود دارد.');
      return;
    }
    workspace.labels.push({
      name,
      color: sanitizeLabelColor(form.get('color')),
    });
    persistWorkspace();
    formEl.reset();
    renderLabelManager();
    toast('برچسب جدید ذخیره شد');
  };

  mustEl<HTMLFormElement>('#tab-color-form').onsubmit = (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    workspace.tabColors = {
      actions: sanitizeLabelColor(form.get('actions')),
      meetings: sanitizeLabelColor(form.get('meetings')),
    };
    persistWorkspace();
    applyTabColors();
    toast('رنگ تب‌ها ذخیره شد');
  };

  const closeProjectModal = (): void => {
    mustEl('#modal-backdrop').hidden = true;
  };
  mustEl<HTMLButtonElement>('#modal-backdrop .modal-close').onclick = closeProjectModal;
  mustEl<HTMLButtonElement>('#modal-backdrop .modal-cancel').onclick = closeProjectModal;
  mustEl<HTMLElement>('#modal-backdrop').onclick = (e) => {
    if ((e.target as HTMLElement | null)?.id === 'modal-backdrop') closeProjectModal();
  };

  mustEl<HTMLFormElement>('#project-form').onsubmit = (e) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const f = new FormData(formEl);
    const val = (key: string): string => String(f.get(key) ?? '').trim();

    const name = sanitizePlainText(val('name'), 160);
    const code =
      sanitizePlainText(val('code'), 60) ||
      getNextProjectCode(
        workspace.projects.map((p) => p.code || p.id),
        workspace.settings.codePrefix,
      );
    const clientName = sanitizePlainText(val('client'), 140);

    if (!isActiveCustomer(clientName)) {
      setFieldError(formEl, 'client', 'مشتری فعال را انتخاب کنید؛ اگر در فهرست نیست، اول از «مشتری‌ها» ثبتش کنید.');
      return;
    }
    if (workspace.projects.some((p) => (p.code || p.id).toLowerCase() === code.toLowerCase())) {
      setFieldError(formEl, 'code', 'این کد پروژه قبلاً استفاده شده است.');
      return;
    }

    const regIn = val('registeredAt');
    const dueIn = val('finalDeadline');
    const registeredAt = regIn ? jalaliStringToIso(regIn) : getTodayIsoTehran();
    const finalDeadline = dueIn ? jalaliStringToIso(dueIn) : '';

    const stage = (val('stage') || 'in-progress') as ProjectStage;
    const now = new Date().toISOString();
    const parseNum = (k: string): number | null => {
      const n = Number(val(k));
      return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
    };

    const project: PortalProject = {
      id: createProjectId(),
      code,
      name,
      client: clientName,
      customerId: customerIdFor(clientName),
      team: sanitizePlainText(val('team') || 'داخلی', 80),
      department: sanitizePlainText(val('team') || 'داخلی', 80),
      owner: sanitizePlainText(val('owner'), 100),
      technicalManager: sanitizePlainText(val('technicalManager'), 100),
      stage,
      status: stageToStatus(stage),
      progress: 0,
      registeredAt,
      finalDeadline,
      labels: createLabelsPicker.getValue().map((x) => sanitizePlainText(x, 50)).filter(Boolean),
      initials: name.slice(0, 1),
      tone: (workspace.projects.length % 14) + 1,
      desc: sanitizePlainText(val('description'), 2000),
      notes: sanitizePlainText(val('description'), 2000),
      logoUrl: sanitizeHttpUrl(val('logoUrl')),
      ratings: {
        urgency: parseNum('urgency'),
        value: parseNum('value'),
        risk: parseNum('risk'),
        dependency: parseNum('dependency'),
      },
      keyDocuments: {
        prdUrl: sanitizeHttpUrl(val('prd')),
        prdStatus: (val('prdStatus') || 'undefined') as PortalProject['keyDocuments']['prdStatus'],
        agreementUrl: sanitizeHttpUrl(val('agreementUrl')),
        agreementStatus: (val('agreementStatus') || 'none') as PortalProject['keyDocuments']['agreementStatus'],
        driveFolderUrl: sanitizeHttpUrl(val('driveFolderUrl')),
      },
      phases: [],
      milestoneDetails: [],
      actions: [],
      meetings: [],
      assets: [],
      addresses: [],
      order: workspace.projects.length,
      defaultOrder: workspace.projects.length,
      recordStatus: 'active',
      history: [
        {
          id: createProjectId(),
          at: now,
          title: 'پروژه ساخته شد',
          actor: currentUser?.displayName || 'کاربر سامانه',
          description: 'پروژه در پورتال ثبت شد.',
          source: 'system',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    workspace.projects.push(project);
    persistWorkspace();
    refreshAll();
    formEl.reset();
    clearFormErrors(formEl);
    createLabelsPicker.setValue([]);
    closeProjectModal();
    toast('پروژه ساخته شد');
    openDrawer(project.id);
  };

  mustEl<HTMLFormElement>('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const data = new FormData(formEl);
    const username = String(data.get('username') ?? '').trim();
    const password = String(data.get('password') ?? '');
    authError.hidden = true;
    try {
      const user = await loginRequest(username, password);
      currentUser = user;
      applyUserToUi(user);
      formEl.reset();
      await loadAuthenticatedWorkspace();
      toast(`خوش آمدید، ${user.displayName}`);
    } catch (reason: unknown) {
      if (reason instanceof ApiError && Object.keys(reason.fields).length) {
        Object.entries(reason.fields).forEach(([field, msg]) => setFieldError(formEl, field, msg));
        return;
      }
      if (reason instanceof ApiError && reason.status === 401) {
        // خطای اعتبارنامه فقط یک‌بار و زیر فیلد رمز نشان داده می‌شود.
        authError.hidden = true;
        setFieldError(formEl, 'password', 'نام کاربری یا رمز عبور نادرست است.');
      } else {
        authError.textContent = reason instanceof Error ? reason.message : 'ورود ناموفق بود.';
        authError.hidden = false;
      }
    }
  };

  mustEl<HTMLElement>('#drawer-backdrop').addEventListener('click', (e) => {
    if ((e.target as HTMLElement | null)?.id === 'drawer-backdrop') closeDrawer();
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      mustEl<HTMLInputElement>('#search').focus();
    }
    const views: Record<string, ViewMode> = { '1': 'overview', '2': 'projects', '3': 'timeline', '4': 'milestones' };
    const digit = e.key.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && views[digit] && currentUser) {
      e.preventDefault();
      switchView(views[digit] as ViewMode);
    }
    if (e.key === 'Escape') {
      closeProjectModal();
      mustEl('#customer-backdrop').hidden = true;
      mustEl('#labels-backdrop').hidden = true;
      closeDrawer();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  // راهنمای میانبرها مطابق سیستم‌عامل (⌘ در مک، Ctrl در بقیه)
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  document.querySelectorAll<HTMLElement>('.shortcut-hint[data-shortcut]').forEach((k) => {
    k.textContent = `${isMac ? '⌘' : 'Ctrl'} ${k.dataset.shortcut === 'K' ? 'K' : toPersianDigits(k.dataset.shortcut || '')}`;
  });

  // Initial theme + session bootstrap
  let savedTheme: 'light' | 'dark' = 'dark';
  try {
    if (localStorage.getItem('portal-theme') === 'light') savedTheme = 'light';
  } catch {
    savedTheme = 'dark';
  }
  applyTheme(savedTheme);
  applyWorkspaceSettingsToUi();
  applyTabColors();

  void fetchSession().then((session) => {
    if (session.authenticated && session.user) {
      currentUser = session.user;
      applyUserToUi(session.user);
      void loadAuthenticatedWorkspace();
    } else {
      showLogin(Boolean(session.devMode));
    }
  });

  return () => {
    detachJalali();
    detachValidation();
    detachSelects();
    window.clearInterval(pollTimer);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('click', onDocClick);
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  };
}
