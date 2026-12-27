// オフライン起動用。通信できるときは常に最新を表示し、できないときだけ保存済みを使う。
// 同じドメイン(github.io)の他アプリと混ざらないよう、キャッシュ名は必ず PREFIX で始める。
const PREFIX = 'kondate-memo-';
const CACHE = PREFIX + 'v1';
const ASSETS = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
const URLS = ASSETS.map(a => new URL(a, self.registration.scope).href);
const TIMEOUT = 3000; // 電波が弱いとき、保存済みの表示に切り替えるまでの時間

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(URLS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  url.search = url.hash = '';
  const key = url.href.replace(/\/index\.html$/, '/');
  if (!URLS.includes(key)) return;

  const network = fetch(e.request).then(async res => {
    await res.clone().blob(); // 受信の途中で切れた応答は、失敗として扱う
    // 保存に失敗しても(容量不足など)、表示は止めない
    if (res.ok) await caches.open(CACHE).then(c => c.put(key, res.clone())).catch(() => {});
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  e.respondWith((async () => {
    const cached = await (await caches.open(CACHE)).match(key);
    if (!cached) return network;
    const timeout = new Promise(resolve => setTimeout(resolve, TIMEOUT, cached));
    return Promise.race([network.then(res => (res.ok ? res : cached), () => cached), timeout]);
  })());
});
