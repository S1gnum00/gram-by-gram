// Everything is kept on this device, in IndexedDB.
export const KINDS = ['foods', 'log', 'meals', 'groceries'];
const ALL = [...KINDS, 'kv'];
let conn = null;

function open() {
  return conn ??= new Promise((ok, no) => {
    const r = indexedDB.open('gram-by-gram', 1);
    r.onupgradeneeded = () => { for (const k of ALL) if (!r.result.objectStoreNames.contains(k)) r.result.createObjectStore(k); };
    r.onsuccess = () => { const d = r.result; d.onclose = d.onversionchange = () => { d.close(); conn = null; }; ok(d); };
    r.onerror = () => { conn = null; no(r.error); };
  });
}

// iOS can drop the connection while the app sleeps, so a failed call is tried once more.
async function tx(kinds, mode, work, again = true) {
  try {
    const d = await open();
    return await new Promise((ok, no) => {
      const t = d.transaction(kinds, mode);
      let out;
      t.oncomplete = () => ok(out);
      t.onerror = t.onabort = () => no(t.error || new Error('aborted'));
      work(k => t.objectStore(k), v => { out = v; });
    });
  } catch (e) {
    if (!again || e?.name === 'QuotaExceededError') throw e;
    conn = null;
    return tx(kinds, mode, work, false);
  }
}

export const put = (kind, id, value) => tx([kind], 'readwrite', s => { s(kind).put(value, id); });
export const drop = (kind, id) => tx([kind], 'readwrite', s => { s(kind).delete(id); });
export const setKv = (key, value) => put('kv', key, value);

export function loadAll() {
  const out = Object.fromEntries(ALL.map(k => [k, new Map()]));
  return tx(ALL, 'readonly', (s, done) => {
    for (const k of ALL) s(k).openCursor().onsuccess = e => { const c = e.target.result; if (c) { out[k].set(c.key, c.value); c.continue(); } };
    done(out);
  });
}

// One transaction: either the whole backup goes in, or nothing changes.
export const importAll = data => tx(ALL, 'readwrite', s => {
  for (const k of KINDS) for (const [id, v] of Object.entries(data[k])) s(k).put(v, id);
  if (data.goals) s('kv').put(data.goals, 'goals');
});
