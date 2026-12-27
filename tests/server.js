// GitHub Pagesと同じく /kondate-memo/ の下でリポジトリを配信するテスト用サーバー。
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

// overrides: { 'index.html': 文字列 で差し替え / null で404 / 'hang' で無応答 }
async function startServer(overrides = {}) {
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (!p.startsWith('/kondate-memo/')) { res.writeHead(404).end(); return; }
    const name = p.slice('/kondate-memo/'.length) || 'index.html';
    const file = path.join(ROOT, name);
    if (overrides[name] === 'hang') return;
    if (overrides[name] === null || !file.startsWith(ROOT) || (overrides[name] === undefined && !fs.existsSync(file))) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'text/plain', 'Cache-Control': 'no-store' });
    res.end(overrides[name] ?? fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/kondate-memo/`,
    overrides,
    stop: () => new Promise(r => { server.close(r); server.closeAllConnections(); }),
  };
}
module.exports = { startServer };
