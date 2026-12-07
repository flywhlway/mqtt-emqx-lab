import { defineConfig } from '@playwright/test'

// 端到端测试：默认打到容器里的前端（http://localhost:28130），用系统已安装的 Chrome。
// 这些用例驱动的是真实的整套环境，会创建设备、注入故障、下发指令，所以串行执行。
export default defineConfig({
  testDir: './tests',
  timeout: 150_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: '../../reports/e2e-results.json' }]],
  outputDir: './test-results',
  use: {
    baseURL: process.env.LAB_URL ?? 'http://localhost:28130',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
})
