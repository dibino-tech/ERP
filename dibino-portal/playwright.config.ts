import { defineConfig, devices } from '@playwright/test';
import { USERS } from './e2e/fixture';

const PORT = 3210;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'retain-on-failure',
    ...(process.env.PLAYWRIGHT_CHROME_PATH ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx next start --hostname 127.0.0.1 --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: 'production',
      MONGODB_URI: process.env.MONGODB_URI ?? '',
      MONGODB_DB: process.env.MONGODB_DB ?? 'dibino_portal_e2e',
      AUTH_SESSION_SECRET: 'e2e-only-session-secret-0123456789-abcdefghij',
      VAULT_ENCRYPTION_KEY: 'e2e-only-vault-key-0123456789-abcdefghijklmnop',
      AUTH_COOKIE_INSECURE: '1',
      PORTAL_USERS_JSON: JSON.stringify(USERS),
    },
  },
});