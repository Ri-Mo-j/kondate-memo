// 既存の保存データを壊さないことの確認
const fs = require('fs');
const path = require('path');
const { test, expect, DISHES, openWith, stored, names } = require('./helpers');
const legacy = fs.readFileSync(path.join(__dirname, 'fixtures/legacy-index.html'), 'utf8');

test('旧版で登録 → 新版で使う → 旧版に戻す、を通してもデータが残る', async ({ page, server }) => {
  server.overrides['index.html'] = legacy;
  await page.goto(server.url);
  await expect(page.locator('#suggestBtn')).toHaveCount(0); // 本当に旧版であること
  for (const [name, tag] of [['カレー', 'ご飯 もの'], ['うどん', '麺']]) {
    await page.locator('#name').fill(name);
    await page.locator('#tags').fill(tag);
    await page.getByRole('button', { name: '登録する' }).tap();
  }
  const before = await stored(page, 'kondate.dishes');
  expect(before).toHaveLength(2);

  delete server.overrides['index.html'];
  await page.reload();
  await expect(names(page)).toHaveText(['カレー', 'うどん']);
  await expect(page.locator('#list .tag')).toHaveText(['ご飯 もの', '麺']);
  expect(await stored(page, 'kondate.dishes')).toEqual(before); // 開いただけでは書き換えない
  await page.getByRole('button', { name: 'カレーを今日つくる' }).tap();
  expect(await stored(page, 'kondate.dishes')).toEqual(before); // 記録しても料理データは変えない

  await page.locator('#addForm summary').tap();
  await page.locator('#name').fill('そば');
  await page.getByRole('button', { name: '登録する' }).tap();

  server.overrides['index.html'] = legacy;
  await page.reload();
  await expect(names(page)).toHaveText(['カレー', 'うどん', 'そば']);
});

test('知らない項目や想定外の要素があっても表示でき、保存しても消えない', async ({ page, server }) => {
  const odd = [null, { id: 1, name: 'タグなし' }, { id: 2, name: '余分あり', tags: ['a'], memo: 'x' }, { id: 9 }];
  await openWith(page, server, { 'kondate.dishes': odd });
  await expect(names(page)).toHaveText(['タグなし', '余分あり']);
  await page.locator('#addForm summary').tap();
  await page.locator('#name').fill('追加');
  await page.getByRole('button', { name: '登録する' }).tap();
  expect((await stored(page, 'kondate.dishes')).slice(0, 4)).toEqual(odd);
});

for (const broken of ['[{"id":1,"name":"途中で切れ', '{"a":1}']) {
  test(`読めないデータは上書き前に退避する: ${broken}`, async ({ page, server }) => {
    await openWith(page, server, { 'kondate.dishes': broken });
    await page.locator('#name').fill('新規');
    await page.getByRole('button', { name: '登録する' }).tap();
    await expect(names(page)).toHaveText(['新規']);
    expect(await page.evaluate(() => localStorage.getItem('kondate.dishes.broken'))).toBe(broken);
  });
}

test('保存に失敗したら知らせて、入力を残す', async ({ page, server }) => {
  await page.goto(server.url);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
  await page.locator('#name').fill('カレー');
  await page.getByRole('button', { name: '登録する' }).tap();
  await expect(page.locator('#toast')).toContainText('保存できませんでした');
  await expect(page.locator('#name')).toHaveValue('カレー');
});

test('バックアップをコピーし、別の端末に読み込める。既存の料理は消えず、二重にもならない', async ({ page, server }) => {
  const log = [{ date: '2026-01-02', dishId: 1 }];
  await openWith(page, server, { 'kondate.dishes': DISHES, 'kondate.log': log });
  await page.evaluate(() => { navigator.clipboard.writeText = async t => { window.copied = t; }; });
  await page.locator('#backup summary').tap();
  await page.getByRole('button', { name: 'データをコピー' }).tap();
  await expect(page.locator('#toast')).toContainText('コピーしました');
  const text = await page.evaluate(() => window.copied);

  const mine = { id: 50, name: '先にあった料理', tags: [] };
  const changed = { ...DISHES[0], name: 'こちらで変更済み' };
  await page.evaluate(d => { localStorage.clear(); localStorage.setItem('kondate.dishes', JSON.stringify(d)); }, [mine, changed]);
  await page.reload();
  await page.locator('#backup summary').tap();
  for (const message of ['2品を追加しました', '新しい料理はありませんでした']) {
    await page.locator('#backupText').fill(text);
    await page.getByRole('button', { name: '読み込む', exact: true }).tap();
    await expect(page.locator('#toast')).toContainText(message);
    expect(await stored(page, 'kondate.dishes')).toEqual([mine, changed, DISHES[1], DISHES[2]]);
    expect(await stored(page, 'kondate.log')).toEqual(log);
  }
});

test('自動コピーできない端末では、手でコピーできるように表示する', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
  await page.locator('#backup summary').tap();
  await page.getByRole('button', { name: 'データをコピー' }).tap();
  await expect(page.locator('#backupText')).toHaveValue(/肉じゃが/);
});

test('不正なバックアップは何も変えずに断る', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await page.locator('#backup summary').tap();
  for (const bad of ['', 'こんにちは', 'null', '[]', '{"app":"kondate-memo"}', '{"dishes":[]}']) {
    await page.locator('#backupText').fill(bad);
    await page.getByRole('button', { name: '読み込む', exact: true }).tap();
    await expect(page.locator('#toast')).toContainText('読み込めませんでした');
    await expect(page.locator('#backupText')).toHaveValue(bad);
  }
  expect(await stored(page, 'kondate.dishes')).toEqual(DISHES);
});
