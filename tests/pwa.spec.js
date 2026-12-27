// ホーム画面への追加と、オフライン起動の確認
const fs = require('fs');
const path = require('path');
const { test, expect, DISHES, openWith, names } = require('./helpers');
const legacy = fs.readFileSync(path.join(__dirname, 'fixtures/legacy-index.html'), 'utf8');

async function install(page, server) {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
}

test('ホーム画面に追加できる条件を満たす', async ({ page, server }) => {
  await install(page, server);
  const cdp = await page.context().newCDPSession(page);
  const { errors, url } = await cdp.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  const manifest = await (await page.request.get(url)).json();
  expect(manifest.display).toBe('standalone');
  expect(new URL(manifest.start_url, url).href).toBe(server.url);
  expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);
  const icons = manifest.icons.map(i => [new URL(i.src, url).href, i.sizes]);
  icons.push([await page.locator('link[rel="apple-touch-icon"]').evaluate(l => l.href), '180x180']);
  for (const [src, sizes] of icons) {
    const png = await (await page.request.get(src)).body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
  }
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.filter(e => e.errorId !== 'in-incognito')).toEqual([]);
});

test('サーバーに一切つながらなくても起動し、登録もできる', async ({ page, server }) => {
  await install(page, server);
  await server.stop();
  await page.goto('about:blank');
  for (const url of [server.url, server.url + '?utm=1', server.url + 'index.html']) {
    await page.goto(url);
    await expect(names(page)).toHaveCount(3);
  }
  await page.locator('#addForm summary').tap();
  await page.locator('#name').fill('圏外カレー');
  await page.getByRole('button', { name: '登録する' }).tap();
  await page.reload();
  await expect(names(page)).toHaveCount(4);
});

test('電波が弱く応答がないときも、保存済みの画面で起動する', async ({ page, server }) => {
  await install(page, server);
  server.overrides['index.html'] = 'hang';
  await page.reload({ timeout: 10000 });
  await expect(names(page)).toHaveCount(3);
});

test('新しい版を公開したら、次に開いたときに反映され、オフラインでも新しい版になる', async ({ page, server }) => {
  await install(page, server);
  server.overrides['index.html'] = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').replace('<h1>献立メモ', '<h1>新しい版');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('新しい版');
  await server.stop();
  await page.reload();
  await expect(page.locator('h1')).toHaveText('新しい版');
});

test('このPRを取り消して旧版に戻しても、旧版が正しく表示されデータも残る', async ({ page, server }) => {
  await install(page, server);
  Object.assign(server.overrides, { 'index.html': legacy, 'sw.js': null, 'manifest.webmanifest': null });
  await page.reload();
  await expect(page.locator('#suggestBtn')).toHaveCount(0);
  await expect(names(page)).toHaveCount(3);
});

test('同じドメインの他アプリのキャッシュを消さない', async ({ page, server }) => {
  await page.goto(server.url + 'manifest.webmanifest');
  await page.evaluate(() => Promise.all(['other-app', 'kondate-memo-old'].map(k => caches.open(k))));
  await install(page, server);
  await expect.poll(() => page.evaluate(() => caches.keys().then(k => k.sort()))).toEqual(['kondate-memo-v1', 'other-app']);
});
