import type { PortalProject, WorkspaceLabel } from './types';
import { setFieldError } from './form-validation';
import { createLabelPicker } from './label-picker';
import type {
  ActionStatus,
  AgreementStatus,
  AssetKind,
  MeetingStatus,
  MilestoneStatus,
  ProjectDocumentStatus,
  ProjectStage,
} from './project-domain';
import {
  calculateProjectPriority,
  calculateProjectProgress,
  createProjectId,
  getCurrentMilestone,
  getMilestoneWarnings,
  getNextDeadline,
} from './project-domain';
import {
  formatJalaliHuman,
  getTodayIsoTehran,
  isoToJalaliString,
  jalaliStringToIso,
  toPersianDigits,
} from './jalali';
import { escapeHtml, sanitizeHttpUrl, sanitizePlainText } from './sanitize';
import { stageToStatus } from './workspace-config';

export interface ProjectContext {
  save: () => void;
  refresh: () => void;
  open: (id: string) => void;
  notify: (message: string) => void;
  allProjects: () => PortalProject[];
  customerIdFor: (name: string) => string;
  isActiveCustomer: (name: string) => boolean;
  actorName: () => string;
  customerNames: () => string[];
  labels: () => WorkspaceLabel[];
}

const projectTabMemory = new Map<string, string>();

const nowIso = (): string => new Date().toISOString();

const selectHtml = (
  name: string,
  options: Array<[string, string]>,
  current = '',
  attrs = '',
): string =>
  `<select name="${escapeHtml(name)}" ${attrs}>${options
    .map(
      ([value, title]) =>
        `<option value="${escapeHtml(value)}" ${value === current ? 'selected' : ''}>${escapeHtml(title)}</option>`,
    )
    .join('')}</select>`;

const fieldHtml = (label: string, name: string, type = 'text', attrs = ''): string =>
  `<label>${escapeHtml(label)}<input name="${escapeHtml(name)}" type="${escapeHtml(type)}" ${attrs}></label>`;

const jalaliFieldHtml = (label: string, name: string, isoValue = '', extraAttrs = ''): string => {
  const display = isoToJalaliString(isoValue);
  return `<label>${escapeHtml(label)}<input name="${escapeHtml(name)}" type="text" data-jalali-date autocomplete="off" placeholder="۱۴۰۵/۰۹/۰۵" value="${escapeHtml(display)}" ${extraAttrs}></label>`;
};

const textareaHtml = (label: string, name: string, attrs = ''): string =>
  `<label>${escapeHtml(label)}<textarea name="${escapeHtml(name)}" ${attrs}></textarea></label>`;

const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  open: 'باز',
  'in-progress': 'در حال انجام',
  done: 'انجام‌شده',
  cancelled: 'لغوشده',
};

const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  scheduled: 'برنامه‌ریزی‌شده',
  held: 'برگزارشده',
  'not-held': 'برگزارنشده',
  cancelled: 'لغوشده',
};

const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  document: 'سند',
  'drive-file': 'فایل Drive',
  website: 'سایت',
  design: 'طرح',
  other: 'دیگر',
};

export function attachProjectSections(
  drawer: HTMLElement,
  project: PortalProject,
  context: ProjectContext,
): void {
  const root = document.createElement('section');
  root.className = 'project-records';
  root.id = 'project-records';
  drawer.querySelector('.drawer-content')?.append(root);

  const empty = (text: string): string => `<p class="project-record-empty">${escapeHtml(text)}</p>`;

  const itemCard = (title: string, detail: string, meta = ''): string =>
    `<article class="project-record-item"><div><b>${escapeHtml(title)}</b><p>${escapeHtml(detail)}</p></div><small>${escapeHtml(meta)}</small></article>`;

  const formShell = (title: string, fields: string, submit = 'ذخیره', formKind = ''): string =>
    `<details class="project-record-form"><summary>＋ ${escapeHtml(title)}</summary><form data-form="${escapeHtml(formKind)}">${fields}<div class="project-record-form-actions"><button type="submit" class="primary-button">${escapeHtml(submit)}</button></div></form></details>`;

  const sectionShell = (count: number, title: string, content: string): string =>
    `<section class="project-record-section"><div class="project-record-heading"><div><h3>${escapeHtml(title)}</h3></div><span>${toPersianDigits(count)}</span></div>${content}</section>`;

  const ratingOptions: Array<[string, string]> = [
    ['', 'انتخاب امتیاز'],
    ['1', '۱'],
    ['2', '۲'],
    ['3', '۳'],
    ['4', '۴'],
    ['5', '۵'],
  ];

  function log(title: string, description: string, source: 'system' | 'manual' = 'system'): void {
    project.history.push({
      id: createProjectId(),
      at: nowIso(),
      title: sanitizePlainText(title, 160),
      actor: context.actorName() || 'کاربر سامانه',
      description: sanitizePlainText(description, 1000),
      source,
    });
  }

  function render(): void {
    const priority = calculateProjectPriority(project.ratings);
    const progress = project.milestoneDetails.length
      ? calculateProjectProgress(project.milestoneDetails)
      : project.progress;
    const currentMilestone = getCurrentMilestone(project.milestoneDetails);
    const nextDeadline = getNextDeadline(currentMilestone) || project.finalDeadline || '';
    const openActionCount = project.actions.filter(
      (action) => action.status !== 'done' && action.status !== 'cancelled',
    ).length;
    const upcomingMeetingCount = project.meetings.filter(
      (meeting) => meeting.status === 'scheduled',
    ).length;

    const milestoneRows = project.milestoneDetails.length
      ? [...project.milestoneDetails]
          .sort((a, b) => a.order - b.order)
          .map((milestone) => {
            const warnings = getMilestoneWarnings(milestone);
            const due = milestone.customerDeadline || milestone.developerDeadline;
            const statusText =
              milestone.status === 'delivered'
                ? 'تحویل شده'
                : milestone.status === 'in-progress'
                  ? 'در حال انجام'
                  : 'برنامه‌ریزی';
            return `
              <article class="project-record-item">
                <div>
                  <b>${escapeHtml(milestone.title)}</b>
                  <p>${escapeHtml(milestone.output || milestone.note || 'بدون شرح')}</p>
                  ${warnings.map((w) => `<span class="project-warning">${escapeHtml(w)}</span>`).join('')}
                  <div class="project-inline-actions">
                    <button type="button" class="project-inline-action" data-milestone-status="${escapeHtml(milestone.id)}">
                      ${milestone.status === 'delivered' ? 'بازکردن مجدد' : 'ثبت تحویل'}
                    </button>
                    <button type="button" class="project-inline-action" data-move-milestone="${escapeHtml(milestone.id)}" data-direction="up">↑ جابه‌جایی</button>
                    <button type="button" class="project-inline-action" data-move-milestone="${escapeHtml(milestone.id)}" data-direction="down">↓</button>
                  </div>
                </div>
                <small>${escapeHtml(formatJalaliHuman(due))} · ${escapeHtml(statusText)}</small>
              </article>`;
          })
          .join('')
      : empty('هنوز مایلستونی ثبت نشده است.');

    const phaseRows = project.phases.length
      ? [...project.phases]
          .sort((a, b) => a.order - b.order)
          .map((phase) => {
            const statusText =
              phase.status === 'completed'
                ? 'تکمیل‌شده'
                : phase.status === 'active'
                  ? 'در حال اجرا'
                  : 'برنامه‌ریزی';
            return `
              <article class="project-record-item">
                <div>
                  <b>${escapeHtml(phase.title)}</b>
                  <p>${escapeHtml(phase.description || 'بدون شرح')}</p>
                  <button type="button" class="project-inline-action" data-phase-status="${escapeHtml(phase.id)}">تغییر وضعیت</button>
                </div>
                <small>${escapeHtml(statusText)}</small>
              </article>`;
          })
          .join('')
      : empty('فاز تحویلی تعریف نشده است.');

    const assetRows = project.assets.length
      ? project.assets
          .map((asset) => {
            const safeUrl = sanitizeHttpUrl(asset.url);
            if (!safeUrl) return '';
            return `<a class="project-record-item project-record-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><div><b>${escapeHtml(asset.title)}</b><p>${escapeHtml(asset.description || safeUrl)}</p></div><small>${escapeHtml(ASSET_KIND_LABELS[asset.kind] ?? 'دیگر')}</small></a>`;
          })
          .join('') || empty('دارایی یا سند لینک‌شده‌ای ثبت نشده است.')
      : empty('دارایی یا سند لینک‌شده‌ای ثبت نشده است.');

    const addressRows = project.addresses.length
      ? project.addresses
          .map((address) => {
            const safeUrl = sanitizeHttpUrl(address.url);
            if (!safeUrl) return '';
            return `<a class="project-record-item project-record-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"><div><b>${escapeHtml(address.title)}</b><p>${escapeHtml(address.note || safeUrl)}</p></div><small>باز کردن لینک ↗</small></a>`;
          })
          .join('') || empty('نشانی عملیاتی برای این پروژه ثبت نشده است.')
      : empty('نشانی عملیاتی برای این پروژه ثبت نشده است.');

    const actionRows = project.actions.length
      ? project.actions
          .map((action) => {
            const meta = [
              ACTION_STATUS_LABELS[action.status] ?? 'باز',
              action.deadline ? formatJalaliHuman(action.deadline) : '',
              action.assigneeId || '',
            ]
              .filter(Boolean)
              .join(' · ');
            return `
              <article class="project-record-item">
                <div>
                  <b>${escapeHtml(action.title)}</b>
                  <p>${escapeHtml(action.description || action.origin || 'بدون توضیح')}</p>
                  <button type="button" class="project-inline-action" data-action-status="${escapeHtml(action.id)}">
                    ${action.status === 'done' ? 'بازکردن اقدام' : 'ثبت انجام اقدام'}
                  </button>
                </div>
                <small>${escapeHtml(meta)}</small>
              </article>`;
          })
          .join('')
      : empty('اقدامی در این پروفایل ثبت نشده است.');

    const meetingRows = project.meetings.length
      ? project.meetings
          .map((meeting) =>
            itemCard(
              meeting.title,
              meeting.outcome || meeting.notHeldReason || meeting.onlineUrl,
              `${MEETING_STATUS_LABELS[meeting.status] ?? 'برنامه‌ریزی‌شده'} · ${formatJalaliHuman(meeting.startsAt)}`,
            ),
          )
          .join('')
      : empty('جلسه‌ای در این پروفایل ثبت نشده است.');

    const historyRows = project.history.length
      ? [...project.history]
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((event) =>
            itemCard(
              event.title,
              event.description || '',
              `${event.actor || 'سیستم'} · ${formatJalaliHuman(event.at)}`,
            ),
          )
          .join('')
      : empty('هنوز رویدادی در تاریخچه ثبت نشده است.');

    const keys = project.keyDocuments;
    const docsCount = [keys.prdUrl, keys.agreementUrl, keys.driveFolderUrl].filter(Boolean).length;
    const ratingForm = `
      <form data-form="ratings" class="project-ratings">
        <label>فوریت${selectHtml('urgency', ratingOptions, String(project.ratings.urgency ?? ''))}</label>
        <label>ارزش امتیازی${selectHtml('value', ratingOptions, String(project.ratings.value ?? ''))}</label>
        <label>ریسک${selectHtml('risk', ratingOptions, String(project.ratings.risk ?? ''))}</label>
        <label>وابستگی${selectHtml('dependency', ratingOptions, String(project.ratings.dependency ?? ''))}</label>
        <button class="secondary-button" type="submit">ذخیرهٔ امتیازها</button>
      </form>`;

    root.innerHTML = `
      <section class="project-record-section project-summary-section">
        <div class="project-record-heading">
          <div><h3>خلاصهٔ عملیاتی</h3><p>مرحلهٔ جاری و نقطهٔ تحویل بعدی</p></div>
          <strong>${toPersianDigits(progress)}٪</strong>
        </div>
        <div class="project-record-progress"><i style="width:${Math.min(100, Math.max(0, progress))}%"></i></div>
        <div class="project-summary-grid">
          <div><small>مایلستون جاری</small><b>${escapeHtml(currentMilestone?.title || 'تعریف نشده')}</b></div>
          <div><small>ددلاین بعدی</small><b>${escapeHtml(formatJalaliHuman(nextDeadline))}</b></div>
          <div><small>اولویت محاسبه‌شده</small><b>${priority === null ? 'ناقص' : toPersianDigits(priority)}</b></div>
          <div class="priority-mini"><small>اقدام باز</small><b>${toPersianDigits(openActionCount)}</b></div>
          <div class="priority-mini"><small>جلسهٔ برنامه‌ریزی‌شده</small><b>${toPersianDigits(upcomingMeetingCount)}</b></div>
        </div>
        <button type="button" class="secondary-button project-archive-button" data-archive-project>
          ${project.recordStatus === 'archived' ? 'بازگردانی از بایگانی' : 'بایگانی پروژه'}
        </button>
      </section>

      <section class="project-record-section project-details-section">
        <div class="project-record-heading">
          <div><h3>مشخصات اصلی پروژه</h3><p>اطلاعات پایه که روی کارت و گزارش‌ها دیده می‌شود.</p></div>
        </div>
        <dl class="project-facts">
          <div><dt>مالک پروژه</dt><dd>${escapeHtml(project.owner || 'تعیین نشده')}</dd></div>
          <div><dt>مدیر فنی</dt><dd>${escapeHtml(project.technicalManager || 'تعیین نشده')}</dd></div>
          <div><dt>تاریخ ثبت</dt><dd>${escapeHtml(project.registeredAt ? formatJalaliHuman(project.registeredAt) : '—')}</dd></div>
          <div><dt>ددلاین نهایی</dt><dd>${escapeHtml(project.finalDeadline ? formatJalaliHuman(project.finalDeadline) : 'بدون ددلاین')}</dd></div>
        </dl>
        <details class="project-record-form project-details-edit">
          <summary>✎ ویرایش مشخصات</summary>
          <form data-form="project-details">
            <div class="project-record-form-grid">
              ${fieldHtml('نام پروژه', 'name', 'text', `required value="${escapeHtml(project.name)}"`)}
              <label>مشتری${selectHtml('client', [['', 'انتخاب مشتری فعال'], ...Array.from(new Set([project.client, ...context.customerNames()].filter(Boolean))).map((n): [string, string] => [n, n])], project.client, 'required')}</label>
              ${fieldHtml('کد یکتا', 'code', 'text', `required maxlength="60" value="${escapeHtml(project.code || project.id)}"`)}
              ${fieldHtml('بخش', 'department', 'text', `value="${escapeHtml(project.department || project.team || '')}"`)}
              ${fieldHtml('مالک پروژه', 'owner', 'text', `value="${escapeHtml(project.owner || '')}"`)}
              ${fieldHtml('مدیر فنی', 'technicalManager', 'text', `value="${escapeHtml(project.technicalManager || '')}"`)}
              <label>مرحلهٔ پورتفوی${selectHtml(
                'stage',
                [
                  ['prd', 'PRD'],
                  ['pricing', 'قیمت‌دهی'],
                  ['order', 'ثبت سفارش'],
                  ['in-progress', 'در حال توسعه'],
                  ['handover', 'در حال تحویل'],
                  ['support', 'پشتیبانی'],
                  ['paused', 'متوقف'],
                  ['awaiting-payment', 'در انتظار تسویه'],
                  ['completed', 'انجام‌شده'],
                ],
                project.stage,
              )}</label>
              ${jalaliFieldHtml('تاریخ ثبت (شمسی)', 'registeredAt', project.registeredAt)}
              ${jalaliFieldHtml('ددلاین نهایی (شمسی)', 'finalDeadline', project.finalDeadline, 'data-after="registeredAt"')}
              <div class="project-form-wide picker-field"><span class="picker-field-label">برچسب‌ها</span><div class="project-details-labels"></div></div>
              ${textareaHtml('یادداشت', 'notes')}
            </div>
            <button type="submit" class="primary-button">ذخیرهٔ مشخصات</button>
          </form>
        </details>
      </section>

      ${sectionShell(
        project.phases.length,
        'فازهای تحویل',
        `${phaseRows}${formShell(
          'افزودن فاز',
          `${fieldHtml('عنوان فاز', 'title', 'text', 'required')}${textareaHtml('شرح', 'description')}<label>وضعیت${selectHtml('status', [['planned', 'برنامه‌ریزی'], ['active', 'در حال اجرا'], ['completed', 'تکمیل‌شده']])}</label>`,
          'افزودن فاز',
          'phase',
        )}`,
      )}

      ${sectionShell(
        project.milestoneDetails.length,
        'مایلستون‌های تحویل',
        `${milestoneRows}${formShell(
          'افزودن مایلستون',
          `${fieldHtml('عنوان', 'title', 'text', 'required')}${textareaHtml('شرح / خروجی', 'output')}<div class="project-record-form-grid">${jalaliFieldHtml('ددلاین مشتری (شمسی)', 'customerDeadline')}${jalaliFieldHtml('ددلاین برنامه‌نویس (شمسی)', 'developerDeadline')}${jalaliFieldHtml('تاریخ تحویل واقعی (شمسی)', 'actualDeliveryDate')}<label>وضعیت${selectHtml('status', [['planned', 'برنامه‌ریزی'], ['in-progress', 'در حال انجام'], ['delivered', 'تحویل شده']])}</label></div>${textareaHtml('توضیح', 'note')}`,
          'افزودن مایلستون',
          'milestone',
        )}`,
      )}

      ${sectionShell(
        docsCount,
        'اسناد کلیدی (فقط لینک)',
        `<form data-form="documents" class="project-record-form project-document-form">
          <div class="project-record-form-grid">
            ${fieldHtml('لینک PRD', 'prdUrl', 'url', 'placeholder="https://drive.google.com/..."')}
            ${fieldHtml('لینک توافق‌نامه', 'agreementUrl', 'url', 'placeholder="https://drive.google.com/..."')}
            ${fieldHtml('پوشهٔ پروژه در Drive', 'driveFolderUrl', 'url', 'placeholder="https://drive.google.com/..."')}
            <label>وضعیت PRD${selectHtml('prdStatus', [['undefined', 'تعریف نشده'], ['drafting', 'در حال نگارش'], ['awaiting-approval', 'در انتظار تأیید'], ['approved', 'تأیید شده']], keys.prdStatus)}</label>
            <label>وضعیت توافق‌نامه${selectHtml('agreementStatus', [['none', 'ندارد'], ['sent', 'ارسال شده'], ['signed', 'امضا شده']], keys.agreementStatus)}</label>
          </div>
          <button class="secondary-button" type="submit">ذخیرهٔ لینک‌های کلیدی</button>
        </form>`,
      )}

      ${sectionShell(
        project.assets.length,
        'دارایی‌ها و مستندات لینک‌شده',
        `${assetRows}${formShell(
          'افزودن دارایی لینک‌شده',
          `${fieldHtml('عنوان', 'title', 'text', 'required')}${fieldHtml('لینک', 'url', 'url', 'required placeholder="https://..."')}<label>نوع${selectHtml('kind', [['document', 'سند'], ['drive-file', 'فایل Drive'], ['website', 'سایت'], ['design', 'طرح'], ['other', 'دیگر']])}</label>${textareaHtml('توضیح', 'description')}`,
          'افزودن لینک',
          'asset',
        )}`,
      )}

      ${sectionShell(
        project.addresses.length,
        'نشانی‌های پروژه',
        `${addressRows}${formShell(
          'افزودن نشانی',
          `${fieldHtml('عنوان', 'title', 'text', 'required placeholder="سایت اصلی، پنل، API..."')}${fieldHtml('URL', 'url', 'url', 'required placeholder="https://..."')}${fieldHtml('شناسهٔ اعتبارنامهٔ مرتبط (اختیاری)', 'credentialId', 'text')}${textareaHtml('توضیح', 'note')}`,
          'افزودن نشانی',
          'address',
        )}<p class="project-record-help">این بخش فقط نشانی غیرمحرمانه را نگه می‌دارد؛ نام کاربری و رمز عبور وارد نکنید.</p>`,
      )}

      ${sectionShell(
        project.actions.length,
        'اقدام‌های پروژه',
        `${actionRows}${formShell(
          'ثبت اقدام',
          `${fieldHtml('عنوان', 'title', 'text', 'required')}${fieldHtml('مسئول', 'assigneeId', 'text', 'placeholder="نام همکار مسئول"')}${fieldHtml('منشأ', 'origin', 'text', 'placeholder="پروژه، جلسه یا پیگیری"')}<div class="project-record-form-grid">${jalaliFieldHtml('ددلاین (شمسی)', 'deadline')}<label>وضعیت${selectHtml('status', [['open', 'باز'], ['in-progress', 'در حال انجام'], ['done', 'انجام‌شده'], ['cancelled', 'لغوشده']])}</label></div>${textareaHtml('توضیح', 'description')}`,
          'ثبت اقدام',
          'action',
        )}`,
      )}

      ${sectionShell(
        project.meetings.length,
        'جلسات پروژه',
        `${meetingRows}${formShell(
          'ثبت جلسه',
          `${fieldHtml('عنوان', 'title', 'text', 'required')}<div class="project-record-form-grid">${jalaliFieldHtml('تاریخ جلسه (شمسی)', 'meetingDate', '', 'required')}${fieldHtml('ساعت جلسه', 'meetingTime', 'time', 'value="10:00"')}</div>${fieldHtml('لینک جلسه آنلاین', 'onlineUrl', 'url', 'required placeholder="https://..."')}${fieldHtml('حاضرین', 'attendees', 'text', 'placeholder="نام‌ها را با ویرگول جدا کنید"')}<label>وضعیت${selectHtml('status', [['scheduled', 'برنامه‌ریزی‌شده'], ['held', 'برگزارشده'], ['not-held', 'برگزارنشده'], ['cancelled', 'لغوشده']])}</label>${textareaHtml('نتیجه / خلاصه جلسه', 'outcome')}${fieldHtml('لینک صورت‌جلسه در Drive', 'minutesUrl', 'url', 'placeholder="https://drive.google.com/..."')}${textareaHtml('علت برگزارنشدن', 'notHeldReason')}`,
          'ثبت جلسه',
          'meeting',
        )}`,
      )}

      ${sectionShell(
        project.history.length,
        'تاریخچهٔ پروژه',
        `${historyRows}${formShell(
          'ثبت رویداد',
          `${fieldHtml('عنوان رویداد', 'title', 'text', 'required')}${textareaHtml('شرح', 'description')}`,
          'ثبت رویداد',
          'history',
        )}`,
      )}

      ${sectionShell(
        0,
        'امتیاز اولویت (بدون مبلغ مالی)',
        `<p class="project-record-help">امتیاز پس از تکمیل هر چهار ورودی محاسبه می‌شود: ۳×فوریت + ۲×ارزش امتیازی + ۲×ریسک + وابستگی.</p>${ratingForm}`,
      )}

      <section class="project-record-section">
        <div class="project-record-heading">
          <div><h3>لوگوی پروژه</h3><p>نشانی تصویر؛ فایل در سامانه بارگذاری نمی‌شود.</p></div>
        </div>
        <form data-form="logo" class="project-document-form">
          ${fieldHtml('URL لوگو', 'logoUrl', 'url', `placeholder="https://..." value="${escapeHtml(project.logoUrl || '')}"`)}
          <button class="secondary-button" type="submit">ذخیرهٔ URL لوگو</button>
        </form>
      </section>
    `;

    const sections = Array.from(root.querySelectorAll<HTMLElement>(':scope > .project-record-section'));
    const summary = sections.shift();
    const tabDefinitions = [
      { id: 'overview', label: 'نمای کلی', match: ['مشخصات اصلی پروژه', 'فازهای تحویل', 'امتیاز اولویت', 'لوگوی پروژه'] },
      { id: 'milestones', label: 'مایلستون‌ها', match: ['مایلستون‌های تحویل'] },
      { id: 'actions', label: 'اقدام‌ها', match: ['اقدام‌های پروژه'] },
      { id: 'meetings', label: 'جلسات', match: ['جلسات پروژه'] },
      { id: 'resources', label: 'اسناد و لینک‌ها', match: ['اسناد کلیدی', 'دارایی‌ها و مستندات', 'نشانی‌های پروژه'] },
      { id: 'history', label: 'تاریخچه', match: ['تاریخچهٔ پروژه'] },
    ];
    const activeTab = projectTabMemory.get(project.id) || 'overview';
    const nav = document.createElement('nav');
    nav.className = 'project-profile-tabs';
    nav.setAttribute('aria-label', 'بخش‌های پروفایل پروژه');
    nav.innerHTML = tabDefinitions
      .map((tab) => {
        const count =
          tab.id === 'milestones'
            ? project.milestoneDetails.length
            : tab.id === 'actions'
              ? openActionCount
              : tab.id === 'meetings'
                ? upcomingMeetingCount
                : null;
        const priorityClass = tab.id === 'actions' || tab.id === 'meetings' ? 'is-priority' : '';
        return `<button type="button" role="tab" class="${priorityClass}" aria-selected="${tab.id === activeTab}" data-profile-tab="${tab.id}">${escapeHtml(tab.label)}${count === null ? '' : `<span class="tab-count">${toPersianDigits(count)}</span>`}</button>`;
      })
      .join('');
    root.append(nav);

    for (const tab of tabDefinitions) {
      const panel = document.createElement('div');
      panel.className = 'project-profile-panel';
      panel.dataset.profilePanel = tab.id;
      panel.hidden = tab.id !== activeTab;
      if (tab.id === 'overview' && summary) panel.append(summary);
      for (const section of sections) {
        const heading =
          section.querySelector('h3')?.textContent ||
          section.querySelector('details > summary')?.textContent ||
          '';
        if (tab.match.some((match) => heading.includes(match))) panel.append(section);
      }
      root.append(panel);
    }

    const documentForm = root.querySelector<HTMLFormElement>('[data-form="documents"]');
    if (documentForm) {
      for (const [name, value] of Object.entries(keys)) {
        const input = documentForm.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
        if (input) input.value = String(value || '');
      }
    }
    const notesInput = root.querySelector<HTMLTextAreaElement>(
      '[data-form="project-details"] [name="notes"]',
    );
    if (notesInput) notesInput.value = project.notes || project.desc || '';
    const labelsHost = root.querySelector<HTMLElement>('.project-details-labels');
    if (labelsHost) createLabelPicker(labelsHost, { name: 'labels', labels: context.labels, value: project.labels });
  }

  root.addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement | null;
    if (!form || form.tagName !== 'FORM') return;
    event.preventDefault();
    const formData = new FormData(form);
    const val = (key: string): string => String(formData.get(key) ?? '').trim();
    const formKind = form.dataset.form || '';
    const fail = (field: string, message: string): void => setFieldError(form, field, message);

    if (formKind === 'ratings') {
      const parseNum = (k: string): number | null => {
        const n = Number(val(k));
        return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
      };
      project.ratings = {
        urgency: parseNum('urgency'),
        value: parseNum('value'),
        risk: parseNum('risk'),
        dependency: parseNum('dependency'),
      };
      log('امتیازهای اولویت به‌روزرسانی شد', 'ورودی‌های امتیاز اولویت ثبت شدند.');
    } else if (formKind === 'project-details') {
      const nextCode = val('code');
      const duplicate = context
        .allProjects()
        .some((item) => item.id !== project.id && (item.code || item.id).toLowerCase() === nextCode.toLowerCase());
      if (duplicate) return fail('code', 'این کد پروژه قبلاً برای پروژهٔ دیگری ثبت شده است.');
      const clientName = val('client');
      if (!clientName) return fail('client', 'مشتری را انتخاب کنید.');
      if (!context.isActiveCustomer(clientName)) {
        return fail('client', 'مشتری فعال را از فهرست انتخاب کنید.');
      }
      const regInput = val('registeredAt');
      const dueInput = val('finalDeadline');
      const regIso = regInput ? jalaliStringToIso(regInput) : '';
      const dueIso = dueInput ? jalaliStringToIso(dueInput) : '';
      if (regInput && !regIso) return fail('registeredAt', 'تاریخ شمسی معتبر نیست (مثلاً ۱۴۰۵/۰۹/۰۵).');
      if (dueInput && !dueIso) return fail('finalDeadline', 'تاریخ شمسی معتبر نیست.');

      const previousCode = project.code || project.id;
      const stage = (val('stage') || 'in-progress') as ProjectStage;
      project.code = nextCode;
      project.name = sanitizePlainText(val('name'), 160);
      project.initials = project.name.slice(0, 1);
      project.client = clientName;
      project.customerId = context.customerIdFor(clientName);
      project.team = sanitizePlainText(val('department') || 'داخلی', 80);
      project.department = project.team;
      project.owner = sanitizePlainText(val('owner'), 100);
      project.technicalManager = sanitizePlainText(val('technicalManager'), 100);
      project.stage = stage;
      project.status = stageToStatus(stage);
      project.registeredAt = regIso;
      project.finalDeadline = dueIso;
      project.labels = formData
        .getAll('labels')
        .map((label) => sanitizePlainText(label, 50))
        .filter(Boolean);
      project.notes = sanitizePlainText(val('notes'), 2000);
      project.desc = project.notes;
      log('مشخصات پروژه به‌روزرسانی شد', 'اطلاعات اصلی پروژه ویرایش شد.');
      if (previousCode !== nextCode) {
        log('کد پروژه تغییر کرد', `کد قبلی: ${previousCode} · کد جدید: ${nextCode}`);
      }
    } else if (formKind === 'documents') {
      const prdUrl = val('prdUrl');
      const agreementUrl = val('agreementUrl');
      const driveFolderUrl = val('driveFolderUrl');
      for (const link of [prdUrl, agreementUrl, driveFolderUrl]) {
        if (link && !sanitizeHttpUrl(link)) {
          return fail(link === prdUrl ? 'prdUrl' : link === agreementUrl ? 'agreementUrl' : 'driveFolderUrl', 'نشانی معتبر با http:// یا https:// وارد کنید.');
        }
      }
      project.keyDocuments = {
        prdUrl: sanitizeHttpUrl(prdUrl),
        prdStatus: (val('prdStatus') || 'undefined') as ProjectDocumentStatus,
        agreementUrl: sanitizeHttpUrl(agreementUrl),
        agreementStatus: (val('agreementStatus') || 'none') as AgreementStatus,
        driveFolderUrl: sanitizeHttpUrl(driveFolderUrl),
      };
      log('اسناد کلیدی پروژه به‌روزرسانی شد', 'وضعیت و لینک اسناد کلیدی ذخیره شد.');
    } else if (formKind === 'logo') {
      const logoUrl = val('logoUrl');
      if (logoUrl && !sanitizeHttpUrl(logoUrl)) {
        return fail('logoUrl', 'نشانی معتبر با http:// یا https:// وارد کنید.');
      }
      project.logoUrl = sanitizeHttpUrl(logoUrl);
      log('لوگوی پروژه به‌روزرسانی شد', 'نشانی لوگوی پروژه تغییر کرد.');
    } else {
      const detail = form.closest('details');
      const title = sanitizePlainText(val('title'), 160);
      if (!title) return fail('title', '«عنوان» را وارد کنید.');

      if (formKind === 'phase') {
        project.phases.push({
          id: createProjectId(),
          title,
          description: sanitizePlainText(val('description'), 1000),
          status: (val('status') || 'planned') as 'planned' | 'active' | 'completed',
          order: project.phases.length,
        });
        log('فاز تحویل اضافه شد', title);
      } else if (formKind === 'milestone') {
        const cIn = val('customerDeadline');
        const dIn = val('developerDeadline');
        const aIn = val('actualDeliveryDate');
        const customerDeadline = cIn ? jalaliStringToIso(cIn) : '';
        const developerDeadline = dIn ? jalaliStringToIso(dIn) : '';
        const actualDeliveryDate = aIn ? jalaliStringToIso(aIn) : '';
        if (cIn && !customerDeadline) return fail('customerDeadline', 'تاریخ شمسی معتبر نیست.');
        if (dIn && !developerDeadline) return fail('developerDeadline', 'تاریخ شمسی معتبر نیست.');
        if (aIn && !actualDeliveryDate) return fail('actualDeliveryDate', 'تاریخ شمسی معتبر نیست.');
        project.milestoneDetails.push({
          id: createProjectId(),
          title,
          output: sanitizePlainText(val('output'), 1000),
          customerDeadline,
          developerDeadline,
          actualDeliveryDate,
          status: (val('status') || 'planned') as MilestoneStatus,
          note: sanitizePlainText(val('note'), 1000),
          order: project.milestoneDetails.length,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        });
        log('مایلستون تحویل اضافه شد', title);
      } else if (formKind === 'asset') {
        const safeUrl = sanitizeHttpUrl(val('url'));
        if (!safeUrl) return fail('url', 'نشانی معتبر با http:// یا https:// وارد کنید.');
        project.assets.push({
          id: createProjectId(),
          title,
          url: safeUrl,
          kind: (val('kind') || 'other') as AssetKind,
          createdAt: nowIso(),
          description: sanitizePlainText(val('description'), 1000),
        });
        log('دارایی لینک‌شده اضافه شد', title);
      } else if (formKind === 'address') {
        const safeUrl = sanitizeHttpUrl(val('url'));
        if (!safeUrl) return fail('url', 'نشانی معتبر با http:// یا https:// وارد کنید.');
        project.addresses.push({
          id: createProjectId(),
          title,
          url: safeUrl,
          credentialId: sanitizePlainText(val('credentialId'), 120),
          note: sanitizePlainText(val('note'), 1000),
        });
        log('نشانی پروژه اضافه شد', title);
      } else if (formKind === 'action') {
        const dlIn = val('deadline');
        const deadline = dlIn ? jalaliStringToIso(dlIn) : '';
        if (dlIn && !deadline) return fail('deadline', 'تاریخ شمسی معتبر نیست.');
        project.actions.push({
          id: createProjectId(),
          title,
          origin: sanitizePlainText(val('origin'), 160),
          assigneeId: sanitizePlainText(val('assigneeId'), 100),
          createdAt: nowIso(),
          deadline,
          completedAt: '',
          status: (val('status') || 'open') as ActionStatus,
          description: sanitizePlainText(val('description'), 1000),
        });
        log('اقدام پروژه ثبت شد', title);
      } else if (formKind === 'meeting') {
        const dateIn = val('meetingDate');
        const dateIso = jalaliStringToIso(dateIn);
        if (!dateIso) return fail('meetingDate', 'تاریخ شمسی جلسه را وارد کنید.');
        const timeIn = val('meetingTime') || '10:00';
        const onlineUrl = sanitizeHttpUrl(val('onlineUrl'));
        if (!onlineUrl) return fail('onlineUrl', 'لینک جلسهٔ آنلاین را با http:// یا https:// وارد کنید.');
        const rawMinutes = val('minutesUrl');
        const minutesUrl = rawMinutes ? sanitizeHttpUrl(rawMinutes) : '';
        if (rawMinutes && !minutesUrl) return fail('minutesUrl', 'لینک صورت‌جلسه معتبر نیست.');
        const status = (val('status') || 'scheduled') as MeetingStatus;
        if (status === 'held' && !val('outcome') && !minutesUrl) {
          return fail('outcome', 'برای جلسهٔ برگزارشده نتیجه یا لینک صورت‌جلسه را ثبت کنید.');
        }
        if (status === 'not-held' && !val('notHeldReason')) {
          return fail('notHeldReason', 'علت برگزارنشدن جلسه را ثبت کنید.');
        }
        project.meetings.push({
          id: createProjectId(),
          title,
          startsAt: `${dateIso}T${timeIn}`,
          onlineUrl,
          attendees: val('attendees')
            .split(/[،,]/)
            .map((person) => sanitizePlainText(person, 80))
            .filter(Boolean),
          status,
          outcome: sanitizePlainText(val('outcome'), 1000),
          minutesUrl,
          notHeldReason: sanitizePlainText(val('notHeldReason'), 500),
        });
        log('جلسهٔ پروژه ثبت شد', title);
      } else if (formKind === 'history') {
        log(title, val('description'), 'manual');
      }

      if (detail) detail.open = false;
      form.reset();
    }

    project.updatedAt = nowIso();
    project.progress = project.milestoneDetails.length
      ? calculateProjectProgress(project.milestoneDetails)
      : project.progress;
    context.save();
    context.refresh();
    context.open(project.id);
    context.notify('تغییرات پروژه ذخیره شد.');
  });

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
    if (!button) return;

    if (button.dataset.profileTab) {
      projectTabMemory.set(project.id, button.dataset.profileTab);
      root.querySelectorAll<HTMLButtonElement>('[data-profile-tab]').forEach((tab) => {
        tab.setAttribute('aria-selected', String(tab === button));
      });
      root.querySelectorAll<HTMLElement>('[data-profile-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.profilePanel !== button.dataset.profileTab;
      });
      return;
    }

    if (button.hasAttribute('data-archive-project')) {
      project.recordStatus = project.recordStatus === 'archived' ? 'active' : 'archived';
      log(
        project.recordStatus === 'archived' ? 'پروژه به بایگانی منتقل شد' : 'پروژه از بایگانی بازگردانی شد',
        'وضعیت رکورد پروژه تغییر کرد.',
      );
    } else if (button.dataset.milestoneStatus) {
      const milestone = project.milestoneDetails.find((m) => m.id === button.dataset.milestoneStatus);
      if (!milestone) return;
      milestone.status = milestone.status === 'delivered' ? 'in-progress' : 'delivered';
      milestone.actualDeliveryDate = milestone.status === 'delivered' ? getTodayIsoTehran() : '';
      milestone.updatedAt = nowIso();
      project.progress = calculateProjectProgress(project.milestoneDetails);
      log(milestone.status === 'delivered' ? 'مایلستون تحویل شد' : 'مایلستون دوباره باز شد', milestone.title);
    } else if (button.dataset.moveMilestone) {
      const ordered = [...project.milestoneDetails].sort((a, b) => a.order - b.order);
      const index = ordered.findIndex((m) => m.id === button.dataset.moveMilestone);
      const nextIndex = index + (button.dataset.direction === 'up' ? -1 : 1);
      if (index < 0 || nextIndex < 0 || nextIndex >= ordered.length) return;
      const curr = ordered[index];
      const next = ordered[nextIndex];
      if (!curr || !next) return;
      const tempOrder = curr.order;
      curr.order = next.order;
      next.order = tempOrder;
      log('ترتیب مایلستون‌ها تغییر کرد', curr.title);
    } else if (button.dataset.phaseStatus) {
      const phase = project.phases.find((p) => p.id === button.dataset.phaseStatus);
      if (!phase) return;
      phase.status = phase.status === 'planned' ? 'active' : phase.status === 'active' ? 'completed' : 'planned';
      log('وضعیت فاز تغییر کرد', phase.title);
    } else if (button.dataset.actionStatus) {
      const action = project.actions.find((a) => a.id === button.dataset.actionStatus);
      if (!action) return;
      action.status = action.status === 'done' ? 'open' : 'done';
      action.completedAt = action.status === 'done' ? nowIso() : '';
      log(action.status === 'done' ? 'اقدام تکمیل شد' : 'اقدام دوباره باز شد', action.title);
    } else {
      return;
    }

    project.updatedAt = nowIso();
    context.save();
    context.refresh();
    context.open(project.id);
    context.notify('تغییرات پروژه ذخیره شد.');
  });

  render();
}
