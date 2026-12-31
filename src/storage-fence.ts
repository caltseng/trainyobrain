// A Web Lock serializes writers, but a tab can be granted the lock before its localStorage cache
// receives the previous holder's write. Each fenced writer bumps a revision in localStorage after
// its data, then commits that revision to IndexedDB before releasing the lock. The next holder reads
// the committed revision and waits until its localStorage cache has caught up before reading.
const revisionKey = 'trainyobrain.storage-revision.v1';
const databaseName = 'trainyobrain.storage-fence';
const storeName = 'revision';
const fenceTimeout = 1000;

let database: Promise<IDBDatabase | undefined> | undefined;

function settle<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function withTimeout<T>(promise: Promise<T>, fallback: T) {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), fenceTimeout);
    void promise.then(resolve, () => resolve(fallback)).finally(() => clearTimeout(timer));
  });
}

function openFence() {
  if (typeof indexedDB === 'undefined' || typeof localStorage === 'undefined') return Promise.resolve(undefined);
  database ??= withTimeout(new Promise<IDBDatabase | undefined>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }), undefined).then((opened) => {
    if (!opened) database = undefined;
    return opened;
  });
  return database;
}

function localRevision() {
  const revision = Number(localStorage.getItem(revisionKey));
  return Number.isSafeInteger(revision) && revision > 0 ? revision : 0;
}

// Saved data is small and fenced writes follow user actions, so comparing it whole is cheap.
function snapshot() {
  const entries: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key !== null && key !== revisionKey) entries.push(key, localStorage.getItem(key) ?? '');
  }
  return JSON.stringify(entries);
}

function caughtUp(revision: number) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (localRevision() < revision) return;
      window.removeEventListener('storage', check);
      clearTimeout(timer);
      resolve();
    };
    // If the revision never arrives (for example, only localStorage was cleared), proceed; this
    // write then republishes a revision above the committed one.
    const timer = setTimeout(() => {
      window.removeEventListener('storage', check);
      resolve();
    }, fenceTimeout);
    window.addEventListener('storage', check);
    check();
  });
}

// Call only while holding the shared player-data lock.
export async function withFreshStorage<T>(write: () => T): Promise<T> {
  const fence = await openFence();
  if (!fence) return write();
  let committed = 0;
  let before = '';
  try {
    committed = (await settle(fence.transaction(storeName).objectStore(storeName).get(revisionKey))) ?? 0;
    if (localRevision() < committed) await caughtUp(committed);
    before = snapshot();
  } catch (error) {
    console.warn('Could not confirm the latest saved data.', error);
  }
  const result = write();
  try {
    if (before && snapshot() === before) return result;
    const next = Math.max(committed, localRevision()) + 1;
    localStorage.setItem(revisionKey, String(next));
    const transaction = fence.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(next, revisionKey);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } catch (error) {
    console.warn('Could not publish the latest saved data.', error);
  }
  return result;
}
