import { defineConfig } from '@playwright/test';

const useAws = process.env.VITE_API_MODE === 'aws';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: process.env.COLDNIGHT_SOFTWARE_GL === '1'
        ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [] },
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173',
    env: { VITE_API_MODE: useAws ? 'aws' : 'local' },
    reuseExistingServer: false,
  },
});
