"use client"

import { Check, ClipboardList, PackageCheck, ShieldCheck, Truck, X } from "lucide-react"
import { dateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Requisition } from "@/lib/types"

const STEPS = [
  { key: "created", label: "ส่งคำขอ", icon: ClipboardList },
  { key: "approved", label: "อนุมัติ", icon: ShieldCheck },
  { key: "shipped", label: "จัดส่ง", icon: Truck },
  { key: "received", label: "รับยา", icon: PackageCheck },
] as const

export function ReqStepper({ req, compact = false }: { req: Requisition; compact?: boolean }) {
  const failed = req.status === "rejected" || req.status === "cancelled"
  const reached = (k: string) => req.history.find((h) => h.status === k)
  const doneIdx = STEPS.reduce((acc, s, i) => (reached(s.key) ? i : acc), 0)

  return (
    <div className="flex items-start">
      {STEPS.map((s, i) => {
        const ev = reached(s.key)
        const done = !!ev
        const current = !failed && i === doneIdx + 1
        const isFailHere = failed && i === doneIdx + 1
        const Icon = isFailHere ? X : done ? Check : s.icon
        return (
          <div key={s.key} className="flex flex-1 flex-col items-center last:flex-none">
            <div className="flex w-full items-center">
              <div
                className={cn(
                  "relative grid shrink-0 place-items-center rounded-full ring-4 transition",
                  compact ? "size-7" : "size-9",
                  done && "bg-gradient-to-br from-indigo-600 to-indigo-400 text-white ring-indigo-100",
                  current && "bg-white text-primary ring-indigo-200",
                  isFailHere && "bg-rose-500 text-white ring-rose-100",
                  !done && !current && !isFailHere && "bg-slate-100 text-slate-400 ring-white"
                )}
              >
                {current && <span className="ping-ring absolute inset-0 rounded-full bg-indigo-400/30" />}
                <Icon className={compact ? "size-3.5" : "size-4"} />
              </div>
              {i < STEPS.length - 1 && (
                <div className="mx-1.5 h-1 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className={cn("h-full rounded-full bg-gradient-to-r from-indigo-600 to-indigo-400 transition-all", reached(STEPS[i + 1].key) ? "w-full" : current ? "w-0" : i < doneIdx ? "w-full" : "w-0")} />
                </div>
              )}
            </div>
            <div className={cn("mt-2 w-full pr-3 text-left", i === STEPS.length - 1 && "w-auto pr-0")}>
              <div className={cn("text-xs font-medium", done ? "text-foreground" : isFailHere ? "text-rose-600" : "text-muted-foreground")}>
                {isFailHere ? (req.status === "rejected" ? "ไม่อนุมัติ" : "ยกเลิก") : s.label}
              </div>
              {!compact && ev && <div className="text-[11px] text-muted-foreground">{dateTime(ev.at)}</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
