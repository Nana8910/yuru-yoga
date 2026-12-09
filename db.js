// IndexedDB まわり。データはすべてこの端末の中だけに保存します。
//   records : 'YYYY-MM-DD' -> { am: boolean, pm: boolean }
//   program : 1..4          -> { poses: string[], videoUrl: string }
//   photos  : 'YYYY-MM|angle' -> { month, angle, takenAt, type, data: ArrayBuffer }
//   memos   : 'YYYY-MM'     -> string
// 写真は Safari で安定して保存できるよう ArrayBuffer で持ちます。

const DB_NAME = 'yuru-stretch';
const DB_VERSION = 1;
export const STORES = ['records', 'program', 'photos', 'memos'];

let dbPromise;
function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    Promise.resolve(fn(tx)).then((r) => (result = r));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function readAll(store) {
  return run(store, 'readonly', (tx) => {
    const s = tx.objectStore(store);
    const out = {};
    return new Promise((resolve) => {
      const keysReq = s.getAllKeys();
      const valsReq = s.getAll();
      valsReq.onsuccess = () => {
        keysReq.result.forEach((k, i) => (out[k] = valsReq.result[i]));
        resolve(out);
      };
    });
  });
}

export async function put(store, key, value) {
  return run(store, 'readwrite', (tx) => {
    tx.objectStore(store).put(value, key);
  });
}

export async function del(store, key) {
  return run(store, 'readwrite', (tx) => {
    tx.objectStore(store).delete(key);
  });
}

/** 写真は Blob 付きで返す */
export async function loadAll() {
  const [records, program, photosRaw, memos] = await Promise.all(STORES.map(readAll));
  const photos = {};
  for (const [k, p] of Object.entries(photosRaw)) {
    photos[k] = { ...p, blob: new Blob([p.data], { type: p.type || 'image/jpeg' }) };
    delete photos[k].data;
  }
  return { records, program, photos, memos };
}

export async function putPhoto(key, { month, angle, takenAt, blob }) {
  const data = await blob.arrayBuffer();
  await put('photos', key, { month, angle, takenAt, type: blob.type || 'image/jpeg', data });
}

// ---------- バックアップ ----------

function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBuf(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function exportAll() {
  const [records, program, photosRaw, memos] = await Promise.all(STORES.map(readAll));
  const photos = Object.entries(photosRaw).map(([key, p]) => ({
    key,
    month: p.month,
    angle: p.angle,
    takenAt: p.takenAt,
    type: p.type,
    data: bufToBase64(p.data),
  }));
  return {
    app: 'yuru-stretch',
    format: 1,
    exportedAt: new Date().toISOString(),
    records,
    program,
    memos,
    photos,
  };
}

export function validateBackup(json) {
  return (
    json &&
    json.app === 'yuru-stretch' &&
    typeof json.records === 'object' &&
    typeof json.program === 'object' &&
    typeof json.memos === 'object' &&
    Array.isArray(json.photos)
  );
}

/** 今のデータを全部消して、バックアップの内容に置き換える（1トランザクション） */
export async function importAll(json) {
  // 変換はトランザクションの外で済ませる（中で await すると自動コミットされるため）
  const photos = json.photos.map((p) => ({
    key: p.key || `${p.month}|${p.angle}`,
    value: { month: p.month, angle: p.angle, takenAt: p.takenAt, type: p.type, data: base64ToBuf(p.data) },
  }));
  await run(STORES, 'readwrite', (tx) => {
    for (const s of STORES) tx.objectStore(s).clear();
    for (const [k, v] of Object.entries(json.records)) tx.objectStore('records').put(v, k);
    for (const [k, v] of Object.entries(json.program)) tx.objectStore('program').put(v, Number(k));
    for (const [k, v] of Object.entries(json.memos)) tx.objectStore('memos').put(v, k);
    for (const p of photos) tx.objectStore('photos').put(p.value, p.key);
  });
}
