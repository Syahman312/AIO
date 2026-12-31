// Run: node --test tests/aio.test.js   (needs Playwright with Chromium). The eight apps are blank stand-ins here.
const test = require('node:test'), assert = require('node:assert'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' };

let server, browser, base;
test.before(async () => {
  server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname, f = path.join(ROOT, p.replace(/^\/AIO\//, '').replace(/^$/, 'index.html'));
    if (p.startsWith('/AIO/') && fs.existsSync(f)) return r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
    r.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><html><head><base target="_top"></head><body><a id="v" target="_blank" href="/Vault/#add?t=1">v</a><a id="in" href="#x">x</a></body></html>');
  });
  await new Promise(ok => server.listen(0, ok));
  base = `http://localhost:${server.address().port}/AIO/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); server.close(); });

const device = async () => { const c = await browser.newContext({ serviceWorkers: 'block' }), p = await c.newPage(); p.on('dialog', d => d.accept()); await p.goto(base); await p.waitForFunction(() => document.querySelector('#sync').open); return p; };
const fill = p => p.evaluate(async () => {
  const db = (n, stores) => new Promise((ok, no) => { const r = indexedDB.open(n, 1); r.onerror = () => no(r.error); r.onupgradeneeded = () => stores.forEach(([s, kp, rows]) => { const st = r.result.createObjectStore(s, kp && { keyPath: kp }); rows.forEach(([k, v]) => kp ? st.put(v) : st.put(v, k)); }); r.onsuccess = () => { r.result.close(); ok(); }; });
  localStorage.setItem('ledger.sheet', 'https://ledger'); localStorage.setItem('sp.a1.ledger.data', 'shared'); localStorage.setItem('sp.b2.nest.v1', 'home2');
  localStorage.setItem('flow2.conn', '{"url":"https://flow"}'); localStorage.setItem('biz.secret', 'not one of the eight');
  await db('carlog', [['k', null, [['d', { items: [1], cfg: { url: 'https://garage' } }]]]]);
  await db('flow2-photos', [['p', 'id', [[0, { id: 'p1', b: new Blob(['photo'], { type: 'image/png' }) }]]]]);
  await db('vault', [['kv', null, [['x', new Uint8Array([1, 2, 255])]]], ['blobs', null, [['f', { blob: new File(['pdf'], 'a.pdf', { type: 'application/pdf' }) }]]]]);
});
const backup = async p => { await p.fill('#pw', 'correct horse'); await p.click('#back'); await p.waitForSelector('#back.pri'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#back')]); const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aio-')), 'b.txt'); await d.saveAs(f); return f; };

test('everything comes back on a new device, and linked apps are left alone', async () => {
  const a = await device(); await fill(a); const f = await backup(a);
  assert.ok(!fs.readFileSync(f).includes('https://ledger'), 'the file is locked');

  const b = await device();
  await b.evaluate(() => { localStorage.setItem('flow2.conn', '{"url":"https://newer"}'); localStorage.setItem('ledger.stale', '1'); });
  await b.fill('#pw', 'wrong password'); await b.setInputFiles('#file', f); await b.waitForSelector('#msg.bad');
  assert.match(await b.textContent('#msg'), /Wrong password/);
  assert.equal(await b.evaluate(() => localStorage.getItem('ledger.sheet')), null);

  await b.fill('#pw', 'correct horse'); await Promise.all([b.waitForNavigation(), b.setInputFiles('#file', f)]);
  const got = await b.evaluate(async () => {
    const get = (n, s, k) => dbGet(n, s, k), v = await get('vault', 'blobs', 'f');
    return { ledger: localStorage.getItem('ledger.sheet'), stale: localStorage.getItem('ledger.stale'), space: localStorage.getItem('sp.a1.ledger.data'), nest: localStorage.getItem('sp.b2.nest.v1'), flow: localStorage.getItem('flow2.conn'), biz: localStorage.getItem('biz.secret'),
      garage: await get('carlog', 'k', 'd'), photos: (await indexedDB.databases()).some(d => d.name === 'flow2-photos'), bytes: [...await get('vault', 'kv', 'x')], file: [v.blob.name, v.blob.type, await v.blob.text()] };
  });
  assert.deepEqual(got, { ledger: 'https://ledger', stale: null, space: 'shared', nest: 'home2', flow: '{"url":"https://newer"}', biz: null,
    garage: { items: [1], cfg: { url: 'https://garage' } }, photos: false, bytes: [1, 2, 255], file: ['a.pdf', 'application/pdf', 'pdf'] });
});

test('photos kept by id come back', async () => {
  const a = await device(); await fill(a); const f = await backup(a), b = await device();
  await b.fill('#pw', 'correct horse'); await Promise.all([b.waitForNavigation(), b.setInputFiles('#file', f)]);
  assert.equal(await b.evaluate(async () => (await dbGet('flow2-photos', 'p', 'p1')).b.text()), 'photo');
});

test('looking for links never creates an empty database', async () => {
  const p = await device();
  assert.deepEqual(await p.evaluate(async () => (await indexedDB.databases()).map(d => d.name)), []);
});

test('links between apps switch app inside the shell', async () => {
  const p = await device(); await p.click('#done'); const dash = () => p.frames().find(f => f.url().includes('/Dashboard/'));
  await dash().waitForFunction(() => window.aio); await dash().click('#in');
  assert.ok(p.url().endsWith('#dashboard')); assert.ok(dash().url().endsWith('#x'), 'its own links stay in its frame');
  await dash().click('#v'); await p.waitForURL('**/AIO/#vault');
  await p.waitForFunction(() => document.querySelector('iframe.on').contentWindow.location.hash === '#add?t=1');
  await dash().evaluate(() => { window.open('/Flow/?add=x', '_blank', 'noopener'); }); await p.waitForURL('**/AIO/#flow');
});
