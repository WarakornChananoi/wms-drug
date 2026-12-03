/**
 * Minimal promise wrapper around IndexedDB: a single key-value object store.
 * Values are stored with structured clone (no JSON.stringify needed).
 */

const DB_NAME = "wms-drug"
const STORE = "kv"

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === "undefined") return reject(new Error("เบราว์เซอร์นี้ไม่รองรับ IndexedDB"))
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => {
        const db = req.result
        // another tab upgraded the schema: let it proceed, reopen lazily next time
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject(new Error("IndexedDB ถูกล็อกโดยแท็บอื่น"))
    }).catch((e) => {
      dbPromise = null
      throw e
    })
  }
  return dbPromise
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openDB()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    // resolve on transaction completion so writes are durable before we report success
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T))
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"))
  })
}

export function idbGet<T>(key: string): Promise<T | undefined> {
  return run<T | undefined>("readonly", (s) => s.get(key))
}

export function idbSet(key: string, value: unknown): Promise<void> {
  return run<void>("readwrite", (s) => {
    s.put(value, key)
  })
}

export function idbDel(key: string): Promise<void> {
  return run<void>("readwrite", (s) => {
    s.delete(key)
  })
}
