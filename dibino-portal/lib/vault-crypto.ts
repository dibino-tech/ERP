import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';
const SALT = 'dibino-erp-vault-salt-v1';
export const MIN_VAULT_KEY_LENGTH = 32;

/** کلید رمزنگاری گاوصندوق تنظیم نشده یا کوتاه است؛ عملیات گاوصندوق انجام نمی‌شود. */
export class VaultKeyError extends Error {
  constructor() {
    super(`VAULT_ENCRYPTION_KEY must be set (at least ${MIN_VAULT_KEY_LENGTH} characters).`);
  }
}

let cached: { raw: string; key: Buffer } | undefined;

/**
 * کلید فقط از VAULT_ENCRYPTION_KEY می‌آید. هیچ کلید پیش‌فرض یا جایگزینی (مثل AUTH_SESSION_SECRET)
 * وجود ندارد تا رمزها هرگز با کلید قابل حدس ذخیره نشوند.
 */
function deriveKey(): Buffer {
  const raw = process.env.VAULT_ENCRYPTION_KEY?.trim() ?? '';
  if (raw.length < MIN_VAULT_KEY_LENGTH) throw new VaultKeyError();
  if (cached?.raw !== raw) cached = { raw, key: crypto.scryptSync(raw, SALT, 32) };
  return cached.key;
}

/** آیا کلید گاوصندوق برای رمزنگاری/رمزگشایی تنظیم شده است؟ */
export function isVaultConfigured(): boolean {
  return (process.env.VAULT_ENCRYPTION_KEY?.trim() ?? '').length >= MIN_VAULT_KEY_LENGTH;
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(PREFIX);
}

/** رمزنگاری متقارن AES-256-GCM سمت سرور پیش از ذخیره در MongoDB. بدون کلید VaultKeyError می‌دهد. */
export function encryptSecret(plain: string): string {
  const text = plain.trim();
  if (!text) return '';
  if (isEncryptedSecret(text)) return text;
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * رمزگشایی سمت سرور فقط برای کاربران مجاز در مسیر reveal.
 * بدون کلید VaultKeyError می‌دهد؛ مقدار رمزنشده هرگز برگردانده نمی‌شود.
 */
export function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!isEncryptedSecret(stored)) return '';
  const key = deriveKey();
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  const [ivB64, tagB64, dataB64] = parts as [string, string, string];
  try {
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
