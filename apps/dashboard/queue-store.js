// IndexedDB preserves Blob data without encoding 3MF archives in localStorage.
let db;
const ready = new Promise((resolve, reject) => {
  const request = indexedDB.open('makerworkbox-queues', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('queues');
  request.onerror = request.onblocked = () => reject(Error('Queue storage unavailable.'));
  request.onsuccess = () => {
    db = request.result;
    db.onversionchange = () => db.close();
    resolve();
  };
});

async function transaction(mode, action) {
  await ready;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queues', mode);
    const store = tx.objectStore('queues');
    const request = action(store);
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error ?? Error('Queue changed in another tab.'));
  });
}

let revision;
export async function loadActive() {
  const saved = await transaction('readonly', (store) => store.get('active'));
  revision = saved?.revision;
  return saved;
}

export function saveActive(snapshot) {
  const next = crypto.randomUUID();
  return transaction('readwrite', (store) => {
    const current = store.get('active');
    current.onsuccess = () => {
      if (current.result?.revision !== revision) return store.transaction.abort();
      store.put({ ...snapshot, revision: next }, 'active');
    };
  }).then(() => {
    revision = next;
  });
}

// A fresh key on every save keeps the prior project intact if either write fails.
export async function saveSnapshot(snapshot) {
  const id = crypto.randomUUID();
  await transaction('readwrite', (store) => store.add(snapshot, 'project:' + id));
  return id;
}
export const loadSnapshot = (id) => transaction('readonly', (store) => store.get('project:' + id));
export function discardSnapshot(id) {
  if (id) transaction('readwrite', (store) => store.delete('project:' + id)).catch(console.warn);
}
