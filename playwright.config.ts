import { defineConfig, devices } from '@playwright/test';

// e2e runs against a production build made in mode 'e2e': fake sign-in + in-memory Drive (kept in localStorage).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  // service workers are off by default (route mocks + clean state); the PWA spec turns them on
  use: { baseURL: 'http://localhost:4173/research-library/', trace: 'on-first-retry', serviceWorkers: 'block' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'npm run preview:e2e', url: 'http://localhost:4173/research-library/', reuseExistingServer: !process.env.CI },
});
