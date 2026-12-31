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
