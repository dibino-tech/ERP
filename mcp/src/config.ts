export type McpConfig = {
  /** ERP portal origin (no /api suffix), e.g. https://team.dibino.tech or http://localhost:3000 */
  erpBaseUrl: string;
  /** Optional public origin used in WWW-Authenticate resource_metadata (defaults to X-Forwarded-Host or erpBaseUrl). */
  publicBaseUrl?: string;
  host: string;
  port: number;
  corsOrigin: string;
  /** Optional service-account mode: Bearer <MCP_ACCESS_KEY> logs in as this ERP user. */
  accessKey?: string;
  serviceUsername?: string;
  servicePassword?: string;
};

export function loadConfig(): McpConfig {
  const raw = process.env.ERP_BASE_URL?.trim();
  if (!raw) throw new Error('Missing required env ERP_BASE_URL (portal origin, e.g. https://team.dibino.tech).');
  const erpBaseUrl = raw.replace(/\/+$/, '');
  if (erpBaseUrl.endsWith('/api')) throw new Error('ERP_BASE_URL must not end with /api.');
  new URL(erpBaseUrl);
  const publicBaseUrlRaw = process.env.PUBLIC_BASE_URL?.trim();
  const publicBaseUrl = publicBaseUrlRaw ? publicBaseUrlRaw.replace(/\/+$/, '') : undefined;
  if (publicBaseUrl) new URL(publicBaseUrl);
  const port = Number(process.env.MCP_PORT?.trim() || '3200');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('MCP_PORT must be 1-65535.');
  const accessKey = process.env.MCP_ACCESS_KEY?.trim() || undefined;
  const serviceUsername = process.env.MCP_ERP_USERNAME?.trim() || undefined;
  const servicePassword = process.env.MCP_ERP_PASSWORD || undefined;
  if (accessKey && (!serviceUsername || !servicePassword)) {
    throw new Error('MCP_ACCESS_KEY requires MCP_ERP_USERNAME and MCP_ERP_PASSWORD.');
  }
  if (accessKey && accessKey.length < 24) throw new Error('MCP_ACCESS_KEY must be at least 24 characters.');
  return {
    erpBaseUrl,
    publicBaseUrl,
    host: process.env.MCP_HOST?.trim() || '127.0.0.1',
    port,
    corsOrigin: process.env.MCP_CORS_ORIGIN?.trim() ?? '*',
    accessKey,
    serviceUsername,
    servicePassword,
  };
}
