import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { authContext, AuthError, getSessionToken } from './auth.js';
import type { McpConfig } from './config.js';
import { createErp } from './erp-client.js';
import { registerTools } from './tools.js';

type Session = { transport: StreamableHTTPServerTransport; server: McpServer };

function resolvePublicBaseUrl(config: McpConfig, req: Request): string {
  if (config.publicBaseUrl) return config.publicBaseUrl;
  const xfHost = typeof req.headers['x-forwarded-host'] === 'string'
    ? req.headers['x-forwarded-host'].split(',')[0]?.trim()
    : undefined;
  if (xfHost) {
    const xfProto = typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0]?.trim().toLowerCase()
      : 'https';
    const proto = xfProto === 'http' || xfProto === 'https' ? xfProto : 'https';
    return `${proto}://${xfHost}`.replace(/\/+$/, '');
  }
  return config.erpBaseUrl;
}

/** Streamable HTTP MCP at /mcp. Stateful sessions; the Authorization header is verified per HTTP request. */
export function createMcpApp(config: McpConfig) {
  const app = createMcpExpressApp({ host: config.host });
  const sessions = new Map<string, Session>();
  const erp = createErp(config);

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin || '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Last-Event-ID');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const handler = (req: Request, res: Response) =>
    authContext.run({ authorization: req.headers.authorization }, async () => {
      try {
        try {
          await getSessionToken(config);
        } catch (err) {
          if (err instanceof AuthError) {
            const baseUrl = resolvePublicBaseUrl(config, req);
            res.setHeader(
              'WWW-Authenticate',
              `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`,
            );
            res.status(401).json({
              error: 'unauthorized',
              error_description: err.message,
            });
            return;
          }
          throw err;
        }

        const sid = typeof req.headers['mcp-session-id'] === 'string' ? req.headers['mcp-session-id'] : undefined;
        if (sid && sessions.has(sid)) {
          await sessions.get(sid)!.transport.handleRequest(req, res, req.body);
          return;
        }
        if (!sid && req.method === 'POST' && isInitializeRequest(req.body)) {
          const server = new McpServer({ name: 'dibino-erp-mcp', version: '0.1.0' });
          registerTools(server, erp);
          const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (id) => {
              sessions.set(id, { transport, server });
            },
          });
          transport.onclose = () => {
            if (transport.sessionId) sessions.delete(transport.sessionId);
          };
          await server.connect(transport);
          await transport.handleRequest(req, res, req.body);
          return;
        }
        const notFound = Boolean(sid);
        res.status(notFound ? 404 : 400).json({
          jsonrpc: '2.0',
          error: { code: notFound ? -32001 : -32000, message: notFound ? 'Session not found' : 'Bad Request: Mcp-Session-Id required (or send initialize)' },
          id: null,
        });
      } catch (error) {
        console.error('MCP request error:', error);
        if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    });

  app.post('/mcp', handler);
  app.get('/mcp', handler);
  app.delete('/mcp', handler);
  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'dibino-erp-mcp', erp: config.erpBaseUrl });
  });
  return { app, sessions };
}
