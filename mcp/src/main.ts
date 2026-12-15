import { loadConfig } from './config.js';
import { createMcpApp } from './server.js';

try {
  const config = loadConfig();
  const { app } = createMcpApp(config);
  app.listen(config.port, config.host, () => {
    console.log('dibino-erp-mcp listening on http://' + config.host + ':' + config.port + '/mcp');
    console.log('ERP origin: ' + config.erpBaseUrl + (config.accessKey ? ' (service-account mode enabled)' : ''));
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
