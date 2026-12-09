"use client"

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import { idbGet, idbSet } from "./idb"
import { createSeedDatabase, DB_VERSION } from "./seed"
import type { Database, ID } from "./types"

export const DB_KEY = "wms-drug:db"
const SESSION_KEY = "wms-drug:session"
const CHANNEL = "wms-drug:sync"

type Status = "idle" | "loading" | "ready" | "error"

interface DBState {
  db: Database | null
  status: Status
  error: string | null
  /** load from IndexedDB (or seed from the JSON files) */
  init: () => Promise<void>
  /** apply a pure update and persist */
  commit: (fn: (db: Database) => Database) => void
  replace: (db: Database) => void
  reset: () => Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
let pending: Database | null = null
let channel: BroadcastChannel | null = null

async function write(db: Database) {
  try {
    await idbSet(DB_KEY, db)
    // tell other tabs/windows (a BroadcastChannel never receives its own messages)
    channel?.postMessage(db)
  } catch (e) {
    console.error(e)
    window.dispatchEvent(
      new CustomEvent("wms:storage-error", {
        detail: "บันทึกข้อมูลลงเบราว์เซอร์ไม่สำเร็จ — พื้นที่จัดเก็บอาจเต็ม ลองลดจำนวนรูปภาพยา หรือรีเซ็ตข้อมูล",
      })
    )
  }
}

function flush() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  if (!pending) return
  const db = pending
  pending = null
  void write(db)
}

function save(db: Database) {
  // A tab still holding data from an older seed version (opened before an update)
  // must not overwrite the current data.
  if (db.version !== DB_VERSION) return
  pending = db
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, 250)
}

/** sample logos of the demo pharmacies and branches (same as data/seed/*.json) */
const SAMPLE_LOGOS: Record<string, string> = {
  ph_nth: "/logos/nakhon-thara.svg",
  ph_wellnext: "/logos/wellnext.svg",
  br_main: "/logos/sample-warehouse.svg",
  br_banphai: "/logos/sample-green-cross.svg",
  br_chumphae: "/logos/sample-mortar.svg",
  br_wn_dc: "/logos/sample-pill-bottle.svg",
  br_wn_siam: "/logos/sample-capsule.svg",
}

function fillLogos<T extends { id: string; logo?: string | null }>(rows: T[]): T[] {
  if (!rows.some((r) => r.logo === undefined && SAMPLE_LOGOS[r.id])) return rows
  return rows.map((r) => (r.logo === undefined && SAMPLE_LOGOS[r.id] ? { ...r, logo: SAMPLE_LOGOS[r.id] } : r))
}

/**
 * Data saved before pharmacies/branches had logos has no `logo` key: give the demo records
 * their sample logo. A logo removed by the user is stored as null and stays removed.
 */
function withSampleLogos(db: Database): Database {
  const pharmacies = fillLogos(db.pharmacies)
  const branches = fillLogos(db.branches)
  return pharmacies === db.pharmacies && branches === db.branches ? db : { ...db, pharmacies, branches }
}

/** Data saved before price schedules existed has no `priceSchedules` table. */
function withDefaults(db: Database): Database {
  return Array.isArray(db.priceSchedules) ? db : { ...db, priceSchedules: [] }
}

/** Read the stored database, moving data left by the old localStorage version into IndexedDB. */
async function load(): Promise<Database | null> {
  let stored: Database | undefined
  try {
    stored = await idbGet<Database>(DB_KEY)
  } catch (e) {
    console.error(e) // IndexedDB unavailable: run on fresh seed data; saving will report the error
    return null
  }
  if (stored?.version === DB_VERSION) return withDefaults(withSampleLogos(stored))

  const legacy = localStorage.getItem(DB_KEY)
  if (legacy === null) return null
  let migrated: Database | null = null
  try {
    const parsed = JSON.parse(legacy) as Database
    if (parsed?.version === DB_VERSION) {
      await idbSet(DB_KEY, parsed)
      migrated = withDefaults(parsed)
    }
  } catch (e) {
    console.error(e)
    return null // keep the localStorage copy if it could not be moved
  }
  localStorage.removeItem(DB_KEY)
  return migrated
}

export const useDB = create<DBState>((set, get) => ({
  db: null,
  status: "idle",
  error: null,
  init: async () => {
    if (get().status === "loading" || get().status === "ready") return
    set({ status: "loading" })
    try {
      const stored = await load()
      listen()
      if (stored) {
        set({ db: stored, status: "ready" })
        return
      }
      const db = await createSeedDatabase()
      set({ db, status: "ready" })
      save(db)
    } catch (e) {
      console.error(e)
      set({ status: "error", error: String(e) })
    }
  },
  commit: (fn) => {
    const cur = get().db
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    set({ db: next })
    save(next)
  },
  replace: (raw) => {
    const db = withDefaults(raw)
    set({ db })
    save(db)
  },
  reset: async () => {
    const db = await createSeedDatabase()
    set({ db, status: "ready" })
    save(db)
  },
}))

let listening = false
/** keep multiple tabs/windows in sync (e.g. main branch + sub branch side by side) */
function listen() {
  if (listening) return
  listening = true
  // write any debounced change before the tab is hidden or closed
  window.addEventListener("pagehide", flush)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush()
  })
  if (typeof BroadcastChannel === "undefined") return
  channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = (e: MessageEvent<Database>) => {
    const db = e.data
    if (db?.version !== DB_VERSION) return // ignore data written by an outdated tab
    useDB.setState({ db: withDefaults(db) })
  }
}

// ---------------------------------------------------------------------------
// Session (per browser tab: sessionStorage) — lets you log in as different
// users in different tabs while sharing the same data.
// ---------------------------------------------------------------------------

interface SessionState {
  userId: ID | null
  pharmacyId: ID | null
  branchId: ID | null
  setUser: (userId: ID | null) => void
  setPharmacy: (pharmacyId: ID | null) => void
  setBranch: (branchId: ID | null) => void
  logout: () => void
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      userId: null,
      pharmacyId: null,
      branchId: null,
      setUser: (userId) => set({ userId, pharmacyId: null, branchId: null }),
      setPharmacy: (pharmacyId) => set({ pharmacyId, branchId: null }),
      setBranch: (branchId) => set({ branchId }),
      logout: () => set({ userId: null, pharmacyId: null, branchId: null }),
    }),
    {
      name: SESSION_KEY,
      storage: createJSONStorage(() => sessionStorage),
    }
  )
)

// ---------------------------------------------------------------------------
// UI preferences (per browser: localStorage)
// ---------------------------------------------------------------------------

interface UIState {
  sidebarCollapsed: boolean
  toggleSidebar: () => void
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }),
    { name: "wms-drug:ui", storage: createJSONStorage(() => localStorage) }
  )
)

export function useDatabase(): Database {
  const db = useDB((s) => s.db)
  if (!db) throw new Error("Database not ready")
  return db
}

/** Bytes used by this site and the quota the browser grants it (null if unknown). */
export async function storageUsage(): Promise<{ used: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null
  const { usage = 0, quota = 0 } = await navigator.storage.estimate()
  return { used: usage, quota }
}
