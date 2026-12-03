"use client"

import { use, useEffect } from "react"
import { browser } from "react-dom"
import { Loader2 } from "lucide-react"
import { useDB } from "@/lib/store"
import { Brand } from "./brand"

export function Splash({ label = "กำลังโหลดข้อมูล…" }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5">
      <Brand size="lg" />
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> {label}
      </div>
    </div>
  )
}

/**
 * Renders children only in the browser, after the IndexedDB database has
 * been loaded (or seeded from the JSON mock files on first visit).
 */
export function DataGate({ children }: { children: React.ReactNode }) {
  use(browser("ข้อมูลทั้งหมดถูกเก็บใน IndexedDB ของเบราว์เซอร์"))
  const status = useDB((s) => s.status)
  const error = useDB((s) => s.error)
  const init = useDB((s) => s.init)

  useEffect(() => {
    init()
  }, [init])

  if (status === "error")
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center text-sm text-destructive">
        โหลดข้อมูลไม่สำเร็จ: {error}
      </div>
    )
  if (status !== "ready") return <Splash label={status === "loading" ? "กำลังเตรียมข้อมูลตัวอย่าง…" : undefined} />
  return <>{children}</>
}
