'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Ban, Check, Copy, KeyRound, Link2, Plus, Plug } from 'lucide-react';
import { formatJalaliHuman } from '../../jalali';
import { Badge, Button, Field, Section } from '../primitives';

type McpKey = {
  id: string;
  name: string;
  keyPrefix: string;
  owner: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

const fmt = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(d);
  return formatJalaliHuman(day) + ' ' + time;
};

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function CopyButton({ value, label = 'کپی' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      icon={done ? Check : Copy}
      onClick={async () => {
        if (await copyText(value)) {
          setDone(true);
          window.setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      {done ? 'کپی شد' : label}
    </Button>
  );
}

export function McpSettingsPanel() {
  const [keys, setKeys] = useState<McpKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);
  const [mcpUrl, setMcpUrl] = useState('https://team.dibino.tech/mcp');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (typeof window !== 'undefined') setMcpUrl(window.location.origin + '/mcp');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mcp-keys', { cache: 'no-store' });
      const data = (await res.json()) as { items?: McpKey[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'بارگذاری کلیدها ناموفق بود.');
      setKeys(data.items ?? []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری کلیدها ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const create = async () => {
    if (!name.trim()) return setError('نام کلید را وارد کنید.');
    setCreating(true);
    try {
      const res = await fetch('/api/mcp-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = (await res.json()) as { secret?: string; name?: string; error?: string };
      if (!res.ok || !data.secret) throw new Error(data.error || 'ساخت کلید ناموفق بود.');
      setSecret({ name: data.name ?? name.trim(), value: data.secret });
      setName('');
      setError('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ساخت کلید ناموفق بود.');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (k: McpKey) => {
    if (!window.confirm('کلید «' + k.name + '» باطل شود؟ بعد از ابطال دیگر کار نمی‌کند.')) return;
    const res = await fetch('/api/mcp-keys/' + encodeURIComponent(k.id) + '/revoke', { method: 'POST' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || 'ابطال کلید ناموفق بود.');
      return;
    }
    if (secret && secret.name === k.name) setSecret(null);
    await load();
  };

  const headerLine = 'Authorization: Bearer ' + (secret ? secret.value : '<کلید شما>');

  return (
    <div className="flex flex-col gap-5">
      <Section title="اتصال MCP" icon={Plug}>
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Link2 className="size-4 text-accent" aria-hidden />
            <span className="text-muted">آدرس MCP:</span>
            <code dir="ltr" className="rounded-md bg-surface-2 px-2 py-1 text-xs">{mcpUrl}</code>
            <CopyButton value={mcpUrl} />
          </div>
          <ol className="list-decimal space-y-1.5 pr-5 leading-7 text-fg">
            <li>در همین صفحه یک «کلید جدید» بسازید و کلید را کپی کنید. کلید فقط یک‌بار نمایش داده می‌شود.</li>
            <li>در برنامه‌ای که می‌خواهید وصل کنید (مثلاً Claude یا Cursor) یک connector یا سرور MCP از نوع HTTP اضافه کنید.</li>
            <li>
              آدرس بالا را وارد کنید و این هدر را بفرستید:{' '}
              <code dir="ltr" className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">Authorization: Bearer &lt;کلید&gt;</code>
            </li>
            <li>کلید با دسترسی همان کاربری کار می‌کند که آن را ساخته است. برای قطع دسترسی، کلید را «باطل» کنید.</li>
          </ol>
        </div>
      </Section>

      <Section title="ساخت کلید جدید" icon={KeyRound}>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <Field label="نام کلید" htmlFor="mcp-key-name" className="flex-1" hint="مثلاً «Claude کامیار»">
            <input id="mcp-key-name" className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="نامی برای شناسایی کلید" />
          </Field>
          <Button type="submit" variant="primary" icon={Plus} disabled={creating}>
            {creating ? 'در حال ساخت…' : 'کلید جدید'}
          </Button>
        </form>

        {secret ? (
          <div className="mt-4 rounded-2xl border border-warn/40 bg-warn-soft/40 p-4" role="status" data-testid="mcp-secret">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-warn">
              <AlertTriangle className="size-4" aria-hidden />
              کلید «{secret.name}» ساخته شد. همین حالا کپی کنید؛ دیگر نمایش داده نمی‌شود.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-1 break-all rounded-md bg-surface px-2 py-1.5 text-xs">{secret.value}</code>
              <CopyButton value={secret.value} label="کپی کلید" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-1 break-all rounded-md bg-surface px-2 py-1.5 text-xs">{headerLine}</code>
              <CopyButton value={headerLine} label="کپی هدر" />
            </div>
            <div className="mt-3">
              <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>بستن</Button>
            </div>
          </div>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
      </Section>

      <Section title="کلیدها" icon={KeyRound} count={keys.filter((k) => !k.revokedAt).length}>
        {loading ? (
          <p className="text-sm text-muted">در حال بارگذاری…</p>
        ) : keys.length === 0 ? (
          <p className="text-sm text-muted">هنوز کلیدی ساخته نشده است.</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-right text-xs text-muted">
                    <th className="py-2 pl-3 font-semibold">نام</th>
                    <th className="py-2 pl-3 font-semibold">پیشوند</th>
                    <th className="py-2 pl-3 font-semibold">ساخته‌شده توسط</th>
                    <th className="py-2 pl-3 font-semibold">تاریخ ساخت</th>
                    <th className="py-2 pl-3 font-semibold">آخرین استفاده</th>
                    <th className="py-2 pl-3 font-semibold">وضعیت</th>
                    <th className="py-2 font-semibold" />
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id} className="border-b border-line/60">
                      <td className="py-2.5 pl-3 font-semibold">{k.name}</td>
                      <td className="py-2.5 pl-3"><code dir="ltr" className="text-xs">{k.keyPrefix}…</code></td>
                      <td className="py-2.5 pl-3">{k.owner}</td>
                      <td className="py-2.5 pl-3 text-xs">{fmt(k.createdAt)}</td>
                      <td className="py-2.5 pl-3 text-xs">{fmt(k.lastUsedAt)}</td>
                      <td className="py-2.5 pl-3">
                        <Badge tone={k.revokedAt ? 'danger' : 'ok'}>{k.revokedAt ? 'باطل (' + fmt(k.revokedAt) + ')' : 'فعال'}</Badge>
                      </td>
                      <td className="py-2.5 text-left">
                        {!k.revokedAt ? <Button size="sm" variant="danger" icon={Ban} onClick={() => void revoke(k)}>باطل</Button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 md:hidden">
              {keys.map((k) => (
                <div key={k.id} className="rounded-2xl border border-line bg-surface p-3 text-sm">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <b>{k.name}</b>
                    <Badge tone={k.revokedAt ? 'danger' : 'ok'}>{k.revokedAt ? 'باطل' : 'فعال'}</Badge>
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted">پیشوند</dt><dd><code dir="ltr">{k.keyPrefix}…</code></dd>
                    <dt className="text-muted">ساخته‌شده توسط</dt><dd>{k.owner}</dd>
                    <dt className="text-muted">تاریخ ساخت</dt><dd>{fmt(k.createdAt)}</dd>
                    <dt className="text-muted">آخرین استفاده</dt><dd>{fmt(k.lastUsedAt)}</dd>
                  </dl>
                  {!k.revokedAt ? (
                    <div className="mt-3"><Button size="sm" variant="danger" icon={Ban} onClick={() => void revoke(k)}>باطل</Button></div>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        )}
      </Section>
    </div>
  );
}
