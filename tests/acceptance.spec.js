// 実装の経緯を知らない検証者が、要件から書いた受け入れテスト。
const http = require('http');
const fs = require('fs');
const path = require('path');
const { test, expect, DISHES, openWith, stored, names } = require('./helpers');
const legacy = fs.readFileSync(path.join(__dirname, 'fixtures/legacy-index.html'), 'utf8');

const D = 'kondate.dishes', L = 'kondate.log';
const chip = (page, name) => page.locator('#filter').getByRole('button', { name, exact: true });
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const undoAll = async page => { // 「削除を戻す」が出ている限り押し続ける
  for (let i = 0; i < 10 && await btn(page, '削除を戻す').isVisible(); i++) await btn(page, '削除を戻す').tap();
};
// 一番下までスクロールしても、お知らせの下に隠れて押せない操作の一覧
const coveredAtBottom = page => page.evaluate(() => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const toast = document.querySelector('#toast').getBoundingClientRect();
  return [...document.querySelectorAll('button, summary, input, textarea')]
    .filter(e => !e.closest('#toast') && e.checkVisibility())
    .filter(e => e.getBoundingClientRect().bottom > toast.top + 1)
    .map(e => e.getAttribute('aria-label') || e.textContent);
});
const many = (n, tagsOf = i => [`タグ${i}`]) => Array.from({ length: n }, (_, i) => ({ id: 1000 + i, name: `料理${i}`, tags: tagsOf(i) }));

test.describe('タグ絞り込み', () => {
  test('ONにすると背景色と文字色が変わり、OFFで元の色に戻る', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    const look = () => chip(page, '鶏').evaluate(e => { const s = getComputedStyle(e); return [s.backgroundColor, s.color]; });
    const off = await look();
    await chip(page, '鶏').tap();
    const on = await look();
    expect(on[0]).not.toBe(off[0]);
    expect(on[1]).not.toBe(off[1]);
    await chip(page, '鶏').tap();
    expect(await look()).toEqual(off);
    await expect(btn(page, 'クリア')).toHaveCount(0);
  });

  test('特殊文字のタグや料理名も文字どおり表示・絞り込みできる', async ({ page, server }) => {
    const tags = ['__proto__', 'constructor', '<img src=x onerror="document.title=1">', '"\'&amp;', 'むね 肉', '👨‍👩‍👧', 'クリア'];
    await openWith(page, server, { [D]: tags.map((t, i) => ({ id: i, name: `<b>${t}</b>`, tags: [t, '共通'] })) });
    await expect(page.locator('#filter button')).toHaveText([tags[0], '共通', ...tags.slice(1)]);
    for (const [i, t] of tags.entries()) {
      await page.locator('#filter button').nth(i ? i + 1 : 0).tap();
      await expect(names(page)).toHaveText([`<b>${t}</b>`]);
      await page.locator('#filter button').nth(i ? i + 1 : 0).tap();
    }
    await expect(page).toHaveTitle('献立メモ');
    await expect(names(page)).toHaveCount(tags.length);
  });

  test('両立しない組み合わせでも、クリアで全件に戻れる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await chip(page, '牛').tap();
    await chip(page, '鶏').tap();
    await expect(names(page)).toHaveCount(0);
    await expect(btn(page, 'おまかせで選ぶ')).toBeHidden();
    await btn(page, 'クリア').tap();
    await expect(names(page)).toHaveCount(3);
    await expect(btn(page, 'おまかせで選ぶ')).toBeVisible();
  });

  test('100品・60タグでもはみ出さず、絞り込みと解除ができる', async ({ page, server }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openWith(page, server, { [D]: many(100, i => [`タグ${i % 60}`, '共通']) });
    await expect(page.locator('#filter button')).toHaveCount(61);
    await chip(page, 'タグ39').tap();
    await expect(names(page)).toHaveText(['料理39', '料理99']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await btn(page, 'クリア').tap();
    await expect(names(page)).toHaveCount(100);
  });
});

test.describe('今日の献立', () => {
  test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2026-03-01T07:00:00+09:00')));

  test('選んで取り消すと、前回作った日の表示と記録が元に戻る(月またぎ)', async ({ page, server }) => {
    const log = [{ date: '2026-02-28', dishId: 1 }, { date: '2025-03-01', dishId: 2 }];
    await openWith(page, server, { [D]: DISHES, [L]: log });
    const row = name => page.locator('#list li', { hasText: name });
    await expect(row('肉じゃが')).toContainText('前回:昨日');
    await expect(row('親子丼')).toContainText('前回:365日前');
    await expect(row('タンドリーチキン')).not.toContainText('前回');
    await btn(page, '肉じゃがを今日つくる').tap();
    await btn(page, '親子丼を今日つくる').tap();
    await expect(page.locator('#todayList .name')).toHaveText(['肉じゃが', '親子丼']);
    await btn(page, '肉じゃがを今日の献立から取り消す').tap();
    await btn(page, '親子丼を今日の献立から取り消す').tap();
    await expect(row('肉じゃが')).toContainText('前回:昨日');
    expect(await stored(page, L)).toEqual(log);
  });

  test('提案中に、その料理を消す・絞り込みで外す・やめる、をしても別の料理が記録されない', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await btn(page, 'おまかせで選ぶ').tap();
    await expect(page.locator('#suggestName')).toHaveText('肉じゃが');
    await btn(page, '肉じゃがを削除').tap();
    await expect(page.locator('#suggestion')).toBeHidden();
    await btn(page, 'おまかせで選ぶ').tap();
    await btn(page, 'ほかの候補').tap();
    await expect(page.locator('#suggestName')).toHaveText('タンドリーチキン');
    await chip(page, '和食').tap();
    await expect(page.locator('#suggestion')).toBeHidden();
    await btn(page, 'おまかせで選ぶ').tap();
    await btn(page, 'やめる').tap();
    await expect(page.locator('#todayEmpty')).toBeVisible();
    expect(await stored(page, L)).toBeNull();
  });

  test('端末の時計がずれて未来の日付の記録があっても、前回の日付表示は壊れない', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES, [L]: [{ date: '2026-02-27', dishId: 1 }, { date: '2027-01-01', dishId: 1 }] });
    await expect(page.locator('#list li', { hasText: '肉じゃが' })).toContainText('前回:2日前');
  });

  test('絞り込み中でも、今日の献立は隠れない', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES, [L]: [{ date: '2026-03-01', dishId: 1 }] });
    await chip(page, '鶏').tap();
    await expect(names(page)).toHaveCount(2);
    await expect(page.locator('#todayList .name')).toHaveText(['肉じゃが']);
  });
});

test.describe('削除の取り消し', () => {
  test('続けて2品消しても、両方とも元に戻せる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await btn(page, '肉じゃがを削除').tap();
    await btn(page, '親子丼を削除').tap();
    await undoAll(page);
    expect(await stored(page, D)).toEqual(DISHES);
  });

  test('削除を同じ場所で二度押ししても、消えた料理をすべて元に戻せる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    const b = await btn(page, '肉じゃがを削除').boundingBox();
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await undoAll(page);
    expect(await stored(page, D)).toEqual(DISHES);
  });

  test('削除の直後に別の料理を登録しても、削除を元に戻せる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await page.locator('#addForm summary').tap();
    await page.locator('#name').fill('そば');
    await btn(page, '親子丼を削除').tap();
    await btn(page, '登録する').tap();
    await expect(names(page)).toContainText(['そば']);
    await undoAll(page);
    await expect(names(page).filter({ hasText: '親子丼' })).toHaveCount(1);
  });

  test('絞り込み中に最後の1品を消しても元に戻せる', async ({ page, server }) => {
    await openWith(page, server, { [D]: [DISHES[0]] });
    await chip(page, '牛').tap();
    await btn(page, '肉じゃがを削除').tap();
    await expect(page.locator('#list')).toContainText('まだ登録がありません');
    await btn(page, '削除を戻す').tap();
    await expect(names(page)).toHaveText(['肉じゃが']);
    expect(await stored(page, D)).toEqual([DISHES[0]]);
  });
});

test.describe('スマホの画面', () => {
  for (const open of [false, true]) {
    test(`料理名が長めでも、削除のお知らせが一番下の操作を隠さない(バックアップ欄を${open ? '開いた' : '閉じた'}状態)`, async ({ page, server }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const name = '鶏むね肉とブロッコリーのガーリックバター醤油炒め、お弁当用に多めに作る';
      await openWith(page, server, { [D]: [...DISHES, { id: 4, name, tags: [] }] });
      if (open) await page.locator('#backup summary').tap();
      await btn(page, `${name}を削除`).tap();
      await expect(btn(page, '削除を戻す')).toBeVisible();
      expect(await coveredAtBottom(page)).toEqual([]);
    });
  }

  test('とても長い料理名を消しても、お知らせが画面をふさがず「削除を戻す」が押せる', async ({ page, server }) => {
    await page.setViewportSize({ width: 390, height: 340 }); // キーボード表示時相当
    const name = '長い名前'.repeat(60);
    await openWith(page, server, { [D]: [{ id: 4, name, tags: [] }, ...DISHES] });
    await btn(page, `${name}を削除`).tap();
    const box = await page.locator('#toast').boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.height).toBeLessThanOrEqual(170); // 画面の半分まで
    await btn(page, '削除を戻す').tap();
    await expect(names(page)).toHaveCount(4);
  });

  test('手動コピーの案内が出ている間も、読み込むボタンを隠さない', async ({ page, server }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openWith(page, server, { [D]: DISHES });
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
    await page.locator('#backup summary').tap();
    await btn(page, 'データをコピー').tap();
    await expect(page.locator('#toast')).toContainText('コピーできませんでした');
    expect(await coveredAtBottom(page)).toEqual([]);
  });

  test('低い画面で続けて登録しても、お知らせに邪魔されない', async ({ page, server }) => {
    await page.setViewportSize({ width: 360, height: 300 });
    await page.goto(server.url);
    for (const n of ['一品目', '二品目', '三品目']) {
      await page.locator('#name').fill(n);
      await page.locator('#tags').fill('汁物');
      await btn(page, '登録する').tap({ timeout: 2000 });
    }
    await expect(names(page)).toHaveText(['一品目', '二品目', '三品目']);
    await expect(page.locator('#filter button')).toHaveText(['汁物']);
  });

  test('長い一覧の途中で「今日つくる」を押しても、見ていた場所がずれない', async ({ page, server }) => {
    await openWith(page, server, { [D]: many(60) });
    await btn(page, '料理20を今日つくる').tap();
    const row = page.locator('#list li', { has: page.getByText('料理30', { exact: true }) });
    await row.scrollIntoViewIfNeeded();
    const before = (await row.boundingBox()).y;
    await btn(page, '料理30を今日つくる').tap();
    await expect(row).toContainText('今日つくる');
    await page.waitForTimeout(100);
    expect(Math.abs((await row.boundingBox()).y - before)).toBeLessThan(22);
  });

  test('日本語変換を確定するEnterでは、タグを確定しない', async ({ page, server }) => {
    await page.goto(server.url);
    await page.locator('#tags').fill('わしょく');
    await page.locator('#tags').evaluate(e => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true })));
    await expect(page.locator('#tags')).toHaveValue('わしょく');
    await expect(page.locator('#pendingTags .chip')).toHaveCount(0);
  });
});

test.describe('データ', () => {
  test('特殊文字を含むデータを、コピーした文字だけで空の端末に完全に移せる', async ({ page, server }) => {
    await page.clock.setFixedTime(new Date('2026-03-01T07:00:00+09:00'));
    const dishes = [{ id: 1, name: '"改行\n\\ </script>\u2028 🍛', tags: ['むね 肉', '<b>'], memo: '将来の項目' }, ...many(80)];
    const log = [{ date: '2026-02-20', dishId: 1 }, { date: '2026-03-01', dishId: 1000 }];
    await openWith(page, server, { [D]: dishes, [L]: log });
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.copied = t; } } }));
    await page.locator('#backup summary').tap();
    await btn(page, 'データをコピー').tap();
    const text = await page.evaluate(() => window.copied);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#backup summary').tap();
    await page.locator('#backupText').fill(`\n ${text} \n`); // メモアプリ経由で前後に空白が付く
    await btn(page, '読み込む').tap();
    await expect(names(page)).toHaveCount(81);
    expect(await stored(page, D)).toEqual(dishes);
    expect(await stored(page, L)).toEqual(log);
    await expect(page.locator('#todayList .name')).toHaveText(['料理0']);
  });

  test('読めないデータが2回できても、どちらも消さずに残す', async ({ page, server }) => {
    await openWith(page, server, { [D]: '[{"id":1,"name":"新しい途中', [D + '.broken']: '[{"id":1,"name":"前回の' });
    if (!await page.locator('#name').isVisible()) await page.locator('#addForm summary').tap();
    await page.locator('#name').fill('カレー');
    await btn(page, '登録する').tap();
    const all = await page.evaluate(() => Object.values({ ...localStorage }));
    expect(all).toContain('[{"id":1,"name":"前回の');
    expect(all).toContain('[{"id":1,"name":"新しい途中');
  });

  test('新版で登録・削除・取り消し・読み込みをした後、旧版で表示・登録・削除でき、新版に戻しても使える', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await btn(page, '親子丼を今日つくる').tap();
    await btn(page, '肉じゃがを削除').tap();
    await btn(page, '削除を戻す').tap();
    await page.locator('#backup summary').tap();
    await page.locator('#backupText').fill(JSON.stringify({ app: 'kondate-memo', version: 1, dishes: [{ id: 77, name: '移した料理', tags: ['x'] }], log: [] }));
    await btn(page, '読み込む').tap();
    server.overrides['index.html'] = legacy;
    await page.reload();
    await expect(page.locator('#suggestBtn')).toHaveCount(0);
    await expect(names(page)).toHaveText(['肉じゃが', '親子丼', 'タンドリーチキン', '移した料理']);
    await page.locator('#list li', { hasText: '肉じゃが' }).getByRole('button').tap();
    await page.locator('#name').fill('旧版で登録');
    await btn(page, '登録する').tap();
    delete server.overrides['index.html'];
    await page.reload();
    await expect(names(page)).toHaveText(['親子丼', 'タンドリーチキン', '移した料理', '旧版で登録']);
    await expect(page.locator('#todayList .name')).toHaveText(['親子丼']);
  });

  test('別タブでの変更が反映され、古い画面の操作で消えない', async ({ page, server, context }) => {
    await openWith(page, server, { [D]: DISHES });
    const other = await context.newPage();
    await other.goto(server.url);
    await other.locator('#addForm summary').tap();
    await other.locator('#name').fill('別タブの料理');
    await btn(other, '登録する').tap();
    await expect(names(page)).toHaveCount(4);
    await btn(page, '肉じゃがを削除').tap();
    await expect(names(other)).toHaveText(['親子丼', 'タンドリーチキン', '別タブの料理']);
  });
});

test.describe('削除を戻す(積み重ね)', () => {
  const add = async (page, name) => {
    if (!await page.locator('#name').isVisible()) await page.locator('#addForm summary').tap();
    await page.locator('#name').fill(name);
    await btn(page, '登録する').tap();
  };

  test('絞り込み中の連続削除・途中の登録・想定外の要素があっても、新しい順に正しい位置へ戻る', async ({ page, server }) => {
    const before = [null, ...DISHES, { id: 4, name: '冷奴', tags: ['和食'] }];
    await openWith(page, server, { [D]: before });
    await chip(page, '和食').tap();
    await btn(page, '親子丼を削除').tap();
    await btn(page, '肉じゃがを削除').tap();
    await add(page, 'そば');
    await btn(page, '冷奴を削除').tap();
    const order = [];
    for (let i = 0; i < 3; i++) {
      await btn(page, '削除を戻す').tap();
      order.push((await stored(page, D)).filter(Boolean).map(d => d.name));
    }
    expect(order).toEqual([
      ['タンドリーチキン', '冷奴', 'そば'],
      ['肉じゃが', 'タンドリーチキン', '冷奴', 'そば'],
      ['肉じゃが', '親子丼', 'タンドリーチキン', '冷奴', 'そば'],
    ]);
    expect((await stored(page, D)).slice(0, 5)).toEqual(before);
    await expect(btn(page, '削除を戻す')).toBeHidden();
  });

  test('戻す途中で保存に失敗しても、もう一度押せば戻せる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await btn(page, '肉じゃがを削除').tap();
    await btn(page, '親子丼を削除').tap();
    await page.evaluate(() => { window.realSet = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('quota'); }; });
    await btn(page, '削除を戻す').tap();
    await expect(page.locator('#toast')).toContainText('保存できませんでした');
    await page.evaluate(() => { Storage.prototype.setItem = window.realSet; });
    await undoAll(page);
    expect(await stored(page, D)).toEqual(DISHES);
  });

  test('お知らせが消えた後の別のお知らせに、古い「削除を戻す」は出ない', async ({ page, server }) => {
    await page.clock.install();
    await openWith(page, server, { [D]: DISHES });
    await btn(page, '肉じゃがを削除').tap();
    await page.clock.runFor(5000);
    await btn(page, '親子丼を削除').tap(); // ここから数え直す
    await page.clock.runFor(5000);
    await expect(btn(page, '削除を戻す')).toBeVisible();
    await page.clock.runFor(60000);
    await expect(page.locator('#toast')).toBeHidden();
    await add(page, 'そば');
    await expect(page.locator('#toast')).toContainText('登録しました');
    await expect(btn(page, '削除を戻す')).toBeHidden();
    await expect(names(page)).toHaveText(['タンドリーチキン', 'そば']);
  });

  test('削除した料理をバックアップから読み込んだ後に「削除を戻す」を押しても、二重にならない', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await page.locator('#backup summary').tap();
    await page.locator('#backupText').fill(JSON.stringify({ app: 'kondate-memo', version: 1, dishes: DISHES, log: [] }));
    await btn(page, '親子丼を削除').tap();
    await btn(page, '読み込む').tap();
    await expect(names(page)).toHaveCount(3);
    await undoAll(page);
    expect((await stored(page, D)).map(d => d.id).sort()).toEqual([1, 2, 3]);
  });

  test('「削除を戻す」を1回多く押しても、下にある別の料理を消さない', async ({ page, server }) => {
    await openWith(page, server, { [D]: many(40, () => []) });
    await btn(page, '料理0を削除').tap();
    await btn(page, '料理1を削除').tap();
    const b = await btn(page, '削除を戻す').boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    // お知らせの下に、どれかの「削除」が重なる位置までスクロールしておく
    await page.evaluate(y => {
      const r = document.querySelectorAll('#list .del')[20].getBoundingClientRect();
      scrollBy(0, r.top + r.height / 2 - y);
    }, y);
    for (let i = 0; i < 3; i++) await page.touchscreen.tap(x, y);
    expect((await stored(page, D)).map(d => d.name)).toEqual(many(40).map(d => d.name));
  });
});

test.describe('位置の補正', () => {
  const y = (page, name) => page.locator('#list li', { has: page.getByText(name, { exact: true }) }).evaluate(e => e.getBoundingClientRect().top);

  test('一覧の途中で削除・戻す・別の行の「今日つくる」をしても、上の行の位置が変わらない', async ({ page, server }) => {
    await openWith(page, server, { [D]: many(60, i => [`長めの名前のタグ${i}`]) }); // 削除でタグのチップも減る
    await btn(page, '料理30を削除').scrollIntoViewIfNeeded();
    const before = await y(page, '料理29');
    for (const name of ['料理30を削除', '料理31を削除', '削除を戻す', '削除を戻す', '料理31を今日つくる', '料理30を今日つくる']) {
      await btn(page, name).evaluate(e => e.click()); // Playwrightの自動スクロールを挟まない
      expect(Math.abs(await y(page, '料理29') - before), name).toBeLessThan(3);
    }
  });

  test('一番上にいるときは、選んだ料理が「今日の献立」に見えたままになる', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await btn(page, '親子丼を今日つくる').tap();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(btn(page, '親子丼を今日の献立から取り消す')).toBeInViewport();
  });
});

test.describe('不安定な通信', () => {
  // Service Workerを使うため、tests/pwa.spec.js と同じくChromiumだけで行う
  test.skip(({ browserName }) => browserName !== 'chromium', 'Service WorkerはChromiumで確認する');

  // 本体サーバーの前に置く中継。mode で画面本体の通信だけを不安定にする
  const flaky = test.extend({
    relay: async ({ server }, use) => {
      const relay = { mode: 'ok' };
      const s = http.createServer(async (req, res) => {
        const r = await fetch(new URL(req.url, server.url));
        const body = Buffer.from(await r.arrayBuffer());
        const page = new URL(req.url, server.url).pathname === '/kondate-memo/';
        if (page && relay.mode === '500') { res.writeHead(500, { 'Content-Type': 'text/html' }).end('error'); return; }
        res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'text/plain', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
        if (!page || relay.mode === 'ok') { res.end(body); return; }
        res.write(body.subarray(0, body.length / 2));
        if (relay.mode === 'cut') setTimeout(() => res.destroy(), 100); // 'stall' は途中で止まったまま
      });
      await new Promise(r => s.listen(0, '127.0.0.1', r));
      relay.url = `http://127.0.0.1:${s.address().port}/kondate-memo/`;
      await use(relay);
      await new Promise(r => { s.close(r); s.closeAllConnections(); });
    },
  });

  for (const [mode, label] of [['cut', '受信の途中で切れても'], ['stall', '受信の途中で止まっても'], ['500', 'サーバーがエラーを返しても']]) {
    flaky(`${label}、保存済みの画面で起動し、復旧後も使える`, async ({ page, relay }) => {
      await openWith(page, relay, { [D]: DISHES });
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      relay.mode = mode;
      for (let i = 0; i < 2; i++) { // 壊れた応答を保存していないことも見る
        await page.goto('about:blank');
        await page.goto(relay.url, { timeout: 8000 }).catch(() => {});
        await expect(names(page)).toHaveCount(3);
      }
      relay.mode = 'ok';
      await page.goto(relay.url);
      await expect(names(page)).toHaveCount(3);
    });
  }

  test('sw.jsを消して旧版に戻し、再び新版を公開しても、毎回その版が表示されデータも残る', async ({ page, server }) => {
    await openWith(page, server, { [D]: DISHES });
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    Object.assign(server.overrides, { 'index.html': legacy, 'sw.js': null, 'manifest.webmanifest': null });
    await page.reload();
    await expect(page.locator('#suggestBtn')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#suggestBtn')).toHaveCount(0);
    await expect(names(page)).toHaveCount(3);
    // 再び新版を公開したら新版になる
    for (const k of Object.keys(server.overrides)) delete server.overrides[k];
    await page.reload();
    await expect(page.locator('#suggestBtn')).toHaveCount(1);
    await expect(names(page)).toHaveCount(3);
  });
});
