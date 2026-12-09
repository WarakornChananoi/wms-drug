"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { duePriceSchedules, runDuePriceSchedules } from "@/lib/actions"
import { useDB } from "@/lib/store"
import type { PriceSchedule } from "@/lib/types"

const CHECK_MS = 15_000

/**
 * Runs scheduled branch price updates when their time comes. Data lives in the browser, so a
 * schedule runs while the app is open in any tab (or right after it is next opened, if it was due
 * while closed). A toast is shown for the schedules of `branchId` (the branch being viewed).
 */
export function usePriceScheduler(branchId: string | null | undefined) {
  const branchRef = useRef(branchId)
  useEffect(() => {
    branchRef.current = branchId
  }, [branchId])
  useEffect(() => {
    const tick = () => {
      const { db, commit } = useDB.getState()
      if (!db || !duePriceSchedules(db).length) return
      let finished: PriceSchedule[] = []
      commit((d) => {
        const [next, done] = runDuePriceSchedules(d)
        finished = done
        return next
      })
      const mine = finished.filter((s) => s.branchId === branchRef.current)
      if (!mine.length) return
      const lines = mine.reduce((n, s) => n + (s.applied ?? 0), 0)
      toast.success("อัปเดตราคาคลังกลางตามเวลาที่ตั้งไว้แล้ว", {
        description: lines ? `เปลี่ยนราคา ${lines.toLocaleString()} รายการ — สาขาย่อยต้องตรวจสอบราคาก่อนใช้ราคาใหม่` : "ราคาตรงกับที่ตั้งไว้อยู่แล้ว",
      })
    }
    tick()
    const timer = setInterval(tick, CHECK_MS)
    const onVisible = () => document.visibilityState === "visible" && tick()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])
}
