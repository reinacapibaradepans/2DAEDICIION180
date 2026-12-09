import { defineConfig } from '@playwright/test';

const external = process.env.AWARDS_BROWSER_URL;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  timeout: 25000,
  workers: 2,
  use: {
    baseURL: external || 'http://127.0.0.1:3000',
    launchOptions: process.env.AWARDS_CHROMIUM ? { executablePath: process.env.AWARDS_CHROMIUM, args: ['--no-sandbox'] } : {}
  },
  webServer: external ? undefined : {
    command: 'npm run build:demo && npm run preview -- --host 127.0.0.1',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: true,
    timeout: 30000
  }
});
