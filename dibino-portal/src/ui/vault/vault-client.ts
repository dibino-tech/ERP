import type { VaultAccessGrant, VaultCredential } from '../../erp-domain';

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function createVaultCredentialApi(payload: {
  title: string;
  kind: string;
  url: string;
  username: string;
  secret: string;
  note: string;
  projectId: string;
  status: VaultCredential['status'];
}): Promise<{ item: VaultCredential; revision: number }> {
  const res = await fetch('/api/vault', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await readJson(res);
  if (!res.ok || !data.item) throw new Error(typeof data.error === 'string' ? data.error : 'ثبت اعتبارنامه ناموفق بود.');
  return data as unknown as { item: VaultCredential; revision: number };
}

export async function updateVaultCredentialApi(
  id: string,
  payload: Partial<{
    title: string;
    kind: string;
    url: string;
    username: string;
    secret: string;
    clearSecret: boolean;
    note: string;
    projectId: string;
    status: VaultCredential['status'];
  }>,
): Promise<{ item: VaultCredential; revision: number }> {
  const res = await fetch(`/api/vault/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await readJson(res);
  if (!res.ok || !data.item) throw new Error(typeof data.error === 'string' ? data.error : 'ویرایش اعتبارنامه ناموفق بود.');
  return data as unknown as { item: VaultCredential; revision: number };
}

export async function deleteVaultCredentialApi(id: string): Promise<void> {
  const res = await fetch(`/api/vault/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await readJson(res);
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'حذف اعتبارنامه ناموفق بود.');
}

export async function revealVaultCredentialApi(id: string): Promise<{ id: string; username: string; secret: string }> {
  const res = await fetch(`/api/vault/${encodeURIComponent(id)}/reveal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'خواندن رمز ناموفق بود.');
  return data as unknown as { id: string; username: string; secret: string };
}

export async function createVaultGrantApi(credentialId: string, memberId: string): Promise<{ item: VaultAccessGrant }> {
  const res = await fetch('/api/vault/grants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credentialId, memberId }),
  });
  const data = await readJson(res);
  if (!res.ok || !data.item) throw new Error(typeof data.error === 'string' ? data.error : 'اعطای دسترسی ناموفق بود.');
  return data as unknown as { item: VaultAccessGrant };
}

export async function deleteVaultGrantApi(grantId: string): Promise<void> {
  const res = await fetch(`/api/vault/grants/${encodeURIComponent(grantId)}`, { method: 'DELETE' });
  const data = await readJson(res);
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'لغو دسترسی ناموفق بود.');
}
