import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

function deriveKey(): Buffer {
  const raw =
    process.env.VAULT_ENCRYPTION_KEY?.trim() ||
    process.env.AUTH_SESSION_SECRET?.trim() ||
    'dev-only-insecure-vault-key-change-me';
  return crypto.scryptSync(raw, 'dibino-erp-vault-salt-v1', 32);
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(PREFIX);
}

/** رمزنگاری متقارن AES-256-GCM سمت سرور پیش از ذخیره در فایل/دیتابیس. */
export function encryptSecret(plain: string): string {
  const text = plain.trim();
  if (!text) return '';
  if (isEncryptedSecret(text)) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/** رمزگشایی سمت سرور فقط برای کاربران مجاز در مسیر reveal. */
export function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!isEncryptedSecret(stored)) return stored;
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  const [ivB64, tagB64, dataB64] = parts as [string, string, string];
  try {
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
