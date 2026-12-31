// Keeps the current recap in this browser, so a reload or a full phone doesn't lose it.
// Nothing leaves the device. store.put/get/drop(key) and store.keys().
(() => {
  let open;
  const db = () => open ||= new Promise((ok, no) => {
    const r = indexedDB.open('2026-recap', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kept');
    r.onsuccess = () => ok(r.result); r.onerror = () => { open = null; no(r.error); };
  });
  const run = async (mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => { const t = d.transaction('kept', mode), q = fn(t.objectStore('kept')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
  };
  window.store = {
    // Pictures and songs go in as plain bytes: Safari's private windows refuse files
    put: async (key, value) => { if (value instanceof Blob) value = { bytes: await value.arrayBuffer(), type: value.type }; return run('readwrite', s => s.put(value, key)); },
    get: async key => { const v = await run('readonly', s => s.get(key)); return v?.bytes ? new Blob([v.bytes], { type: v.type }) : v; },
    keys: () => run('readonly', s => s.getAllKeys()),
    drop: key => run('readwrite', s => s.delete(key)),
  };
})();
