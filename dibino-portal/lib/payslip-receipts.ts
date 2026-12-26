import { Binary, type Collection, type Db } from 'mongodb';
import { getMongoClient, getMongoDbName } from './mongo-client';
import {
  MAX_PAYSLIP_RECEIPT_BYTES,
  type PayslipReceiptContentType,
} from '../src/payslip-domain';

export const PAYSLIP_RECEIPTS_COLLECTION = 'payslip_receipts';
const DEFAULT_WORKSPACE_ID = 'default';

export type PayslipReceiptDoc = {
  _id?: unknown;
  workspaceId: string;
  memberId: string;
  year: number;
  month: number;
  fileName: string;
  contentType: PayslipReceiptContentType;
  size: number;
  bytes: Binary;
  updatedAt: Date;
  updatedBy: string;
};

const ensured = new Map<string, Promise<void>>();

async function ensureIndexes(db: Db): Promise<void> {
  await db
    .collection(PAYSLIP_RECEIPTS_COLLECTION)
    .createIndex({ workspaceId: 1, memberId: 1, year: 1, month: 1 }, { unique: true });
}

export async function getPayslipReceiptsCollection(): Promise<Collection<PayslipReceiptDoc>> {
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
  return db.collection<PayslipReceiptDoc>(PAYSLIP_RECEIPTS_COLLECTION);
}

function receiptFilter(memberId: string, year: number, month: number) {
  return {
    workspaceId: DEFAULT_WORKSPACE_ID,
    memberId,
    year,
    month,
  };
}

export async function getPayslipReceiptMeta(
  memberId: string,
  year: number,
  month: number,
): Promise<Pick<PayslipReceiptDoc, 'fileName' | 'contentType' | 'size'> | null> {
  const col = await getPayslipReceiptsCollection();
  const doc = await col.findOne(receiptFilter(memberId, year, month), {
    projection: { fileName: 1, contentType: 1, size: 1 },
  });
  if (!doc) return null;
  return { fileName: doc.fileName, contentType: doc.contentType, size: doc.size };
}

export function payslipReceiptBytesFromDoc(doc: PayslipReceiptDoc): Buffer {
  const raw = doc.bytes as Binary | Buffer | Uint8Array;
  if (Buffer.isBuffer(raw)) return raw;
  if (raw instanceof Binary) return Buffer.from(raw.buffer);
  if (raw instanceof Uint8Array) return Buffer.from(raw);
  if (raw && typeof raw === 'object' && 'buffer' in raw) {
    return Buffer.from((raw as Binary).buffer);
  }
  throw new Error('Invalid payslip receipt bytes');
}

export async function getPayslipReceiptFile(
  memberId: string,
  year: number,
  month: number,
): Promise<{ fileName: string; contentType: string; size: number; bytes: Buffer } | null> {
  const col = await getPayslipReceiptsCollection();
  const doc = await col.findOne(receiptFilter(memberId, year, month));
  if (!doc) return null;
  const bytes = payslipReceiptBytesFromDoc(doc);
  if (bytes.byteLength > MAX_PAYSLIP_RECEIPT_BYTES) return null;
  return {
    fileName: doc.fileName,
    contentType: doc.contentType,
    size: doc.size,
    bytes,
  };
}

export async function savePayslipReceiptFile(input: {
  memberId: string;
  year: number;
  month: number;
  fileName: string;
  contentType: PayslipReceiptContentType;
  bytes: Uint8Array;
  updatedBy: string;
}): Promise<void> {
  const col = await getPayslipReceiptsCollection();
  const now = new Date();
  await col.updateOne(
    receiptFilter(input.memberId, input.year, input.month),
    {
      $set: {
        fileName: input.fileName,
        contentType: input.contentType,
        size: input.bytes.byteLength,
        bytes: new Binary(Buffer.from(input.bytes)),
        updatedAt: now,
        updatedBy: input.updatedBy,
      },
      $setOnInsert: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        memberId: input.memberId,
        year: input.year,
        month: input.month,
      },
    },
    { upsert: true },
  );
}

export async function deletePayslipReceiptFile(
  memberId: string,
  year: number,
  month: number,
): Promise<boolean> {
  const col = await getPayslipReceiptsCollection();
  const result = await col.deleteOne(receiptFilter(memberId, year, month));
  return result.deletedCount > 0;
}
