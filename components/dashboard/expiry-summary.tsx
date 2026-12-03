import { num } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Three-bucket breakdown of expiring lots. Sits at the bottom of an expiry panel (mt-auto),
 * so a short list still reads as a complete card next to a longer neighbour.
 */
export function ExpirySummary({ days, criticalDays, warnDays }: { days: number[]; criticalDays: number; warnDays: number }) {
  const expired = days.filter((d) => d < 0).length
  const critical = days.filter((d) => d >= 0 && d <= criticalDays).length
  const warn = days.length - expired - critical
  const tiles = [
    { label: "หมดอายุแล้ว", value: expired, tone: "bg-rose-50 text-rose-700 ring-rose-100", dot: "bg-rose-500" },
    { label: `ภายใน ${criticalDays} วัน`, value: critical, tone: "bg-orange-50 text-orange-700 ring-orange-100", dot: "bg-orange-500" },
    { label: `ภายใน ${warnDays} วัน`, value: warn, tone: "bg-amber-50 text-amber-800 ring-amber-100", dot: "bg-amber-400" },
  ]
  return (
    <div className="mt-auto grid grid-cols-3 gap-2 px-1 pt-4">
      {tiles.map((t) => (
        <div key={t.label} className={cn("rounded-xl px-3 py-2.5 ring-1 ring-inset", t.value ? t.tone : "bg-slate-50 text-slate-500 ring-slate-100")}>
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className={cn("size-1.5 rounded-full", t.value ? t.dot : "bg-slate-300")} />
            {t.label}
          </div>
          <div className="num mt-0.5 text-lg leading-tight font-semibold">
            {num(t.value)} <span className="text-[11px] font-normal">ล็อต</span>
          </div>
        </div>
      ))}
    </div>
  )
}
