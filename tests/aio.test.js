// Run: node --test tests/aio.test.js   (needs Playwright with Chromium). The eight apps are blank stand-ins here.
const test = require('node:test'), assert = require('node:assert'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' };

let server, browser, base;
test.before(async () => {
  server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname, f = path.join(ROOT, p.replace(/^\/AIO\//, '').replace(/^$/, 'index.html'));
    if (p.startsWith('/AIO/') && fs.existsSync(f)) return r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(f.endsWith('index.html') ? fs.readFileSync(f, 'utf8').replace(/const CLIENT='[^']*'/, "const CLIENT='test'") : fs.readFileSync(f));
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

// A stand-in for Google: signs in straight away and keeps one hidden file.
const google = async (p, cloud, scope) => {
  await p.route('https://accounts.google.com/**', r => { const q = new URL(r.request().url()).searchParams; cloud.asked = q;
    r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(q.get('redirect_uri') + '#' + new URLSearchParams({ state: cloud.state || q.get('state'), access_token: 'tok', scope: scope ?? q.get('scope') }))})</script>` }); });
  await p.route('https://www.googleapis.com/**', r => { const q = r.request(), u = q.url(), json = o => r.fulfill({ json: o, headers: { 'access-control-allow-origin': '*' } });
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    assert.equal(q.headers().authorization, 'Bearer tok');
    if (q.method() === 'POST') { assert.deepEqual(q.postDataJSON().parents, ['appDataFolder']); return json({ id: 'f1' }); }
    if (q.method() === 'PATCH') { cloud.file = q.postDataJSON(); return json({ id: 'f1' }); }
    return json(u.includes('alt=media') ? cloud.file : { files: cloud.file ? [{ id: 'f1' }] : [] }); });
};
const signIn = async p => { await p.click('#gin'); await p.waitForFunction(() => /Connected|Saved|No apps|Nothing was|bad/.test(document.querySelector('#msg').textContent + document.querySelector('#msg').className)); return p.textContent('#msg'); };

test('one Google sign-in connects the same apps on a new device, and copies no records', async () => {
  const cloud = {}, a = await device(); await google(a, cloud); await fill(a);
  await a.evaluate(() => { localStorage.setItem('ledger.data', 'records'); localStorage.setItem('ledger.sent', '5'); localStorage.setItem('voyage_v1', '{"trips":[{"id":"t"}],"sync":"https://voyage"}'); localStorage.setItem('vault.cfg', '{"url":"https://vault"}'); localStorage.setItem('vault.session', '"secret"'); });
  assert.match(await signIn(a), /^Saved Ledger, Vault, Garage, Flow, Voyage/);
  assert.equal(cloud.asked.get('scope'), 'https://www.googleapis.com/auth/drive.appdata');
  assert.ok(!/records|secret|ledger\.sent|"items":\[1/.test(JSON.stringify(cloud.file)), 'only the connections are kept');

  const b = await device(); await google(b, cloud);
  await b.evaluate(() => { localStorage.setItem('flow2.conn', '{"url":"https://flow","key":"mine"}'); localStorage.setItem('ledger.data', 'stale'); });
  assert.match(await signIn(b), /^Connected Ledger, Vault, Garage, Voyage/);
  assert.ok(!b.url().includes('tok'), 'the pass is not left in the address');
  assert.deepEqual(await b.evaluate(async () => [localStorage.getItem('ledger.sheet'), localStorage.getItem('ledger.data'), JSON.parse(localStorage.getItem('flow2.conn')).key, JSON.parse(localStorage.getItem('voyage_v1')), (await dbGet('carlog', 'k', 'd')).cfg.url]),
    ['https://ledger', null, 'mine', { trips: [], sync: 'https://voyage', auto: true }, 'https://garage']);
  assert.deepEqual(Object.keys(cloud.file.apps).sort(), ['flow', 'garage', 'ledger', 'vault', 'voyage'], 'nothing is lost from the saved list');
});

test('a sign-in that was not started here, or without the Drive box ticked, changes nothing', async () => {
  const p = await device(); await fill(p); const cloud = { state: 'forged' }; await google(p, cloud);
  assert.match(await signIn(p), /did not start on this device/);
  const q = await device(); await fill(q); const c2 = {}; await google(q, c2, 'email');
  assert.match(await signIn(q), /ticked/); assert.equal(cloud.file || c2.file, undefined);
});

test('every app shows its sync status: saved from last time, then live once it is open', async () => {
  const p = await device();
  await p.evaluate(async () => { const t = Date.now();
    localStorage.setItem('ledger.sheet', 'u'); localStorage.setItem('ledger.sent', t - 3 * 36e5); localStorage.setItem('flow2.conn', '{"url":"u"}'); localStorage.setItem('flow2.meta', '{"lastSync":1,"lastErr":"no"}'); localStorage.setItem('voyage_v1', '{"sync":"u"}');
    await new Promise(ok => { const r = indexedDB.open('carlog', 1); r.onupgradeneeded = () => r.result.createObjectStore('k').put({ items: [], cfg: { url: 'u', lastAt: t - 5 * 6e4 } }, 'd'); r.onsuccess = () => { r.result.close(); ok(); }; }); });
  await p.reload(); await p.waitForFunction(() => document.querySelector('header .st').textContent === '1 problem');
  await p.click('#rail .dosync');
  const rows = () => p.$$eval('#list small', l => l.map(e => e.dataset.s + ' ' + e.textContent));
  assert.deepEqual(await rows(), ['none Not linked here', 'ok Synced 3h ago', 'none Not linked here', 'ok Synced 5m ago', 'err Sync error', 'none Not linked here', 'none Not linked here', 'off Open to sync']);
  await p.click('#list a[href="#flow"]');
  const flow = async (c, t) => { await p.waitForFunction(() => document.querySelector('iframe.on[title=Flow]')?.contentDocument?.querySelector('#v')); await p.evaluate(([c, t]) => { const d = document.querySelector('iframe.on').contentDocument; d.querySelector('#syncPill')?.remove(); d.body.insertAdjacentHTML('beforeend', `<i id="syncPill" class="pill ${c}">${t}</i>`); }, [c, t]); };
  await flow('busy', 'Syncing…'); await p.waitForFunction(() => document.querySelector('header .st').textContent === 'Syncing…');
  await flow('ok', 'Synced just now'); await p.waitForFunction(() => document.querySelector('header .dosync').dataset.s === 'ok');
  assert.equal((await rows())[4], 'ok Synced just now');
});
