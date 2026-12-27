'use client';

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { identityKeys, refersTo } from '../access';
import { getTodayIsoTehran } from '../jalali';
import { departmentOptions, MANUAL_HEALTH_LABELS, orderStatusOptions, STAGE_LABELS, STAGE_UNKNOWN_LABEL, toOptions } from '../labels';
import type { Option } from '../labels';
import { getNextProjectCode, isHttpUrl } from '../project-domain';
import type { ProjectStage } from '../project-domain';
import type { ManualHealth, PortalProject } from '../types';
import { Combobox, MultiCombobox } from './combobox';
import { JalaliInput } from './jalali-input';
import { Field } from './primitives';
import { useWorkspace } from './workspace-context';

export interface ProjectDraft {
  name: string;
  customerId: string;
  code: string;
  stage: ProjectStage | '';
  manualHealth: ManualHealth;
  orderStatus: string;
  department: string;
  owner: string;
  technicalManager: string;
  registeredAt: string;
  finalDeadline: string;
  labels: string[];
  desc: string;
  logoUrl: string;
}

export const RATING_OPTIONS: Option[] = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: ['۱', '۲', '۳', '۴', '۵'][n - 1] as string }));

export function draftFromProject(p: PortalProject): ProjectDraft {
  return {
    name: p.name,
    customerId: p.customerId,
    code: p.code,
    stage: p.stage,
    manualHealth: p.manualHealth ?? '',
    orderStatus: p.orderStatus ?? '',
    department: p.department || p.team,
    owner: p.owner,
    technicalManager: p.technicalManager,
    registeredAt: p.registeredAt,
    finalDeadline: p.finalDeadline,
    labels: p.labels,
    desc: p.desc,
    logoUrl: p.logoUrl,
  };
}

export function useMemberOptions(extra: string[] = []): Option[] {
  const { workspace } = useWorkspace();
  const extraKey = extra.join('|');
  return useMemo(() => {
    const opts: Option[] = workspace.members.filter((m) => m.active).map((m) => ({ value: m.id, label: m.name }));
    for (const v of extraKey.split('|')) {
      if (v && !opts.some((o) => o.value === v)) opts.push({ value: v, label: v });
    }
    return opts;
  }, [workspace.members, extraKey]);
}

/** فرم مشترک ساخت/ویرایش پروژه با خطای درون‌خطی. */
export function useProjectForm(initial: ProjectDraft, currentId?: string) {
  const { workspace, user, can } = useWorkspace();
  const isAdmin = can('projects.edit_all');
  const [draft, setDraft] = useState<ProjectDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof ProjectDraft>(k: K, v: ProjectDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };
  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = 'نام پروژه الزامی است.';
    if (!draft.customerId) e.customerId = 'مشتری را انتخاب کنید.';
    else if (workspace.customers.find((c) => c.id === draft.customerId)?.status === 'archived' && !currentId) e.customerId = 'این مشتری بایگانی شده است.';
    if (!draft.code.trim()) e.code = 'کد پروژه الزامی است.';
    else if (workspace.projects.some((p) => p.code === draft.code.trim() && p.id !== currentId)) e.code = 'این کد قبلاً استفاده شده است.';
    if (draft.finalDeadline && draft.registeredAt && draft.finalDeadline < draft.registeredAt) e.finalDeadline = 'ددلاین نهایی نمی‌تواند قبل از تاریخ ثبت باشد.';
    if (draft.logoUrl && !isHttpUrl(draft.logoUrl)) e.logoUrl = 'فقط نشانی http یا https.';
    if (!isAdmin) {
      const keys = identityKeys(user, workspace.members);
      if (!refersTo(draft.owner, keys) && !refersTo(draft.technicalManager, keys)) e.owner = 'خودتان باید مالک یا مدیر فنی پروژه باشید.';
    }
    setErrors(e);
    const first = Object.keys(e).find((k) => e[k]);
    if (first) document.getElementById(`pf-${first}`)?.focus();
    return !first;
  };
  return { draft, set, errors, validate, setDraft };
}

export function newProjectDraft(codePrefix: string, codes: string[], meId: string): ProjectDraft {
  return {
    name: '',
    customerId: '',
    code: getNextProjectCode(codes, codePrefix),
    stage: 'prd',
    manualHealth: '',
    orderStatus: '',
    department: 'برنامه‌نویسی',
    owner: meId,
    technicalManager: '',
    registeredAt: getTodayIsoTehran(),
    finalDeadline: '',
    labels: [],
    desc: '',
    logoUrl: '',
  };
}

export function ProjectFields({ form, compact = false, disabled = false }: { form: ReturnType<typeof useProjectForm>; compact?: boolean; disabled?: boolean }) {
  const { workspace } = useWorkspace();
  const { draft, set, errors } = form;
  const members = useMemberOptions([draft.owner, draft.technicalManager]);
  const customers: Option[] = workspace.customers
    .filter((c) => c.status === 'active' || c.id === draft.customerId)
    .map((c) => ({ value: c.id, label: c.status === 'archived' ? `${c.name} (بایگانی)` : c.name }));
  const labelOpts: Option[] = workspace.labels.map((l) => ({ value: l.name, label: l.name }));
  const grid = (children: ReactNode) => <div className={compact ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'}>{children}</div>;
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4">
      {grid(
        <>
          <Field label="نام پروژه *" htmlFor="pf-name" error={errors.name} className="sm:col-span-2 xl:col-span-1">
            <input id="pf-name" className="field" value={draft.name} aria-invalid={Boolean(errors.name) || undefined} onChange={(e) => set('name', e.target.value)} placeholder="مثلاً طراحی وب‌سایت جدید" />
          </Field>
          <Field label="مشتری *" htmlFor="pf-customerId" error={errors.customerId} hint={customers.length ? undefined : 'ابتدا در صفحهٔ مشتری‌ها یک مشتری ثبت کنید.'}>
            <Combobox id="pf-customerId" label="مشتری" value={draft.customerId} options={customers} onChange={(v) => set('customerId', v)} invalid={Boolean(errors.customerId)} disabled={disabled} />
          </Field>
          <Field label="کد پروژه *" htmlFor="pf-code" error={errors.code}>
            <input id="pf-code" dir="ltr" className="field text-right" value={draft.code} aria-invalid={Boolean(errors.code) || undefined} onChange={(e) => set('code', e.target.value.toUpperCase())} />
          </Field>
          <Field label="مرحله" htmlFor="pf-stage">
            <Combobox id="pf-stage" label="مرحله" placeholder={STAGE_UNKNOWN_LABEL} clearable value={draft.stage} options={toOptions(STAGE_LABELS)} onChange={(v) => set('stage', v as ProjectStage | '')} disabled={disabled} />
          </Field>
          <Field label="سلامت دستی" htmlFor="pf-manualHealth" hint="خالی یعنی محاسبهٔ خودکار از ددلاین‌ها و اقدام‌ها.">
            <Combobox id="pf-manualHealth" label="سلامت دستی" placeholder="خودکار (محاسبه‌شده)" clearable value={draft.manualHealth} options={toOptions(MANUAL_HEALTH_LABELS)} onChange={(v) => set('manualHealth', v as ManualHealth)} disabled={disabled} />
          </Field>
          <Field label="وضعیت سفارش (تراز)" htmlFor="pf-orderStatus" hint="از فهرست انتخاب کنید یا متن دلخواه بنویسید.">
            <Combobox id="pf-orderStatus" label="وضعیت سفارش (تراز)" placeholder="ثبت نشده" clearable allowCustom value={draft.orderStatus} options={orderStatusOptions(draft.orderStatus)} onChange={(v) => set('orderStatus', v.slice(0, 120))} disabled={disabled} />
          </Field>
          <Field label="بخش" htmlFor="pf-department">
            <Combobox id="pf-department" label="بخش" value={draft.department} options={departmentOptions(draft.department)} onChange={(v) => set('department', v)} disabled={disabled} />
          </Field>
          <Field label="مالک پروژه" htmlFor="pf-owner" error={errors.owner} hint={members.length ? undefined : 'اعضای تیم را در تنظیمات تعریف کنید.'}>
            <Combobox id="pf-owner" label="مالک پروژه" value={draft.owner} options={members} onChange={(v) => set('owner', v)} invalid={Boolean(errors.owner)} clearable disabled={disabled} />
          </Field>
          <Field label="مدیر فنی" htmlFor="pf-technicalManager">
            <Combobox id="pf-technicalManager" label="مدیر فنی" value={draft.technicalManager} options={members} onChange={(v) => set('technicalManager', v)} clearable disabled={disabled} />
          </Field>
          <Field label="تاریخ ثبت" htmlFor="pf-registeredAt">
            <JalaliInput id="pf-registeredAt" label="تاریخ ثبت" value={draft.registeredAt} onChange={(v) => set('registeredAt', v)} disabled={disabled} />
          </Field>
          <Field label="ددلاین نهایی" htmlFor="pf-finalDeadline" error={errors.finalDeadline}>
            <JalaliInput id="pf-finalDeadline" label="ددلاین نهایی" value={draft.finalDeadline} onChange={(v) => set('finalDeadline', v)} invalid={Boolean(errors.finalDeadline)} disabled={disabled} />
          </Field>
        </>,
      )}
      <Field label="برچسب‌ها">
        <MultiCombobox label="برچسب‌ها" values={draft.labels} options={labelOpts} onChange={(v) => set('labels', v)} placeholder={labelOpts.length ? 'افزودن برچسب…' : 'برچسبی تعریف نشده'} />
      </Field>
      {!compact ? (
        <Field label="نشانی لوگو" htmlFor="pf-logoUrl" error={errors.logoUrl}>
          <input id="pf-logoUrl" dir="ltr" className="field" value={draft.logoUrl} aria-invalid={Boolean(errors.logoUrl) || undefined} onChange={(e) => set('logoUrl', e.target.value)} placeholder="https://…" />
        </Field>
      ) : null}
      <Field label="توضیح" htmlFor="pf-desc">
        <textarea id="pf-desc" className="field min-h-24" value={draft.desc} onChange={(e) => set('desc', e.target.value)} />
      </Field>
    </fieldset>
  );
}

export function applyDraft(p: PortalProject, d: ProjectDraft, customerName: string): PortalProject {
  return {
    ...p,
    name: d.name.trim(),
    customerId: d.customerId,
    client: customerName,
    code: d.code.trim(),
    stage: d.stage,
    manualHealth: d.manualHealth,
    orderStatus: d.orderStatus.trim(),
    team: d.department,
    department: d.department,
    owner: d.owner,
    technicalManager: d.technicalManager,
    registeredAt: d.registeredAt,
    finalDeadline: d.finalDeadline,
    labels: d.labels,
    desc: d.desc,
    notes: d.desc,
    logoUrl: d.logoUrl.trim(),
    initials: d.name.trim().slice(0, 1),
    updatedAt: new Date().toISOString(),
  };
}
