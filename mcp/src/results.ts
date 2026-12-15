import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { AuthError } from './auth.js';
import { ErpApiError } from './erp-client.js';

const MAX_CHARS = 60_000;

export function ok(data: unknown): CallToolResult {
  let text = JSON.stringify(data);
  if (text.length > MAX_CHARS) {
    text = JSON.stringify({ truncated: true, note: 'Result too large; narrow filters or lower limit.', preview: text.slice(0, MAX_CHARS) });
  }
  return { content: [{ type: 'text', text }] };
}

export function fail(error: unknown): CallToolResult {
  let payload: unknown;
  if (error instanceof ErpApiError) {
    const b = (error.body ?? {}) as { issues?: unknown; fields?: unknown };
    payload = { error: error.message, status: error.status, ...(b.issues ? { issues: b.issues } : {}), ...(b.fields ? { fields: b.fields } : {}) };
  } else if (error instanceof AuthError) {
    payload = { error: error.message, status: 401 };
  } else {
    payload = { error: error instanceof Error ? error.message : String(error) };
  }
  return { content: [{ type: 'text', text: JSON.stringify(payload) }], isError: true };
}

/** Page a list: { total, offset, items } */
export function page<T>(all: T[], limit = 30, offset = 0) {
  return { total: all.length, offset, items: all.slice(offset, offset + limit) };
}

/** Today's date (YYYY-MM-DD) in Asia/Tehran, Gregorian. */
export function todayTehran(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date());
}
