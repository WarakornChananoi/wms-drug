"use client"

import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { cartScope, useCartStore, type CartLine } from "@/lib/cart"
import { useDatabase } from "@/lib/store"
import type { Drug, ID } from "@/lib/types"
import { useCurrent } from "./use-current"

const EMPTY: CartLine[] = []

export interface CartItem extends CartLine {
  drug: Drug
}

/** The drug cart of the signed-in user at the current branch */
export function useCart() {
  const db = useDatabase()
  const { user, branch, pharmacy, isSub, can } = useCurrent()
  const canRequisition = isSub && can("requisition.create")
  const canDispense = isSub && can("inventory.update")
  // the cart feeds sub-branch workflows only (requisition / dispense)
  const scope = branch && (canRequisition || canDispense) ? cartScope(user.id, branch.id) : null
  const raw = useCartStore((s) => (scope ? s.carts[scope] ?? EMPTY : EMPTY))
  const store = useCartStore

  // drop lines whose drug was deleted or belongs to another pharmacy
  const items = useMemo<CartItem[]>(() => {
    const byId = new Map(db.drugs.map((d) => [d.id, d]))
    const out: CartItem[] = []
    for (const l of raw) {
      const drug = byId.get(l.drugId)
      if (drug && drug.active && drug.pharmacyId === pharmacy?.id) out.push({ ...l, drug })
    }
    return out
  }, [raw, db.drugs, pharmacy?.id])

  const ids = useMemo(() => new Set(items.map((i) => i.drugId)), [items])

  return {
    enabled: !!scope,
    canRequisition,
    canDispense,
    items,
    count: items.length,
    has: (drugId: ID) => ids.has(drugId),
    add: (drugIds: ID | ID[], qty?: number | null) => scope && store.getState().add(scope, Array.isArray(drugIds) ? drugIds : [drugIds], qty),
    remove: (drugIds: ID | ID[]) => scope && store.getState().remove(scope, Array.isArray(drugIds) ? drugIds : [drugIds]),
    toggle: (drugId: ID) => {
      if (!scope) return
      if (ids.has(drugId)) store.getState().remove(scope, [drugId])
      else store.getState().add(scope, [drugId])
    },
    setQty: (drugId: ID, qty: number | null) => scope && store.getState().setQty(scope, drugId, qty),
    clear: () => scope && store.getState().clear(scope),
  }
}

/** query param that asks a page to pull in the cart, e.g. /requisitions/new?cart=1701... */
export const CART_PARAM = "cart"
export const cartHref = (path: string) => `${path}?${CART_PARAM}=${Date.now()}`

/**
 * Runs `apply` once (during render, before paint) when the URL carries `?cart=…`,
 * then removes the param so a reload or remount does not import again.
 * Works both on first mount and when the cart is sent to the page that is already open.
 */
export function useCartImport(apply: (items: CartItem[]) => void, { consume = true }: { consume?: boolean } = {}) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { items } = useCart()
  const key = params.get(CART_PARAM)
  const [done, setDone] = useState<string | null>(null)
  if (key && key !== done) {
    setDone(key)
    apply(items)
  }
  useEffect(() => {
    if (!key || !consume) return
    const next = new URLSearchParams(params.toString())
    next.delete(CART_PARAM)
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [key, consume, params, pathname, router])
}
