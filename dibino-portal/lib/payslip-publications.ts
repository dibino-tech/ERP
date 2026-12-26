import type { Collection, Db } from 'mongodb';
import { getMongoClient, getMongoDbName } from './mongo-client';
import {
  fetchTarazEmployees,
  fetchTarazOrdersLookup,
  fetchTarazPayrollRecords,
  type TarazIntegrationDoc,
} from './taraz-client';
import { getVapidConfig } from './push/config';
import { deliverEvents } from './push/service';
import { countSubscriptions } from './push/store';
import { buildPayslipPublishedEvent } from '../src/notifications';
import {
  buildMonthlyPayslips,
  getTarazPersonId,
  matchMemberToTarazPerson,
  sanitizeAdminNote,
  type MonthlyPayslip,
  type PayslipPeriod,
  type PayslipPublicationRecord,
  type PayslipPublishedSnapshot,
  type PayslipSnapshotMember,
  type PayslipSnapshotTarazPerson,
} from '../src/payslip-domain';
import type { WorkspaceMember } from '../src/types';

export const PAYSLIP_PUBLICATIONS_COLLECTION = 'payslip_publications';
const DEFAULT_WORKSPACE_ID = 'default';

export type PayslipPublicationDoc = PayslipPublicationRecord & {
  _id?: unknown;
  publishedAt: Date | null;
  notifiedAt: Date | null;
  updatedAt: Date;
};

const ensured = new Map<string, Promise<void>>();

async function ensureIndexes(db: Db): Promise<void> {
  await db
    .collection(PAYSLIP_PUBLICATIONS_COLLECTION)
    .createIndex({ workspaceId: 1, memberId: 1, year: 1, month: 1 }, { unique: true });
}

export async function getPayslipPublicationsCollection(): Promise<Collection<PayslipPublicationDoc>> {
  const client = await getMongoClient();
  const db = client.db(getMongoDbName());
  let pending = ensured.get(db.databaseName);
  if (!pending) {
    pending = ensureIndexes(db).catch((err) => {
      ensured.delete(db.databaseName);
      throw err;
    });
    ensured.set(db.databaseName, pending);
  }
  await pending;
  return db.collection<PayslipPublicationDoc>(PAYSLIP_PUBLICATIONS_COLLECTION);
}

export async function listMemberPayslipPublications(
  memberId: string,
  onlyPublished = false,
): Promise<PayslipPublicationDoc[]> {
  const col = await getPayslipPublicationsCollection();
  const filter: Record<string, unknown> = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId,
  };
  if (onlyPublished) {
    filter.status = 'published';
  }
  return col.find(filter).sort({ year: -1, month: -1 }).toArray();
}

export async function getPayslipPublication(
  memberId: string,
  year: number,
  month: number,
): Promise<PayslipPublicationDoc | null> {
  const col = await getPayslipPublicationsCollection();
  return col.findOne({
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId,
    year,
    month,
  });
}

export async function savePayslipDraftNote(input: {
  memberId: string;
  year: number;
  month: number;
  adminNote: string;
  updatedBy: string;
}): Promise<PayslipPublicationDoc> {
  const col = await getPayslipPublicationsCollection();
  const now = new Date();
  const note = sanitizeAdminNote(input.adminNote);
  const filter = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId: input.memberId,
    year: input.year,
    month: input.month,
  };
  await col.updateOne(
    filter,
    {
      $set: {
        adminNote: note,
        updatedAt: now,
        updatedBy: input.updatedBy,
      },
      $setOnInsert: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        memberId: input.memberId,
        year: input.year,
        month: input.month,
        status: 'draft',
        publishedAt: null,
        publishedBy: null,
        publishedSnapshot: null,
        notifiedAt: null,
      },
    },
    { upsert: true },
  );
  const doc = await col.findOne(filter);
  if (!doc) throw new Error('Failed to load payslip publication after draft save');
  return doc;
}

export async function publishPayslipRecord(input: {
  memberId: string;
  year: number;
  month: number;
  adminNote?: string;
  publishedBy: string;
  snapshot: PayslipPublishedSnapshot;
}): Promise<{ doc: PayslipPublicationDoc; wasAlreadyPublished: boolean }> {
  const col = await getPayslipPublicationsCollection();
  const filter = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId: input.memberId,
    year: input.year,
    month: input.month,
  };
  const existing = await col.findOne(filter);
  const wasAlreadyPublished = existing?.status === 'published';
  const note =
    input.adminNote !== undefined
      ? sanitizeAdminNote(input.adminNote)
      : existing?.adminNote ?? '';
  const now = new Date();

  await col.updateOne(
    filter,
    {
      $set: {
        status: 'published',
        adminNote: note,
        publishedAt: now,
        publishedBy: input.publishedBy,
        publishedSnapshot: input.snapshot,
        updatedAt: now,
        updatedBy: input.publishedBy,
      },
      $setOnInsert: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        memberId: input.memberId,
        year: input.year,
        month: input.month,
        notifiedAt: null,
      },
    },
    { upsert: true },
  );
  const doc = await col.findOne(filter);
  if (!doc) throw new Error('Failed to load payslip publication after publish');
  return { doc, wasAlreadyPublished };
}

export async function markPayslipNotified(
  memberId: string,
  year: number,
  month: number,
): Promise<void> {
  const col = await getPayslipPublicationsCollection();
  await col.updateOne(
    { workspaceId: DEFAULT_WORKSPACE_ID, memberId, year, month },
    { $set: { notifiedAt: new Date() } },
  );
}

export async function setPayslipReceiptMetadata(input: {
  memberId: string;
  year: number;
  month: number;
  fileName: string;
  contentType: string;
  updatedBy: string;
}): Promise<PayslipPublicationDoc> {
  const col = await getPayslipPublicationsCollection();
  const now = new Date();
  const filter = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId: input.memberId,
    year: input.year,
    month: input.month,
  };
  await col.updateOne(
    filter,
    {
      $set: {
        hasReceipt: true,
        receiptFileName: input.fileName,
        receiptContentType: input.contentType,
        updatedAt: now,
        updatedBy: input.updatedBy,
      },
      $setOnInsert: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        memberId: input.memberId,
        year: input.year,
        month: input.month,
        status: 'draft',
        adminNote: '',
        publishedAt: null,
        publishedBy: null,
        publishedSnapshot: null,
        notifiedAt: null,
      },
    },
    { upsert: true },
  );
  const doc = await col.findOne(filter);
  if (!doc) throw new Error('Failed to load payslip publication after receipt save');
  return doc;
}

export async function clearPayslipReceiptMetadata(input: {
  memberId: string;
  year: number;
  month: number;
  updatedBy: string;
}): Promise<PayslipPublicationDoc | null> {
  const col = await getPayslipPublicationsCollection();
  const filter = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId: input.memberId,
    year: input.year,
    month: input.month,
  };
  const existing = await col.findOne(filter);
  if (!existing) return null;
  await col.updateOne(filter, {
    $set: {
      hasReceipt: false,
      receiptFileName: null,
      receiptContentType: null,
      updatedAt: new Date(),
      updatedBy: input.updatedBy,
    },
  });
  return col.findOne(filter);
}

export async function unpublishPayslipRecord(input: {
  memberId: string;
  year: number;
  month: number;
  adminNote?: string;
  updatedBy: string;
}): Promise<PayslipPublicationDoc | null> {
  const col = await getPayslipPublicationsCollection();
  const filter = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId: input.memberId,
    year: input.year,
    month: input.month,
  };
  const existing = await col.findOne(filter);
  if (!existing) return null;
  const now = new Date();
  const setFields: Partial<PayslipPublicationDoc> = {
    status: 'draft',
    updatedAt: now,
    updatedBy: input.updatedBy,
  };
  if (input.adminNote !== undefined) {
    setFields.adminNote = sanitizeAdminNote(input.adminNote);
  }
  await col.updateOne(filter, { $set: setFields });
  return col.findOne(filter);
}

export type LiveTarazMemberPayslips = {
  matched: boolean;
  memberInfo: PayslipSnapshotMember;
  tarazPerson: PayslipSnapshotTarazPerson | null;
  availablePeriods: PayslipPeriod[];
  byPeriodKey: Map<string, MonthlyPayslip>;
};

export async function fetchLiveTarazPayslipsForMember(
  member: WorkspaceMember,
  doc: TarazIntegrationDoc,
): Promise<LiveTarazMemberPayslips> {
  const baseMemberInfo: PayslipSnapshotMember = {
    id: member.id,
    name: member.name,
    title: member.title,
    department: member.department,
    cooperationType: member.cooperationType || '',
  };

  const employees = await fetchTarazEmployees(doc);
  const match = matchMemberToTarazPerson(member, employees, doc.memberMappings ?? {});
  if (!match) {
    return {
      matched: false,
      memberInfo: baseMemberInfo,
      tarazPerson: null,
      availablePeriods: [],
      byPeriodKey: new Map(),
    };
  }

  const personId = getTarazPersonId(match.person);
  const records = await fetchTarazPayrollRecords(doc, personId);
  const orderIds: string[] = [];
  for (const rec of records) {
    if (rec.kind === 'project' && Array.isArray(rec.coverages)) {
      for (const cov of rec.coverages) {
        if (cov.orderId) orderIds.push(String(cov.orderId));
      }
    }
  }
  const orderLookup = await fetchTarazOrdersLookup(doc, orderIds);
  const { availablePeriods, byPeriodKey } = buildMonthlyPayslips(records, orderLookup);

  const firstBank = (match.person.bankAccounts ?? []).find(
    (b) => b && (b.bankName || b.cardNumber || b.iban),
  );

  return {
    matched: true,
    memberInfo: {
      ...baseMemberInfo,
      cooperationType: match.person.employee?.cooperationType || member.cooperationType || '',
    },
    tarazPerson: {
      id: personId,
      name: match.person.name,
      cooperationType: match.person.employee?.cooperationType ?? '',
      bankAccount: firstBank
        ? {
            bankName: firstBank.bankName ?? '',
            cardNumber: firstBank.cardNumber ?? '',
            iban: firstBank.iban ?? '',
          }
        : null,
    },
    availablePeriods,
    byPeriodKey,
  };
}

export type PayslipNotificationResult = {
  sent: number;
  failed: number;
  noSubscriptions?: boolean;
  pushDisabled?: boolean;
  message: string;
};

export async function notifyMemberPayslipPublished(input: {
  memberId: string;
  year: number;
  month: number;
  monthName: string;
}): Promise<PayslipNotificationResult> {
  try {
    const subCount = await countSubscriptions(input.memberId);
    if (subCount === 0) {
      return {
        sent: 0,
        failed: 0,
        noSubscriptions: true,
        message: 'فیش منتشر شد (اعلان مرورگر برای این همکار فعال نیست).',
      };
    }

    const event = buildPayslipPublishedEvent(input);
    const report = await deliverEvents([event]);
    if (report.sent > 0) {
      return {
        sent: report.sent,
        failed: report.failed,
        message: 'فیش حقوقی منتشر شد و اعلان برای همکار ارسال شد.',
      };
    }
    if (!getVapidConfig()) {
      return {
        sent: 0,
        failed: report.failed,
        pushDisabled: true,
        message: 'فیش منتشر شد (ارسال اعلان پوش روی سرور تنظیم نشده است).',
      };
    }
    return {
      sent: 0,
      failed: report.failed,
      message: 'فیش منتشر شد، اما اعلان برای این همکار ارسال نشد (ممکن است در تنظیمات اعلان‌ها غیرفعال باشد).',
    };
  } catch (err) {
    console.warn('[payslips] push notification failed', err);
    return {
      sent: 0,
      failed: 1,
      message: 'فیش منتشر شد، اما ارسال اعلان با خطا مواجه شد.',
    };
  }
}
