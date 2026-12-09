const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const ALLOWED_LABEL_COLORS = new Set([
  'orange',
  'red',
  'brown',
  'sand',
  'green',
  'blue',
  'copper',
]);

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function sanitizeHttpUrl(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeLabelColor(value: unknown): string {
  const normalized = String(value ?? '').trim().toLowerCase();
  return ALLOWED_LABEL_COLORS.has(normalized) ? normalized : 'orange';
}

export function sanitizePlainText(value: unknown, maxLength = 2000): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength)
    .trim(); // برش می‌تواند فاصلهٔ انتهایی بسازد؛ بدون trim دوباره، نرمال‌سازی ناپایدار (غیر idempotent) می‌شد.
}
