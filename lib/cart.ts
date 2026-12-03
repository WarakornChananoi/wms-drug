"use client"

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { ID } from "./types"

export const CART_KEY = "wms-drug:cart"

export interface CartLine {
  drugId: ID
  /** null = let the destination decide (e.g. suggested refill qty) */
  qty: number | null
  addedAt: string
}

/** carts are kept per user + branch, so switching branch shows that branch's cart */
export const cartScope = (userId: ID, branchId: ID) => `${userId}:${branchId}`

interface CartState {
  carts: Record<string, CartLine[]>
  add: (scope: string, drugIds: ID[], qty?: number | null) => void
  remove: (scope: string, drugIds: ID[]) => void
  setQty: (scope: string, drugId: ID, qty: number | null) => void
  clear: (scope: string) => void
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      carts: {},
      add: (scope, drugIds, qty = null) =>
        set((s) => {
          const cur = s.carts[scope] ?? []
          const have = new Set(cur.map((l) => l.drugId))
          const now = new Date().toISOString()
          const added = [...new Set(drugIds)].filter((id) => !have.has(id)).map((drugId) => ({ drugId, qty, addedAt: now }))
          if (!added.length) return s
          return { carts: { ...s.carts, [scope]: [...cur, ...added] } }
        }),
      remove: (scope, drugIds) =>
        set((s) => {
          const ids = new Set(drugIds)
          const cur = s.carts[scope] ?? []
          const next = cur.filter((l) => !ids.has(l.drugId))
          if (next.length === cur.length) return s
          return { carts: { ...s.carts, [scope]: next } }
        }),
      setQty: (scope, drugId, qty) =>
        set((s) => ({
          carts: { ...s.carts, [scope]: (s.carts[scope] ?? []).map((l) => (l.drugId === drugId ? { ...l, qty } : l)) },
        })),
      clear: (scope) =>
        set((s) => {
          if (!s.carts[scope]?.length) return s
          const rest = { ...s.carts }
          delete rest[scope]
          return { carts: rest }
        }),
    }),
    {
      name: CART_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
    }
  )
)

// keep the cart in sync between tabs/windows
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === CART_KEY) void useCartStore.persist.rehydrate()
  })
}
