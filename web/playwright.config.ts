import { defineConfig, devices } from '@playwright/test'

// End-to-end tests: the built site (vite preview) against a local Supabase with test data.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /backup\.spec/ },
    // replaces the whole database, so it runs alone after the rest
    { name: 'backup', use: { ...devices['Desktop Chrome'] }, testMatch: /backup\.spec/, dependencies: ['desktop'] },
  ],
  webServer: { command: 'npx vite preview --port 4173 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 60_000 },
})
