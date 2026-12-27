const base = require('@playwright/test');
const { startServer } = require('./server');

// テストごとに専用サーバー(=専用オリジン)を立てる。JavaScriptエラーが出たテストは必ず失敗させる。
const test = base.test.extend({
  server: async ({}, use) => {
    const server = await startServer();
    await use(server);
    await server.stop();
  },
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await use(page);
    base.expect(errors, 'JavaScriptエラー').toEqual([]);
  },
});

const DISHES = [
  { id: 1, name: '肉じゃが', tags: ['和食', '牛'] },
  { id: 2, name: '親子丼', tags: ['和食', '鶏'] },
  { id: 3, name: 'タンドリーチキン', tags: ['鶏'] },
];

// データを入れてから開く(再読み込みでは入れ直さない)
async function openWith(page, server, stored) {
  await page.goto(server.url + 'manifest.webmanifest');
  await page.evaluate(s => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))), stored);
  await page.goto(server.url);
}
const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const names = page => page.locator('#list .name');

module.exports = { test, expect: base.expect, DISHES, openWith, stored, names };
