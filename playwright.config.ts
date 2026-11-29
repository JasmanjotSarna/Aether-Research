import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  // Use a dedicated port: 3000 is often occupied by another local app, and a
  // reused server may not have mock mode compiled in.
  use: {
    baseURL: 'http://localhost:3200',
    headless: true,
  },
  webServer: {
    command: 'npm run dev -- --port 3200',
    url: 'http://localhost:3200',
    reuseExistingServer: true,
    timeout: 60000,
    // Do not force mock mode here: individual UI tests opt in by setting
    // window.process.env.NEXT_PUBLIC_MOCK, while HTTP-error tests must reach
    // (and intercept) the real /api/agent route.
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
      },
    },
  ],
});
