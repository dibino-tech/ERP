import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { AuthUser } from '../src/types';

export const SESSION_COOKIE_NAME = 'portal_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12;

interface ConfiguredUser extends AuthUser {
  password: string;
}

function getSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SESSION_SECRET must be set (min 16 chars) in production.');
  }
  return 'dev-only-insecure-session-secret-change-me';
}

function getConfiguredUsers(): ConfiguredUser[] {
  const raw = process.env.PORTAL_USERS_JSON?.trim();
  if (raw) {
    const parsed = JSON.parse(raw) as ConfiguredUser[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PORTAL_USERS_JSON must be configured in production.');
  }
  return [
    {
      username: 'admin',
      password: 'ChangeMe@1405',
      displayName: 'مدیر پروژه',
      role: 'مدیر سامانه',
    },
  ];
}

function safeCompare(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function verifyCredentials(username: string, password: string): AuthUser | null {
  const users = getConfiguredUsers();
  const target = users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!target) return null;
  if (!safeCompare(target.password, password)) return null;
  return {
    username: target.username,
    displayName: target.displayName,
    role: target.role,
  };
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): AuthUser | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!safeCompare(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthUser & {
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      username: parsed.username,
      displayName: parsed.displayName,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function getRequestUser(request: NextRequest): AuthUser | null {
  const cookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(cookie);
}
