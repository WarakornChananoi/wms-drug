"use client"

import { useMemo } from "react"
import type { HealthTone, MapBranchInfo, MapRoute } from "@/components/map"
import { branchStock, daysUntil, healthPercent, type StockRow } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import type { Branch, ID, Requisition } from "@/lib/types"
import { useCurrent } from "./use-current"

export interface BranchSummary {
  branch: Branch
  rows: StockRow[]
  health: number
  tone: HealthTone
  skus: number
  units: number
  value: number
  low: number
  out: number
  expiring: number
  expired: number
  staleDays: number | null
  activeReq: Requisition | null
}

/** per-branch stock summary for every branch of the active pharmacy */
export function useNetwork() {
  const db = useDatabase()
  const { pharmacy } = useCurrent()

  return useMemo(() => {
    const now = new Date()
    const branches = db.branches
      .filter((b) => b.pharmacyId === pharmacy?.id && b.active)
      .sort((a, b) => (a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1))
    const order: Requisition["status"][] = ["shipped", "approved", "pending"]
    const summaries: BranchSummary[] = branches.map((b) => {
      const rows = branchStock(db, b.id, now)
      const health = healthPercent(rows)
      const out = rows.filter((r) => r.status === "out").length
      const low = rows.filter((r) => r.status === "low" || r.status === "critical").length
      let expiring = 0
      let expired = 0
      for (const r of rows)
        for (const l of r.lots) {
          if (!l.expiryDate) continue
          const d = daysUntil(l.expiryDate, now)
          if (d < 0) expired++
          else if (d <= db.settings.expiryWarnDays) expiring++
        }
      const staleDays = b.type === "sub" ? (b.lastStockUpdateAt ? -daysUntil(b.lastStockUpdateAt, now) : 999) : null
      const reqs = db.requisitions.filter((r) => r.fromBranchId === b.id && order.includes(r.status))
      reqs.sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status))
      const tone: HealthTone = rows.length === 0 ? "idle" : health < 80 || out >= 3 ? "bad" : health < 92 || out > 0 ? "warn" : "good"
      return {
        branch: b,
        rows,
        health,
        tone,
        skus: rows.filter((r) => r.qty > 0).length,
        units: rows.reduce((s, r) => s + r.qty, 0),
        value: rows.reduce((s, r) => s + r.value, 0),
        low,
        out,
        expiring,
        expired,
        staleDays,
        activeReq: reqs[0] ?? null,
      }
    })
    const info: Record<ID, MapBranchInfo> = Object.fromEntries(
      summaries.map((s) => [s.branch.id, { health: s.health, tone: s.tone }])
    )
    const routes: MapRoute[] = summaries
      .filter((s) => s.branch.type === "sub")
      .map((s) => ({
        toId: s.branch.id,
        status: (s.activeReq?.status as MapRoute["status"]) ?? "idle",
      }))
    return { branches, summaries, info, routes, main: summaries.find((s) => s.branch.type === "main") ?? null }
  }, [db, pharmacy?.id])
}
