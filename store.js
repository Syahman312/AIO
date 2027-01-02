/* The eight apps, where each keeps its data in this browser, and copying all of it to and from one locked file.
   Every app is on the same site (syahman312.github.io), so this page can read what they already saved. */
const js = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
// ls / db: the localStorage keys and databases that belong to the app. link: its Google web app address, if connected.
const APPS = [
  { id: 'dashboard', name: 'Dashboard', dir: 'Dashboard', ls: /^dash:/, link: () => js('dash:cfg').app },
  { id: 'ledger', name: 'Ledger', dir: 'Finance-Tracker', ls: /^(sp\..+\.)?ledger\./, db: /^ledger-/, link: () => localStorage.getItem('ledger.sheet') },
  { id: 'vault', name: 'Vault', dir: 'Vault', ls: /^vault\./, db: /^vault$/, link: () => js('vault.cfg').url },
  { id: 'garage', name: 'Garage', dir: 'Garage-Tracker', ls: /^garage\./, db: /^carlog$/, link: () => dbGet('carlog', 'k', 'd').then(d => d?.cfg?.url) },
  { id: 'flow', name: 'Flow', dir: 'Flow', ls: /^flow2?\./, db: /^flow2/, link: () => js('flow2.conn').url },
  { id: 'nest', name: 'Nest', dir: 'Home-Nest', ls: /^(sp\..+\.)?nest\./, link: () => js('nest.device').syncUrl },
  { id: 'nextrole', name: 'NextRole', dir: 'Career', ls: /^(nr\.|ladder_)/, db: /^ladder$/, link: () => dbGet('ladder', 'k', 'd').then(d => d?.cfg?.url) },
  { id: 'voyage', name: 'Voyage', dir: 'Travel-Planner', ls: /^voyage[._]/, db: /^voyage-/, link: () => js('voyage_v1').sync },
];
const linked = async a => { try { return !!await a.link(); } catch (e) { return false; } };

const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const lsKeys = a => Object.keys(localStorage).filter(k => a.ls.test(k));
const dbNames = async () => (await indexedDB.databases()).map(d => d.name);

async function dbGet(name, store, key) {
  if (!(await dbNames()).includes(name)) return; // opening a missing database would create it empty and break the app
  const db = await done(indexedDB.open(name));
  try { return await done(db.transaction(store).objectStore(store).get(key)); } finally { db.close(); }
}

/* Sync status. s: ok, busy, err or off, the same words the apps use for their own status pill. */
const ago = t => { const s = (Date.now() - t) / 1e3; return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; };
// An open app: read the status it is showing right now.
const PILL = { dashboard: '#stamp', ledger: '#stat', vault: '#syncDot', garage: '#sy', flow: '#syncPill', nest: '#sy', nextrole: '#sy', voyage: '#pill' };
function live(id, doc) {
  const e = doc?.querySelector(PILL[id]); if (!e) return;
  let s = e.classList.contains('run') ? 'busy' : ['busy', 'err', 'ok'].find(c => e.classList.contains(c)), t = (e.querySelector('#syt') || e).textContent.trim();
  if (id === 'vault') t = { busy: 'Syncing…', err: 'Sync error', ok: 'Synced' }[s]; // Vault shows only a dot
  if (id === 'dashboard') s = t.startsWith('Updated') ? 'ok' : 'off';
  return t && { s: s || 'off', t };
}
// An app not opened yet: what it saved last time. at: its last sync, bad: why it needs the user.
const cfgLast = async (db, login) => { const c = (await dbGet(db, 'k', 'd'))?.cfg || {}; return { at: c.lastAt, bad: login(c) ? 'Sign in' : c.fails && c.lastErr && 'Sync error' }; };
const LAST = {
  dashboard: () => ({ at: js('dash:last').generatedAt }),
  ledger: () => ({ at: +localStorage.getItem('ledger.sent') }),
  vault: async () => ({ at: Date.parse((await dbGet('vault', 'kv', 'state'))?.since), bad: !localStorage.getItem('vault.session') && 'Sign in' }),
  garage: () => cfgLast('carlog', c => c.gOn && c.cid && !c.ses && !c.idt),
  flow: () => { const m = js('flow2.meta'); return { at: m.lastSync, bad: m.lastErr && 'Sync error' }; },
  nest: () => ({ at: js('nest.device').lastSync }),
  nextrole: () => cfgLast('ladder', c => !c.email || c.auth),
  voyage: () => ({ at: +localStorage.getItem('aio.voyage'), bad: js('voyage_auth').req && 'Sign in' }), // Voyage keeps no time itself: index.html notes it
};
async function last(a) {
  if (!await linked(a)) return { s: 'none', t: 'Not linked here' };
  const { at, bad } = await Promise.resolve().then(LAST[a.id]).catch(() => ({}));
  return bad ? { s: 'err', t: bad } : at > 0 ? { s: 'ok', t: 'Synced ' + ago(at), at } : { s: 'off', t: 'Open to sync' };
}

// JSON cannot hold photos and files, so they travel as data URLs.
const toURL = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
async function pack(v) {
  if (v instanceof Blob) return { $blob: await toURL(v), name: v.name };
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return { $buf: await toURL(new Blob([v])), as: v.constructor.name };
  if (v instanceof Date) return { $date: +v };
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await pack(x)); return o; }
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = await pack(v[k]); return o; }
  return v;
}
async function unpack(v) {
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await unpack(x)); return o; }
  if (!v || typeof v !== 'object') return v;
  if (v.$blob) { const b = await (await fetch(v.$blob)).blob(); return v.name === undefined ? b : new File([b], v.name, { type: b.type }); }
  if (v.$buf) { const b = await (await fetch(v.$buf)).arrayBuffer(); return v.as === 'ArrayBuffer' ? b : new globalThis[v.as](b); }
  if ('$date' in v) return new Date(v.$date);
  const o = {}; for (const k in v) o[k] = await unpack(v[k]); return o;
}

/* shortcut: the whole backup is held in memory, so keep it in parts if it ever grows past a few hundred MB */
async function collect() {
  const names = await dbNames(), out = { aio: 1, at: Date.now(), apps: {} };
  for (const a of APPS) {
    const ls = Object.fromEntries(lsKeys(a).map(k => [k, localStorage.getItem(k)])), dbs = [];
    for (const name of names.filter(n => a.db?.test(n))) {
      const db = await done(indexedDB.open(name)), stores = [];
      try {
        for (const n of db.objectStoreNames) {
          const s = db.transaction(n).objectStore(n), [keys, vals] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
          stores.push({ name: n, keyPath: s.keyPath, keys, vals: await pack(vals) });
        }
      } finally { db.close(); }
      dbs.push({ name, version: db.version, stores });
    }
    if (Object.keys(ls).length || dbs.length) out.apps[a.id] = { ls, dbs };
  }
  return out;
}

async function restore(data, apps) {
  const plan = []; // everything is decoded before anything is written, so a damaged file changes nothing
  for (const a of apps) plan.push([a, await unpack(data.apps[a.id])]);
  for (const [a, { ls, dbs }] of plan) {
    for (const d of dbs) {
      if (!a.db?.test(d.name)) continue;
      const r = indexedDB.open(d.name, d.version);
      r.onupgradeneeded = () => { for (const s of d.stores) if (!r.result.objectStoreNames.contains(s.name)) r.result.createObjectStore(s.name, s.keyPath ? { keyPath: s.keyPath } : undefined); };
      const db = await done(r);
      try {
        if (!d.stores.length) continue;
        const tx = db.transaction(d.stores.map(s => s.name), 'readwrite');
        for (const s of d.stores) { const st = tx.objectStore(s.name); st.clear(); s.vals.forEach((v, i) => s.keyPath ? st.put(v) : st.put(v, s.keys[i])); }
        await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
      } finally { db.close(); }
    }
    lsKeys(a).forEach(k => localStorage.removeItem(k));
    for (const k in ls) if (a.ls.test(k)) localStorage.setItem(k, ls[k]);
  }
}

/* Sign in with Google: only each app's connection is kept, in this page's hidden folder in the user's own Drive.
   It has the same shape as a backup, so restore() can write it. The records themselves always come from the Sheets. */
const KEEP = {
  dashboard: /^dash:cfg$/,
  ledger: /^(ledger\.(sheet|key|sess|cid|me|nest|spaces|links)|sp\.[^.]+\.ledger\.(sheet|key|sess|cid))$/,
  vault: /^vault\.cfg$/, // not its sign-in: Vault asks for Google again on a new device
  flow: /^flow2\.conn$/,
  nest: /^(nest\.(me|spaces|ownName)|(sp\..+\.)?nest\.device)$/,
  voyage: /^voyage_(v1|auth)$/,
};
const FRESH = { // without the parts that belong to one device
  'flow2.conn': o => ({ ...o, device: '' }),
  'nest.device': o => ({ ...o, lastSync: 0 }),
  'voyage_v1': o => ({ trips: [], sync: o.sync, auto: true, drive: o.drive }), // an empty list, or Voyage fills itself with a sample trip
};
// Garage and NextRole keep theirs in a database. Calendar sync stays off: an empty new device would clear the calendar.
// shortcut: shared garages are not included, add their 'books' and 'd:<id>' records if they are ever used
const KEEP_DB = { garage: 'carlog', nextrole: 'ladder' };
async function connections() {
  const out = {};
  for (const a of APPS) {
    if (!await linked(a)) continue;
    const ls = {}, dbs = [];
    for (const k of lsKeys(a).filter(k => KEEP[a.id]?.test(k))) {
      const f = FRESH[k.replace(/^sp\..+?\.(?=nest)/, '')];
      ls[k] = f ? JSON.stringify(f(js(k))) : localStorage.getItem(k);
    }
    if (KEEP_DB[a.id]) {
      const { url, token, cid, gOn, ses, who, drv } = (await dbGet(KEEP_DB[a.id], 'k', 'd')).cfg;
      dbs.push({ name: KEEP_DB[a.id], version: 1, stores: [{ name: 'k', keyPath: null, keys: ['d'], vals: [{ items: [], cfg: { url, token, cid, gOn, ses, who, drv } }] }] });
    }
    out[a.id] = { at: await a.link(), ls, dbs };
  }
  return out;
}

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata', DRIVE = 'https://www.googleapis.com/';
const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
function signIn(client) {
  const state = crypto.randomUUID(); localStorage.setItem('aio.state', state);
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: client, redirect_uri: home(), response_type: 'token', scope: SCOPE, state, prompt: 'select_account' });
}
// Google comes back with the answer after the #. Returns null when this is an ordinary visit.
function signedIn() {
  const q = new URLSearchParams(location.hash.slice(1)); if (!q.has('state')) return null;
  history.replaceState(null, '', home()); // the pass must not stay in the address or history
  const want = localStorage.getItem('aio.state'); localStorage.removeItem('aio.state');
  if (!want || q.get('state') !== want) return { error: 'That sign-in did not start on this device. Try again.' };
  if (q.get('error') || !q.get('access_token')) return { error: q.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Google did not finish the sign-in. Try again.' };
  if (!(q.get('scope') || '').includes(SCOPE)) return { error: 'Google needs the box for AIO\u2019s own data ticked. Sign in again and allow it.' };
  return { token: q.get('access_token') };
}
async function drive(token, path, opt = {}) {
  const r = await fetch(DRIVE + path, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + token }, cache: 'no-store' }).catch(() => { throw new Error('Could not reach Google Drive. Check your connection and try again.'); });
  if (!r.ok) throw new Error(r.status === 403 ? 'Google Drive refused. Check that the Google Drive API is switched on for AIO.' : `Google Drive did not answer properly (${r.status}). Try again.`);
  return r.json();
}
async function saved(token) {
  const { files } = await drive(token, "drive/v3/files?spaces=appDataFolder&orderBy=modifiedTime%20desc&fields=files(id)&q=" + encodeURIComponent("name='aio-links.json'"));
  return files[0] ? { id: files[0].id, apps: (await drive(token, `drive/v3/files/${files[0].id}?alt=media`)).apps || {} } : { apps: {} };
}
async function keep(token, id, apps) {
  if (!id) id = (await drive(token, 'drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'aio-links.json', parents: ['appDataFolder'] }) })).id;
  await drive(token, `upload/drive/v3/files/${id}?uploadType=media&fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ aio: 1, apps }) });
}

// The file holds money records and live sign-ins, so it is always locked with a password (AES-GCM).
const MAGIC = 'AIO1';
async function keyFor(pass, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lock(data, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(pass, salt), new TextEncoder().encode(JSON.stringify(data)));
  return new Blob([MAGIC, salt, iv, ct]);
}
async function unlock(file, pass) {
  const b = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(b.subarray(0, 4)) !== MAGIC) throw new Error('That is not an AIO backup file.');
  let text;
  try { text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(20, 32) }, await keyFor(pass, b.subarray(4, 20)), b.subarray(32)); }
  catch (e) { throw new Error('Wrong password, or the file is damaged.'); }
  return JSON.parse(new TextDecoder().decode(text));
}
