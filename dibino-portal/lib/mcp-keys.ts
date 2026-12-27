import crypto from 'node:crypto';
import type { AuthUser } from '../src/types';
import { effectiveUser, resolveMember } from '../src/access';
import { isMemberEmploymentActive } from '../src/hr-domain';
import { authUserFromMember } from './member-credentials';
import { getMongoClient, getMongoDbName } from './mongo-client';
import { isDevFallbackEnabled, parseConfiguredUsers } from './auth';
import { getWorkspaceRepository } from './storage';

/** کلید MCP شخصی: erp_mcp_<lookup 16hex>_<secret>. فقط هش SHA-256 (با کلید نشست) ذخیره می‌شود. */
export const MCP_KEY_PREFIX = 'erp_mcp_';
const KEY_FORMAT = /^erp_mcp_([a-f0-9]{16})_([A-Za-z0-9_-]{20,})$/;
export const MCP_KEYS_COLLECTION = 'mcp_api_keys';

export type McpKeyDoc = {
  _id: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  owner: AuthUser;
  createdBy: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export type McpKeyPublic = {
  id: string;
  name: string;
  keyPrefix: string;
  owner: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export function isMcpKeyFormat(token: string): boolean {
  return KEY_FORMAT.test(token);
}

function hashKey(secret: string): string {
  const pepper = process.env.AUTH_SESSION_SECRET?.trim() || '';
  return crypto.createHmac('sha256', pepper).update(secret).digest('hex');
}

async function col() {
  const client = await getMongoClient();
  const c = client.db(getMongoDbName()).collection<McpKeyDoc>(MCP_KEYS_COLLECTION);
  return c;
}

let indexed = false;
async function keys() {
  const c = await col();
  if (!indexed) {
    await c.createIndex({ keyPrefix: 1 }, { unique: true });
    indexed = true;
  }
  return c;
}

function toPublic(d: McpKeyDoc): McpKeyPublic {
  return {
    id: d._id,
    name: d.name,
    keyPrefix: d.keyPrefix,
    owner: d.owner.displayName || d.owner.username,
    createdAt: d.createdAt.toISOString(),
    lastUsedAt: d.lastUsedAt ? d.lastUsedAt.toISOString() : null,
    revokedAt: d.revokedAt ? d.revokedAt.toISOString() : null,
  };
}

export async function listMcpKeys(): Promise<McpKeyPublic[]> {
  const docs = await (await keys()).find({}).sort({ createdAt: -1 }).limit(500).toArray();
  return docs.map(toPublic);
}

export async function createMcpKey(name: string, owner: AuthUser): Promise<McpKeyPublic & { secret: string }> {
  const lookup = crypto.randomBytes(8).toString('hex');
  const secret = MCP_KEY_PREFIX + lookup + '_' + crypto.randomBytes(32).toString('base64url');
  const doc: McpKeyDoc = {
    _id: crypto.randomUUID(),
    name,
    keyPrefix: MCP_KEY_PREFIX + lookup,
    keyHash: hashKey(secret),
    owner: { username: owner.username, displayName: owner.displayName, role: owner.role, roleLabel: owner.roleLabel, ...(owner.memberId ? { memberId: owner.memberId } : {}) },
    createdBy: owner.username,
    createdAt: new Date(),
    lastUsedAt: null,
    revokedAt: null,
  };
  await (await keys()).insertOne(doc);
  return { ...toPublic(doc), secret };
}

export async function revokeMcpKey(id: string): Promise<McpKeyPublic | null> {
  const c = await keys();
  const doc = await c.findOne({ _id: id });
  if (!doc) return null;
  if (!doc.revokedAt) {
    const revokedAt = new Date();
    await c.updateOne({ _id: id }, { $set: { revokedAt } });
    doc.revokedAt = revokedAt;
  }
  return toPublic(doc);
}

/** کاربر فعلیِ صاحب کلید (نقش و وضعیت همکاری دوباره از دادهٔ زنده خوانده می‌شود). */
export async function resolveCurrentOwner(owner: AuthUser): Promise<AuthUser | null> {
  const ws = await getWorkspaceRepository().read();
  let envUsers: ReturnType<typeof parseConfiguredUsers> = [];
  try {
    envUsers = parseConfiguredUsers(process.env.PORTAL_USERS_JSON);
  } catch {
    envUsers = [];
  }
  const env = envUsers.find((u) => u.username.toLowerCase() === owner.username.toLowerCase());
  let user: AuthUser;
  if (env) {
    user = { username: env.username, displayName: env.displayName, role: env.role, roleLabel: env.roleLabel, ...(env.memberId ? { memberId: env.memberId } : {}) };
  } else if (!owner.memberId && envUsers.length === 0 && isDevFallbackEnabled() && owner.username === 'admin') {
    // فقط توسعهٔ محلی: مدیر موقت AUTH_DEV_FALLBACK (در production هرگز فعال نیست).
    user = { ...owner };
  } else {
    const member = owner.memberId ? ws.members.find((m) => m.id === owner.memberId) : undefined;
    if (!member) return null;
    user = authUserFromMember(member);
  }
  const member = resolveMember(user, ws.members);
  if (user.role !== 'admin' && member && !isMemberEmploymentActive(member)) return null;
  return effectiveUser(user, ws.members, ws.roles);
}

/** کلید معتبر → کاربر صاحب آن؛ در غیر این صورت null. */
export async function verifyMcpKey(secret: string): Promise<{ user: AuthUser; keyId: string } | null> {
  const m = KEY_FORMAT.exec(secret);
  if (!m) return null;
  const c = await keys();
  const doc = await c.findOne({ keyPrefix: MCP_KEY_PREFIX + m[1] });
  if (!doc || doc.revokedAt) return null;
  const a = Buffer.from(doc.keyHash, 'hex');
  const b = Buffer.from(hashKey(secret), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const user = await resolveCurrentOwner(doc.owner);
  if (!user) return null;
  const now = new Date();
  if (!doc.lastUsedAt || now.getTime() - doc.lastUsedAt.getTime() > 60_000) {
    await c.updateOne({ _id: doc._id }, { $set: { lastUsedAt: now } });
  }
  return { user, keyId: doc._id };
}
