import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3101",
    headless: true,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME_PATH || "/usr/bin/google-chrome",
      args: ["--no-sandbox"],
    },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node dist/server/index.js",
    port: 3101,
    reuseExistingServer: false,
    env: {
      APP_MODE: "demo",
      PORT: "3101",
      APP_ORIGIN: "http://127.0.0.1:3101",
      RH_USER: "rh",
      RH_PASSWORD: "teste-browser-123",
      SESSION_SECRET: "teste-isolado-browser-session-1234567890",
      DATA_DIR: `.data/browser-tests-${process.pid}`,
      NODE_ENV: "development",
    },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
