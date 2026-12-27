const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  retries: 0, // 再実行でたまたま通ることを合格にしない
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { locale: 'ja-JP', timezoneId: 'Asia/Tokyo', screenshot: 'only-on-failure' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    // iPhoneのSafariと同じ系統のエンジン。オフライン試験はService Workerを扱えるChromiumだけで行う
    { name: 'iphone', use: { ...devices['iPhone 15'] }, testIgnore: /pwa\.spec\.js/ },
  ],
});
