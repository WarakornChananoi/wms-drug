import { cn } from "@/lib/utils"

function Item({ dot, line, label }: { dot?: string; line?: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      {line ? <span className="h-0.5 w-4 rounded-full" style={{ background: line }} /> : <span className={cn("size-2 rounded-full", dot)} />}
      {label}
    </span>
  )
}

/** Key for NetworkMap's branch colours and route lines; place it inside a `relative` map wrapper */
export function NetworkMapLegend({ className }: { className?: string }) {
  return (
    <div className={cn("glass absolute bottom-3 left-3 z-[500] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-[11px] text-slate-600", className)}>
      <Item dot="bg-emerald-500" label="ปกติ" />
      <Item dot="bg-amber-500" label="มียาใกล้หมด" />
      <Item dot="bg-rose-500" label="มียาหมด" />
      <span className="h-3 w-px bg-slate-300" />
      <Item line="#0ea5e9" label="กำลังจัดส่ง" />
      <Item line="#f59e0b" label="รออนุมัติ" />
    </div>
  )
}
