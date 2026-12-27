// 毎日の操作の確認
const { test, expect, DISHES, openWith, stored, names } = require('./helpers');
const chip = (page, name) => page.locator('#filter').getByRole('button', { name, exact: true });

test('はじめて開いて、タグ付きで料理を登録し、再読み込みしても残る', async ({ page, server }) => {
  await page.goto(server.url);
  await expect(page.locator('#list')).toContainText('まだ登録がありません');
  await page.locator('#name').fill(' 肉じゃが ');
  await page.locator('#tags').fill('むね 肉');
  await page.locator('#tags').press('Enter');
  await page.locator('#tags').fill('間違い');
  await page.locator('#tags').press('Enter');
  await page.getByRole('button', { name: '間違い を削除' }).tap();
  await page.locator('#tags').fill('和食'); // Enterを押し忘れたタグも保存される
  await page.getByRole('button', { name: '登録する' }).tap();
  await page.reload();
  await expect(names(page)).toHaveText(['肉じゃが']);
  await expect(page.locator('#list .tag')).toHaveText(['むね 肉', '和食']);
});

test('料理名なしでは登録できない', async ({ page, server }) => {
  await page.goto(server.url);
  page.on('dialog', d => d.accept());
  await page.getByRole('button', { name: '登録する' }).tap();
  expect(await stored(page, 'kondate.dishes')).toBeNull();
});

test('Issue #3: タグを選ぶとAND条件で絞り込み、クリアで全件に戻る', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await expect(page.locator('#filter button')).toHaveText(['和食', '牛', '鶏']); // 重複なし・クリアは選択中だけ
  await chip(page, '鶏').tap();
  await expect(names(page)).toHaveText(['親子丼', 'タンドリーチキン']);
  await expect(chip(page, '鶏')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, '和食').tap();
  await expect(names(page)).toHaveText(['親子丼']);
  await chip(page, '鶏').tap();
  await expect(names(page)).toHaveText(['肉じゃが', '親子丼']);
  await chip(page, 'クリア').tap();
  await expect(names(page)).toHaveCount(3);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
});

test('絞り込みは保存せず、起動時は全件を表示する', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await chip(page, '牛').tap();
  await expect(names(page)).toHaveCount(1);
  await page.reload();
  await expect(names(page)).toHaveCount(3);
});

test('絞り込み中でも、登録した料理は見え、最後の1品を消しても行き止まりにならない', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await chip(page, '牛').tap();
  await page.getByRole('button', { name: '肉じゃがを削除' }).tap();
  await expect(names(page)).toHaveText(['親子丼', 'タンドリーチキン']);
  await chip(page, '和食').tap();
  await page.locator('#addForm summary').tap();
  await page.locator('#name').fill('パスタ');
  await page.getByRole('button', { name: '登録する' }).tap();
  await expect(names(page)).toHaveText(['親子丼', 'タンドリーチキン', 'パスタ']);
});

test('今日の献立を選んで取り消せる。記録は再読み込みしても残る', async ({ page, server }) => {
  await page.clock.setFixedTime(new Date('2026-03-10T00:30:00+09:00')); // UTCではまだ前日
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await expect(page.locator('#todayTitle')).toHaveText('今日の献立 3月10日(火)');
  await page.getByRole('button', { name: '親子丼を今日つくる' }).tap();
  await expect(page.locator('#todayList .name')).toHaveText(['親子丼']);
  expect(await stored(page, 'kondate.log')).toEqual([{ date: '2026-03-10', dishId: 2 }]);
  await page.reload();
  await expect(page.locator('#todayList .name')).toHaveText(['親子丼']);
  await page.getByRole('button', { name: '親子丼を今日の献立から取り消す' }).tap();
  await expect(page.locator('#todayEmpty')).toBeVisible();
  expect(await stored(page, 'kondate.log')).toEqual([]);
});

test('開いたまま翌日になっても、画面に戻れば今日の表示に切り替わる', async ({ page, server }) => {
  await page.clock.setFixedTime(new Date('2026-03-10T20:00:00+09:00'));
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await page.getByRole('button', { name: '親子丼を今日つくる' }).tap();
  await page.clock.setFixedTime(new Date('2026-03-11T07:00:00+09:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#todayTitle')).toContainText('3月11日');
  await expect(page.locator('#todayEmpty')).toBeVisible();
  await expect(page.locator('#list li', { hasText: '親子丼' })).toContainText('前回:昨日');
});

test('おまかせは、しばらくつくっていない料理から順に出す', async ({ page, server }) => {
  await page.clock.setFixedTime(new Date('2026-03-10T18:00:00+09:00'));
  await openWith(page, server, {
    'kondate.dishes': DISHES,
    'kondate.log': [{ date: '2026-03-01', dishId: 1 }, { date: '2026-02-01', dishId: 1 }, { date: '2026-02-20', dishId: 2 }],
  });
  const name = page.locator('#suggestName');
  await page.getByRole('button', { name: 'おまかせで選ぶ' }).tap();
  await expect(name).toHaveText('タンドリーチキン'); // 記録なし
  await page.getByRole('button', { name: 'ほかの候補' }).tap();
  await expect(name).toHaveText('親子丼');
  await page.getByRole('button', { name: 'ほかの候補' }).tap();
  await expect(name).toHaveText('肉じゃが');
  await expect(page.locator('#suggestInfo')).toHaveText('前回:9日前');
  await page.getByRole('button', { name: 'ほかの候補' }).tap();
  await expect(name).toHaveText('タンドリーチキン');
  await page.getByRole('button', { name: 'これにする' }).tap();
  await expect(page.locator('#todayList .name')).toHaveText(['タンドリーチキン']);
  await expect(page.locator('#suggestion')).toBeHidden();
});

test('おまかせは絞り込み中の料理から選び、候補がなければボタンを出さない', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await chip(page, '牛').tap();
  await page.getByRole('button', { name: 'おまかせで選ぶ' }).tap();
  await expect(page.locator('#suggestName')).toHaveText('肉じゃが');
  await expect(page.getByRole('button', { name: 'ほかの候補' })).toBeHidden();
  await page.getByRole('button', { name: 'これにする' }).tap();
  await expect(page.getByRole('button', { name: 'おまかせで選ぶ' })).toBeHidden();
});

test('間違えて削除しても、順番も記録も元に戻せる', async ({ page, server }) => {
  await openWith(page, server, { 'kondate.dishes': DISHES });
  await page.getByRole('button', { name: '親子丼を今日つくる' }).tap();
  await page.getByRole('button', { name: '親子丼を削除' }).tap();
  await expect(names(page)).toHaveText(['肉じゃが', 'タンドリーチキン']);
  await page.getByRole('button', { name: '削除を戻す' }).tap();
  expect(await stored(page, 'kondate.dishes')).toEqual(DISHES);
  await expect(page.locator('#todayList .name')).toHaveText(['親子丼']);
});

for (const width of [320, 390]) {
  test(`幅${width}pxで横にはみ出さず、ボタンは44px以上`, async ({ page, server }) => {
    await page.setViewportSize({ width, height: 640 });
    const long = 'とても長い名前の料理'.repeat(6), latin = 'a'.repeat(80);
    await openWith(page, server, { 'kondate.dishes': [...DISHES, { id: 4, name: long, tags: [long, latin] }, { id: 5, name: latin, tags: [] }] });
    await page.locator('#addForm summary').tap();
    await page.locator('#backup summary').tap();
    await page.locator('#tags').fill(latin);
    await page.locator('#tags').press('Enter');
    await page.getByRole('button', { name: `${latin}を今日つくる` }).tap();
    await page.getByRole('button', { name: 'おまかせで選ぶ' }).tap();
    await chip(page, '和食').tap();
    await chip(page, 'クリア').tap();
    await page.getByRole('button', { name: '肉じゃがを削除' }).tap();
    const problems = await page.evaluate(() => [...document.querySelectorAll('button, summary, input, textarea, .name, .tag')]
      .filter(e => e.offsetParent !== null || e.closest('.toast:not([hidden])'))
      .map(e => ({ text: e.id || e.textContent.slice(0, 20), tap: e.matches('button, summary, input, textarea'), r: e.getBoundingClientRect() }))
      .filter(({ tap, r }) => r.width && (r.left < 0 || r.right > innerWidth || (tap && (r.width < 44 || r.height < 44)))));
    expect(problems).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
