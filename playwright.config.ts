import { defineConfig, devices } from '@playwright/test';

// e2e runs against the production build (vite preview), with fake auth + in-memory Drive from Phase 1 on.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173/research-library/', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/research-library/', reuseExistingServer: !process.env.CI },
});
