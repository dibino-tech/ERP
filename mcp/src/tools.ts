import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { randomBytes } from 'node:crypto';
import type { Erp } from './erp-client.js';
import { fail, ok, page, todayTehran } from './results.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Shape = Record<string, z.ZodType>;

const limit = z.number().int().min(1).max(100).optional().describe('Max items (default 30)');
const offset = z.number().int().min(0).optional().describe('Skip N items');
const date = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(what + ' (YYYY-MM-DD, Gregorian)');
const rid = (p: string) => p + '-' + randomBytes(6).toString('hex');
const clean = <T extends Record<string, unknown>>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const match = (q: string | undefined, ...vals: unknown[]) =>
  !q || vals.some((v) => typeof v === 'string' && v.toLowerCase().includes(q.toLowerCase()));

const ACTION_STATUS = z.enum(['open', 'in-progress', 'done', 'cancelled']);
const MILESTONE_STATUS = z.enum(['planned', 'in-progress', 'delivered', 'delayed']);
const PROJECT_STATUS = z.enum(['progress', 'attention', 'planning', 'done', 'paused']);
const STAGE = z.enum(['prd', 'pricing', 'order', 'in-progress', 'handover', 'support', 'paused', 'awaiting-payment', 'completed']);

export function registerTools(server: McpServer, erp: Erp): void {
  const def = (name: string, description: string, inputSchema: Shape, handler: (a: any) => Promise<unknown>) =>
    server.registerTool(name, { description, inputSchema }, async (args: any): Promise<CallToolResult> => {
      try {
        return ok(await handler(args));
      } catch (e) {
        return fail(e);
      }
    });
  const items = async (path: string, query?: Record<string, string | undefined>): Promise<any[]> => (await erp.get(path, query)).items ?? [];
  const projects = () => items('/api/projects');
  const getProject = async (id: string): Promise<any> => {
    const p = (await projects()).find((x) => x.id === id || x.code === id);
    if (!p) throw new Error('Project not found: ' + id);
    return p;
  };

  /** Manual list position (field order, 0-based); same order the projects page shows in "manual" sort. */
  const byManualOrder = (list: any[]) =>
    [...list].sort((a, b) => ((Number.isInteger(a.order) ? a.order : Infinity) - (Number.isInteger(b.order) ? b.order : Infinity)) || String(a.id).localeCompare(String(b.id)));

  const projectSummary = (p: any) => ({
    id: p.id, code: p.code, name: p.name, order: p.order, client: p.client, customerId: p.customerId, owner: p.owner,
    technicalManager: p.technicalManager, stage: p.stage, status: p.status, health: p.manualHealth || undefined,
    progress: p.progress, finalDeadline: p.finalDeadline, record: p.recordStatus,
    openActions: (p.actions ?? []).filter((a: any) => a.status === 'open' || a.status === 'in-progress').length,
    milestones: (p.milestoneDetails ?? []).length,
  });

  /* ---------------- identity & overview ---------------- */
  def('me', 'Current ERP user (role, memberId). Use to verify auth.', {}, async () => (await erp.get('/api/auth/me')));
  def('dashboard', 'Computed dashboard (KPIs, attention items). view=mine for personal view (non-admins always get it).', {
    view: z.enum(['all', 'mine']).optional(),
    stage: z.string().optional(), health: z.string().optional(), owner: z.string().optional(), department: z.string().optional(), customerId: z.string().optional(),
  }, async (a) => erp.get('/api/dashboard', clean({ view: a.view === 'mine' ? 'mine' : undefined, stage: a.stage, health: a.health, owner: a.owner, department: a.department, customerId: a.customerId })));

  /* ---------------- projects ---------------- */
  def('projects_list', 'List projects (compact summary) in manual order (field order, 0-based position). Archived hidden unless includeArchived. Filter by text q (code/name/client), stage, status, owner (member id).', {
    q: z.string().optional(), stage: STAGE.optional(), status: PROJECT_STATUS.optional(), owner: z.string().optional(),
    customerId: z.string().optional(), includeArchived: z.boolean().optional(), limit, offset,
  }, async (a) => {
    const list = (await projects())
      .filter((p) => (a.includeArchived || p.recordStatus !== 'archived')
        && match(a.q, p.code, p.name, p.client) && (!a.stage || p.stage === a.stage) && (!a.status || p.status === a.status)
        && (!a.owner || p.owner === a.owner || p.technicalManager === a.owner) && (!a.customerId || p.customerId === a.customerId))
      .map(projectSummary);
    return page(byManualOrder(list), a.limit, a.offset);
  });
  def('project_get', 'Full project by id or code: milestones, actions, meetings, phases, links, last 10 history events.', { id: z.string() }, async (a) => {
    const p = await getProject(a.id);
    const { history, logoUrl: _l, ...rest } = p;
    return { ...rest, history: (history ?? []).slice(-10) };
  });
  def('project_create', 'Create a project. code must be unique. owner/technicalManager are member ids.', {
    name: z.string(), code: z.string().optional(), client: z.string().optional(), customerId: z.string().optional(),
    owner: z.string().optional(), technicalManager: z.string().optional(), department: z.string().optional(), team: z.string().optional(),
    stage: STAGE.optional(), status: PROJECT_STATUS.optional(), registeredAt: date('Registered').optional(), finalDeadline: date('Final deadline').optional(),
    desc: z.string().optional(), notes: z.string().optional(), labels: z.array(z.string()).optional(),
  }, async (a) => (await erp.send('POST', '/api/projects', clean(a))).item);
  def('project_update', 'Update project fields (partial merge). Set recordStatus=archived to archive. Cannot delete projects.', {
    id: z.string(), name: z.string().optional(), code: z.string().optional(), client: z.string().optional(), customerId: z.string().optional(),
    owner: z.string().optional(), technicalManager: z.string().optional(), department: z.string().optional(), team: z.string().optional(),
    stage: STAGE.optional(), status: PROJECT_STATUS.optional(), manualHealth: z.enum(['', 'green', 'yellow', 'red']).optional(),
    orderStatus: z.string().optional(), finalDeadline: date('Final deadline').optional(), desc: z.string().optional(), notes: z.string().optional(),
    labels: z.array(z.string()).optional(), recordStatus: z.enum(['active', 'archived']).optional(),
  }, async ({ id, ...rest }) => projectSummary((await erp.send('PATCH', '/api/projects/' + encodeURIComponent(id), clean(rest))).item));

  def('projects_reorder', 'Set the manual order of projects (the same order drag-and-drop on the projects page saves). projectIds: project ids or codes in the desired order. If every project is listed, they get exactly that order. If only some are listed (e.g. active ones without archived), those projects are rearranged within the positions they currently occupy and the others stay in place. Admin only. Returns all projects in the new manual order with order values.', {
    projectIds: z.array(z.string().min(1)).min(1).describe('Project ids or codes, in the desired manual order (first = top)'),
  }, async (a) => {
    const res = await erp.send('POST', '/api/projects/reorder', { projectIds: a.projectIds });
    const list: any[] = res.items ?? [];
    return {
      revision: res.revision,
      total: list.length,
      items: list.map((p: any) => ({ order: p.order, id: p.id, code: p.code, name: p.name, record: p.recordStatus })),
    };
  });

  /* ---------------- actions (اقدامات) ---------------- */
  def('actions_list', 'Actions across all projects (or one). status=pending means open+in-progress. overdue=true: pending with deadline before today. assigneeId is a member id.', {
    projectId: z.string().optional(), assigneeId: z.string().optional(),
    status: z.enum(['open', 'in-progress', 'done', 'cancelled', 'pending']).optional(), overdue: z.boolean().optional(),
    q: z.string().optional(), limit, offset,
  }, async (a) => {
    const today = todayTehran();
    const rows: any[] = [];
    for (const p of await projects()) {
      if (a.projectId && p.id !== a.projectId && p.code !== a.projectId) continue;
      for (const x of p.actions ?? []) rows.push({ ...x, projectId: p.id, projectCode: p.code, projectName: p.name });
    }
    const pending = (s: string) => s === 'open' || s === 'in-progress';
    const list = rows
      .filter((x) => (!a.assigneeId || x.assigneeId === a.assigneeId)
        && (!a.status || (a.status === 'pending' ? pending(x.status) : x.status === a.status))
        && (!a.overdue || (pending(x.status) && x.deadline && x.deadline < today)) && match(a.q, x.title, x.description))
      .sort((x, y) => (x.deadline || '9999').localeCompare(y.deadline || '9999'));
    return page(list.map(({ description, ...x }) => ({ ...x, description: description ? description.slice(0, 200) : undefined })), a.limit, a.offset);
  });
  def('action_get', 'One action with full description.', { projectId: z.string(), actionId: z.string() },
    async (a) => (await erp.get('/api/projects/' + encodeURIComponent(a.projectId) + '/actions/' + encodeURIComponent(a.actionId))).item);
  def('action_create', 'Create an action (اقدام) in a project. assigneeId = member id (see members_list). origin = free text (e.g. meeting it came from).', {
    projectId: z.string(), title: z.string(), assigneeId: z.string().optional(), deadline: date('Deadline').optional(),
    origin: z.string().optional(), description: z.string().optional(), status: ACTION_STATUS.optional(),
  }, async ({ projectId, ...body }) => (await erp.send('POST', '/api/projects/' + encodeURIComponent(projectId) + '/actions', clean(body))).item);
  def('action_update', 'Update an action (partial). Setting status=done auto-fills completedAt with today (Tehran); reopening clears it.', {
    projectId: z.string(), actionId: z.string(), title: z.string().optional(), assigneeId: z.string().optional(), deadline: date('Deadline').optional(),
    origin: z.string().optional(), description: z.string().optional(), status: ACTION_STATUS.optional(), completedAt: date('Completed').optional(),
  }, async ({ projectId, actionId, ...rest }) => {
    const body: Record<string, unknown> = clean(rest);
    if (rest.status === 'done' && !rest.completedAt) body.completedAt = todayTehran();
    if (rest.status && rest.status !== 'done' && rest.completedAt === undefined) body.completedAt = '';
    return (await erp.send('PATCH', '/api/projects/' + encodeURIComponent(projectId) + '/actions/' + encodeURIComponent(actionId), body)).item;
  });
  def('action_delete', 'Delete an action.', { projectId: z.string(), actionId: z.string() },
    async (a) => (await erp.send('DELETE', '/api/projects/' + encodeURIComponent(a.projectId) + '/actions/' + encodeURIComponent(a.actionId))).item);

  /* ---------------- milestones (stored inside the project) ---------------- */
  def('milestones_list', 'Milestones across projects (or one), sorted by customer deadline. status filter optional. late=true: not delivered and past customerDeadline.', {
    projectId: z.string().optional(), status: MILESTONE_STATUS.optional(), late: z.boolean().optional(), limit, offset,
  }, async (a) => {
    const today = todayTehran();
    const rows: any[] = [];
    for (const p of await projects()) {
      if (a.projectId && p.id !== a.projectId && p.code !== a.projectId) continue;
      for (const m of p.milestoneDetails ?? []) rows.push({ ...m, projectId: p.id, projectCode: p.code, projectName: p.name });
    }
    const list = rows.filter((m) => (!a.status || m.status === a.status)
      && (!a.late || (m.status !== 'delivered' && m.customerDeadline && m.customerDeadline < today)))
      .sort((x, y) => (x.customerDeadline || '9999').localeCompare(y.customerDeadline || '9999'));
    return page(list, a.limit, a.offset);
  });
  const patchMilestones = async (projectId: string, fn: (list: any[]) => any) => {
    const p = await getProject(projectId);
    const list: any[] = structuredClone(p.milestoneDetails ?? []);
    const result = fn(list);
    const saved = (await erp.send('PATCH', '/api/projects/' + encodeURIComponent(p.id), { milestoneDetails: list })).item;
    return { milestone: result, projectProgress: saved.progress, milestones: saved.milestoneDetails.length };
  };
  const msFields = {
    title: z.string().optional(), output: z.string().optional().describe('Deliverable description'),
    customerDeadline: date('Customer deadline').optional(), developerDeadline: date('Internal deadline').optional(),
    actualDeliveryDate: date('Actual delivery').optional(), status: MILESTONE_STATUS.optional(), note: z.string().optional(),
  };
  def('milestone_create', 'Add a milestone to a project (appended last). Project progress is derived from delivered milestones.', {
    projectId: z.string(), ...msFields, title: z.string(),
  }, async ({ projectId, ...f }) => patchMilestones(projectId, (list) => {
    const m = { id: rid('ms'), output: '', customerDeadline: '', developerDeadline: '', actualDeliveryDate: '', status: 'planned', note: '', ...clean(f), order: list.length, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    list.push(m);
    return m;
  }));
  def('milestone_update', 'Update a milestone (partial). status=delivered auto-fills actualDeliveryDate with today if empty.', {
    projectId: z.string(), milestoneId: z.string(), ...msFields,
  }, async ({ projectId, milestoneId, ...f }) => patchMilestones(projectId, (list) => {
    const i = list.findIndex((m) => m.id === milestoneId);
    if (i < 0) throw new Error('Milestone not found: ' + milestoneId);
    const next = { ...list[i], ...clean(f), updatedAt: new Date().toISOString() };
    if (f.status === 'delivered' && !next.actualDeliveryDate) next.actualDeliveryDate = todayTehran();
    list[i] = next;
    return next;
  }));
  def('milestone_delete', 'Remove a milestone from a project.', { projectId: z.string(), milestoneId: z.string() },
    async ({ projectId, milestoneId }) => patchMilestones(projectId, (list) => {
      const i = list.findIndex((m) => m.id === milestoneId);
      if (i < 0) throw new Error('Milestone not found: ' + milestoneId);
      return list.splice(i, 1)[0];
    }));

  /* ---------------- meetings (جلسات) ---------------- */
  const meetingSummary = (m: any) => ({
    id: m.id, title: m.title, kind: m.kind, projectId: m.projectId || undefined, date: m.date, startTime: m.startTime, endTime: m.endTime || undefined,
    deliveryMode: m.deliveryMode, onlineUrl: m.onlineUrl || undefined, location: m.location || undefined,
    status: m.manualStatus || 'scheduled', attendees: (m.attendees ?? []).map((x: any) => x.memberId || x.customerId || x.guestName),
    outcome: m.outcome ? m.outcome.slice(0, 300) : undefined, minutesUrl: m.minutesUrl || undefined, notHeldReason: m.notHeldReason || undefined,
    recurring: m.scheduleMode === 'recurring' || undefined,
  });
  def('meetings_list', 'List meetings (جلسات), newest first. Filter by date range, projectId, kind (project|team), memberId attendee, status (scheduled|held|not-held).', {
    from: date('From').optional(), to: date('To').optional(), projectId: z.string().optional(), kind: z.enum(['project', 'team']).optional(),
    memberId: z.string().optional(), status: z.enum(['scheduled', 'held', 'not-held']).optional(), q: z.string().optional(), limit, offset,
  }, async (a) => {
    const list = (await items('/api/meetings'))
      .filter((m) => (!a.from || m.date >= a.from) && (!a.to || m.date <= a.to) && (!a.projectId || m.projectId === a.projectId)
        && (!a.kind || m.kind === a.kind) && (!a.memberId || (m.attendees ?? []).some((x: any) => x.memberId === a.memberId))
        && (!a.status || (m.manualStatus || 'scheduled') === a.status) && match(a.q, m.title))
      .sort((x, y) => (y.date + (y.startTime || '')).localeCompare(x.date + (x.startTime || '')));
    return page(list.map(meetingSummary), a.limit, a.offset);
  });
  def('meeting_get', 'Full meeting record by id.', { id: z.string() }, async (a) => (await erp.get('/api/meetings/' + encodeURIComponent(a.id))).item);
  const mtFields = {
    title: z.string().optional(), kind: z.enum(['project', 'team']).optional().describe('project meetings need projectId'),
    projectId: z.string().optional(), date: date('Date').optional(), startTime: z.string().regex(/^\d{2}:\d{2}$/).optional().describe('HH:mm Tehran'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(), deliveryMode: z.enum(['in-person', 'online', 'call']).optional().describe('online needs onlineUrl'),
    onlineUrl: z.string().optional(), location: z.string().optional(),
    attendeeMemberIds: z.array(z.string()).optional().describe('Member ids; replaces the attendee list'),
    manualStatus: z.enum(['', 'held', 'not-held']).optional().describe('held needs outcome or minutesUrl; not-held needs notHeldReason'),
    outcome: z.string().optional(), minutesUrl: z.string().optional(), notHeldReason: z.string().optional(),
  };
  const meetingBody = ({ attendeeMemberIds, ...f }: any) => ({
    ...clean(f),
    ...(attendeeMemberIds ? { attendees: attendeeMemberIds.map((m: string) => ({ id: rid('at'), kind: 'member', memberId: m, customerId: '', guestName: '', guestDescription: '' })) } : {}),
  });
  def('meeting_create', 'Create a one-off meeting.', { ...mtFields, title: z.string(), kind: z.enum(['project', 'team']), date: date('Date'), startTime: z.string().regex(/^\d{2}:\d{2}$/) },
    async (a) => meetingSummary((await erp.send('POST', '/api/meetings', meetingBody(a))).item));
  def('meeting_update', 'Update a meeting (partial). Record the result with manualStatus=held + outcome, or not-held + notHeldReason.', { id: z.string(), ...mtFields },
    async ({ id, ...f }) => meetingSummary((await erp.send('PATCH', '/api/meetings/' + encodeURIComponent(id), meetingBody(f))).item));
  def('meeting_delete', 'Delete a meeting.', { id: z.string() }, async (a) => meetingSummary((await erp.send('DELETE', '/api/meetings/' + encodeURIComponent(a.id))).item));

  /* ---------------- members & customers ---------------- */
  const memberSummary = (m: any) => ({
    id: m.id, name: m.name, username: m.username, active: m.active, title: m.title, department: m.department,
    cooperationType: m.cooperationType, employmentStatus: m.employmentStatus, email: m.email || undefined, phone: m.phone || undefined,
    weeklyCapacityHours: m.weeklyCapacityHours ?? undefined, startDate: m.startDate || undefined,
  });
  def('members_list', 'Team members (compact; no credentials). Use ids as owner/assignee/attendee ids.', { q: z.string().optional(), activeOnly: z.boolean().optional(), limit, offset },
    async (a) => page((await items('/api/members')).filter((m) => (!a.activeOnly || m.active) && match(a.q, m.name, m.username, m.title, m.department)).map(memberSummary), a.limit, a.offset));
  def('member_get', 'Member detail (no credentials).', { id: z.string() }, async (a) => (await erp.get('/api/members/' + encodeURIComponent(a.id))).item);
  const memFields = {
    name: z.string().optional(), username: z.string().optional(), title: z.string().optional(), department: z.string().optional(),
    email: z.string().optional(), phone: z.string().optional(), active: z.boolean().optional(), notes: z.string().optional(),
    cooperationType: z.string().optional(), employmentStatus: z.string().optional(), weeklyCapacityHours: z.number().nullable().optional(), startDate: date('Start').optional(),
  };
  def('member_create', 'Add a team member (admin). Passwords/access levels are not settable via MCP.', { ...memFields, name: z.string(), username: z.string() },
    async (a) => memberSummary((await erp.send('POST', '/api/members', clean(a))).item));
  def('member_update', 'Update member profile fields (partial). No password/access changes.', { id: z.string(), ...memFields },
    async ({ id, ...f }) => memberSummary((await erp.send('PATCH', '/api/members/' + encodeURIComponent(id), clean(f))).item));

  def('customers_list', 'Customers (مشتریان).', { q: z.string().optional(), limit, offset },
    async (a) => page((await items('/api/customers')).filter((c) => match(a.q, c.name, c.representative, c.phone)), a.limit, a.offset));
  def('customer_get', 'Customer by id.', { id: z.string() }, async (a) => (await erp.get('/api/customers/' + encodeURIComponent(a.id))).item);
  const custFields = { name: z.string().optional(), phone: z.string().optional(), representative: z.string().optional(), notes: z.string().optional(), status: z.enum(['active', 'archived']).optional() };
  def('customer_create', 'Create a customer.', { ...custFields, name: z.string() }, async (a) => (await erp.send('POST', '/api/customers', clean(a))).item);
  def('customer_update', 'Update a customer (partial).', { id: z.string(), ...custFields },
    async ({ id, ...f }) => (await erp.send('PATCH', '/api/customers/' + encodeURIComponent(id), clean(f))).item);

  /* ---------------- weekly pulses ---------------- */
  def('pulses_list', 'Weekly project pulses (health notes), newest week first.', { projectId: z.string().optional(), weekStart: date('Week start (Saturday)').optional(), limit, offset },
    async (a) => page((await items('/api/pulses', clean({ projectId: a.projectId }) as any)).filter((p) => !a.weekStart || p.weekStart === a.weekStart)
      .sort((x, y) => y.weekStart.localeCompare(x.weekStart)), a.limit, a.offset));
  const pulseFields = { health: z.enum(['green', 'yellow', 'red']).optional(), note: z.string().optional(), author: z.string().optional().describe('Member id') };
  def('pulse_create', 'Add a weekly pulse for a project. weekStart = the Saturday that starts the week.', { projectId: z.string(), weekStart: date('Week start (Saturday)'), ...pulseFields, health: z.enum(['green', 'yellow', 'red']) },
    async (a) => (await erp.send('POST', '/api/pulses', clean(a))).item);
  def('pulse_update', 'Update a pulse (partial).', { id: z.string(), ...pulseFields, weekStart: date('Week start').optional() },
    async ({ id, ...f }) => (await erp.send('PATCH', '/api/pulses/' + encodeURIComponent(id), clean(f))).item);

  /* ---------------- HR ---------------- */
  def('attendance_list', 'Work days with check-in/out entries and end-of-day report. Filter by memberId and date range (default: last 14 days).', {
    memberId: z.string().optional(), from: date('From').optional(), to: date('To').optional(), status: z.enum(['in-progress', 'closed', 'incomplete']).optional(), limit, offset,
  }, async (a) => {
    const to = a.to ?? todayTehran();
    const from = a.from ?? new Date(Date.parse(to) - 13 * 86400000).toISOString().slice(0, 10);
    const list = (await items('/api/hr/attendance'))
      .filter((w) => w.date >= from && w.date <= to && (!a.memberId || w.memberId === a.memberId) && (!a.status || w.status === a.status))
      .sort((x, y) => y.date.localeCompare(x.date))
      .map((w) => ({ id: w.id, memberId: w.memberId, date: w.date, status: w.status, entries: (w.entries ?? []).map((e: any) => e.type + ' ' + e.at.slice(11, 16)), eodReport: w.eodReport ? w.eodReport.slice(0, 400) : undefined }));
    return { from, to, ...page(list, a.limit ?? 50, a.offset) };
  });
  def('leaves_list', 'Leave requests (مرخصی). Filter by memberId, status, date overlap.', {
    memberId: z.string().optional(), status: z.enum(['draft', 'pending', 'approved', 'rejected', 'cancelled']).optional(), from: date('From').optional(), to: date('To').optional(), limit, offset,
  }, async (a) => page((await items('/api/hr/leaves')).filter((l) => (!a.memberId || l.memberId === a.memberId) && (!a.status || l.status === a.status)
    && (!a.from || l.toDate >= a.from) && (!a.to || l.fromDate <= a.to)).sort((x, y) => y.fromDate.localeCompare(x.fromDate)), a.limit, a.offset));
  def('leave_create', 'Create a leave request (pending). Admin may pass memberId; others create for themselves. Hourly leave needs fullDay=false + fromTime/toTime.', {
    leaveType: z.string().describe('Option name from HR settings, e.g. استحقاقی'), fromDate: date('From'), toDate: date('To (inclusive)'),
    fullDay: z.boolean().optional(), fromTime: z.string().optional(), toTime: z.string().optional(), memberNote: z.string().optional(), memberId: z.string().optional(),
  }, async (a) => (await erp.send('POST', '/api/hr/leaves', clean({ fullDay: true, ...a }))).item);
  def('leave_review', 'Admin: approve or reject a leave request. Rejection requires managerNote.', { id: z.string(), status: z.enum(['approved', 'rejected', 'cancelled']), managerNote: z.string().optional() },
    async ({ id, ...f }) => (await erp.send('PATCH', '/api/hr/leaves/' + encodeURIComponent(id), clean(f))).item);
  def('corrections_list', 'Attendance correction/cancellation requests.', {
    memberId: z.string().optional(), status: z.enum(['pending', 'approved', 'rejected']).optional(), limit, offset,
  }, async (a) => page((await items('/api/hr/corrections')).filter((c) => (!a.memberId || c.memberId === a.memberId) && (!a.status || c.status === a.status))
    .sort((x, y) => y.date.localeCompare(x.date)), a.limit, a.offset));
  def('correction_review', 'Admin: approve or reject an attendance correction request.', { id: z.string(), status: z.enum(['approved', 'rejected']), managerNote: z.string().optional() },
    async ({ id, ...f }) => (await erp.send('PATCH', '/api/hr/corrections/' + encodeURIComponent(id), clean(f))).item);

  /* ---------------- vault (metadata only; secrets are never exposed) ---------------- */
  def('vault_list', 'Vault credentials METADATA only (title, kind, url, username, project, status). Secret values are not available through MCP.', { projectId: z.string().optional(), q: z.string().optional(), limit, offset },
    async (a) => page((await items('/api/vault', clean({ projectId: a.projectId }) as any)).filter((c) => match(a.q, c.title, c.kind, c.url, c.username))
      .map(({ secretCiphertext: _s, ...c }) => c), a.limit, a.offset));
  def('vault_grants_list', 'Who has access to which vault credential.', { credentialId: z.string().optional(), memberId: z.string().optional() },
    async (a) => (await items('/api/vault/grants')).filter((g) => (!a.credentialId || g.credentialId === a.credentialId) && (!a.memberId || g.memberId === a.memberId)));

  /* ---------------- calendar (merged view) ---------------- */
  def('calendar_events', 'Unified calendar between from and to (max 62 days): meetings, pending action deadlines, milestone deadlines, project final deadlines, approved leaves. Optional memberId narrows to that person.', {
    from: date('From'), to: date('To'), memberId: z.string().optional(),
  }, async (a) => {
    if (Date.parse(a.to) - Date.parse(a.from) > 62 * 86400000) throw new Error('Range too large (max 62 days).');
    const inR = (d?: string) => !!d && d >= a.from && d <= a.to;
    const ev: any[] = [];
    const [ps, ms, ls] = await Promise.all([projects(), items('/api/meetings'), items('/api/hr/leaves')]);
    for (const m of ms) if (inR(m.date) && (!a.memberId || (m.attendees ?? []).some((x: any) => x.memberId === a.memberId))) ev.push({ date: m.date, time: m.startTime, kind: 'meeting', title: m.title, id: m.id, projectId: m.projectId || undefined });
    for (const p of ps) {
      if (p.recordStatus === 'archived') continue;
      for (const x of p.actions ?? []) if ((x.status === 'open' || x.status === 'in-progress') && inR(x.deadline) && (!a.memberId || x.assigneeId === a.memberId)) ev.push({ date: x.deadline, kind: 'action-deadline', title: x.title, id: x.id, projectId: p.id, projectCode: p.code });
      if (!a.memberId || p.owner === a.memberId || p.technicalManager === a.memberId) {
        if (inR(p.finalDeadline)) ev.push({ date: p.finalDeadline, kind: 'project-deadline', title: p.name, projectId: p.id, projectCode: p.code });
        for (const m of p.milestoneDetails ?? []) if (m.status !== 'delivered') {
          if (inR(m.customerDeadline)) ev.push({ date: m.customerDeadline, kind: 'milestone-customer-deadline', title: m.title, id: m.id, projectId: p.id, projectCode: p.code });
          else if (inR(m.developerDeadline)) ev.push({ date: m.developerDeadline, kind: 'milestone-internal-deadline', title: m.title, id: m.id, projectId: p.id, projectCode: p.code });
        }
      }
    }
    for (const l of ls) if (l.status === 'approved' && l.toDate >= a.from && l.fromDate <= a.to && (!a.memberId || l.memberId === a.memberId)) ev.push({ date: l.fromDate, endDate: l.toDate, kind: 'leave', title: l.leaveType, memberId: l.memberId, id: l.id });
    ev.sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
    return page(ev, 200);
  });

  /* ---------------- payslips & recorded hours ---------------- */
  def('payslip_periods', 'List available payslip periods (Jalali year/month) for self or a specific member (admin only).', {
    memberId: z.string().optional(),
  }, async (a) => {
    const res = await erp.get('/api/payslips', clean({ memberId: a.memberId }) as any);
    return {
      connected: res.connected,
      matched: res.matched,
      isAdmin: res.isAdmin,
      member: res.member,
      availablePeriods: res.availablePeriods ?? [],
      selectedPeriod: res.selectedPeriod ?? null,
    };
  });

  def('payslip_get', 'Get a member payslip for a Jalali year and month (employees see only their own published payslips; admins can view any member).', {
    memberId: z.string().optional(),
    year: z.number().int().min(1300).max(1500).optional(),
    month: z.number().int().min(1).max(12).optional(),
  }, async (a) => {
    const res = await erp.get('/api/payslips', clean({
      memberId: a.memberId,
      year: a.year != null ? String(a.year) : undefined,
      month: a.month != null ? String(a.month) : undefined,
    }) as any);
    return {
      connected: res.connected,
      matched: res.matched,
      member: res.member,
      selectedPeriod: res.selectedPeriod ?? null,
      payslip: res.payslip ?? null,
      publication: res.publication ?? null,
    };
  });

  def('payslip_save_note', 'Admin: save a draft manager note on a member payslip before publishing.', {
    memberId: z.string(),
    year: z.number().int().min(1300).max(1500),
    month: z.number().int().min(1).max(12),
    adminNote: z.string(),
  }, async (a) => erp.send('PUT', '/api/payslips/publication', a));

  def('payslip_publish', 'Admin: approve and publish (or unpublish) a member payslip and optionally send a push notification.', {
    memberId: z.string(),
    year: z.number().int().min(1300).max(1500),
    month: z.number().int().min(1).max(12),
    adminNote: z.string().optional(),
    action: z.enum(['publish', 'unpublish']).optional(),
    notify: z.boolean().optional(),
  }, async (a) => erp.send('POST', '/api/payslips/publish', clean(a)));

  def('hr_member_hours', 'Compute total recorded work hours (rounded to 2 decimals) for a member in a Gregorian date range (YYYY-MM-DD).', {
    memberId: z.string(),
    from: date('From'),
    to: date('To'),
  }, async (a) => {
    const parseSec = (ts: string): number | null => {
      const m = ts.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
      if (!m) return null;
      return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) / 1000);
    };
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const list = (await items('/api/hr/attendance'))
      .filter((w) => w.memberId === a.memberId && w.date >= a.from && w.date <= a.to)
      .sort((x, y) => x.date.localeCompare(y.date));
    let totalSeconds = 0;
    const days: { date: string; hours: number }[] = [];
    for (const w of list) {
      const entries = [...(w.entries ?? [])].sort((x: any, y: any) => String(x.at).localeCompare(String(y.at)));
      let daySec = 0;
      let openStart: number | null = null;
      for (const e of entries) {
        const sec = parseSec(String(e.at ?? ''));
        if (sec === null) continue;
        if (e.type === 'check-in') openStart = sec;
        else if (e.type === 'check-out' && openStart !== null) {
          if (sec > openStart) daySec += sec - openStart;
          openStart = null;
        }
      }
      totalSeconds += daySec;
      if (daySec > 0) days.push({ date: w.date, hours: round2(daySec / 3600) });
    }
    return {
      memberId: a.memberId,
      from: a.from,
      to: a.to,
      totalHours: round2(totalSeconds / 3600),
      days,
    };
  });
}
