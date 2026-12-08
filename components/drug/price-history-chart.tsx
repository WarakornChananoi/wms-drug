"use client"

import { useMemo, useState } from "react"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { currentPrices, isoDay } from "@/lib/central"
import { baht2, dateShort } from "@/lib/format"
import type { DrugPrice } from "@/lib/types"
import { cn } from "@/lib/utils"

const DAY = 86_400_000
/** toggle value for the base unit (uom "") */
const BASE = "__base__"
const ymd = (v: string) => new Date(`${v}T00:00:00`)
const shift = (v: string, days: number) => isoDay(new Date(ymd(v).getTime() + days * DAY))

interface Point {
  t: number
  day: string
  price: number | null
  /** price before this step, for the change shown in the tooltip */
  prev: number | null
  /** a real price change, not the padding point at the end */
  change: boolean
}

/**
 * Price in effect over time for one unit: evaluated at every start date and the day after every
 * end date, with the same rule as the live price (lowest minimum quantity, latest start wins).
 */
function timeline(rows: DrugPrice[], uom: string, today: string): Point[] {
  const list = rows.filter((r) => r.uom === uom)
  const days = new Set<string>([today])
  for (const r of list) {
    if (r.startDate) days.add(r.startDate)
    if (r.endDate) days.add(shift(r.endDate, 1))
  }
  const sorted = [...days].sort()
  // a price with no start date was in effect from the beginning: open the line a little before the first date
  if (list.some((r) => !r.startDate)) {
    const span = Math.max(90, (ymd(sorted[sorted.length - 1]).getTime() - ymd(sorted[0]).getTime()) / DAY)
    sorted.unshift(shift(sorted[0], -Math.round(span * 0.15)))
  }
  const points: Point[] = []
  let prev: number | null = null
  for (const day of sorted) {
    const price = currentPrices(list, day).get(uom)?.price ?? null
    if (points.length && price === prev) continue
    points.push({ t: ymd(day).getTime(), day, price, prev, change: true })
    prev = price
  }
  // carry the last price past today (or past the last future step) so the final step has a length
  const last = sorted[sorted.length - 1]
  const span = (ymd(last).getTime() - ymd(sorted[0]).getTime()) / DAY
  const end = shift(last > today ? last : today, Math.max(14, Math.round(span * 0.05)))
  points.push({ t: ymd(end).getTime(), day: end, price: prev, prev, change: false })
  return points
}

const config: ChartConfig = { price: { label: "ราคา", color: "var(--chart-1)" } }

/** step line of the central price per unit over time, with a marker for today */
export function PriceHistoryChart({
  rows,
  units,
  unitLabel,
  today,
  className,
}: {
  rows: DrugPrice[]
  /** units in display order; "" = base unit */
  units: string[]
  unitLabel: (uom: string) => string
  today: string
  className?: string
}) {
  const [picked, setPicked] = useState(units[0] ?? "")
  const uom = units.includes(picked) ? picked : (units[0] ?? "")
  const data = useMemo(() => timeline(rows, uom, today), [rows, uom, today])
  const changes = data.filter((p) => p.change && p.price !== null).length
  const todayT = ymd(today).getTime()

  return (
    <div className={cn("flex min-w-0 flex-col", className)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground">
          ราคาต่อ {unitLabel(uom)} · เปลี่ยนราคา {Math.max(0, changes - 1)} ครั้ง
        </div>
        {units.length > 1 && (
          // the base unit is uom "", which the toggle group reads as "nothing selected": give it a key of its own
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0.5}
            value={uom || BASE}
            onValueChange={(v) => {
              const u = v === BASE ? "" : v
              if (v && units.includes(u)) setPicked(u)
            }}
            className="rounded-[10px] bg-muted p-0.5"
            aria-label="หน่วย"
          >
            {units.map((u) => (
              <ToggleGroupItem
                key={u || BASE}
                value={u || BASE}
                className="h-7 rounded-[8px] px-2.5 text-xs text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-sm"
              >
                {unitLabel(u)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>
      <ChartContainer config={config} className="aspect-auto h-55 w-full">
        <LineChart data={data} margin={{ left: 4, right: 16, top: 16 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 4" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={24}
            tickFormatter={(v: number) => new Date(v).toLocaleDateString("th-TH", { month: "short", year: "2-digit" })}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            domain={[(min: number) => Math.max(0, Math.floor(min * 0.9)), (max: number) => Math.ceil(max * 1.05)]}
            tickFormatter={(v: number) => `฿${v.toLocaleString("th-TH")}`}
          />
          <ReferenceLine
            x={todayT}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 3"
            strokeOpacity={0.5}
            label={{ value: "วันนี้", position: "insideTopRight", fontSize: 11, fill: "var(--muted-foreground)" }}
          />
          <ChartTooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as Point | undefined
              if (!active || !p) return null
              const diff = p.change && p.price !== null && p.prev !== null ? p.price - p.prev : null
              return (
                <div className="grid min-w-40 gap-1 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-medium">{p.change ? `มีผล ${dateShort(ymd(p.day))}` : "ราคาล่าสุด"}</div>
                  <div className="flex items-center gap-2">
                    <span className="h-0.5 w-2.5 rounded-full" style={{ background: "var(--chart-1)" }} />
                    <span className="text-muted-foreground">ต่อ {unitLabel(uom)}</span>
                    <span className="num ml-auto font-semibold text-foreground">{p.price === null ? "ไม่มีราคา" : baht2(p.price)}</span>
                  </div>
                  {diff !== null && diff !== 0 && (
                    <div className={cn("num text-right", diff > 0 ? "text-rose-600" : "text-emerald-600")}>
                      {diff > 0 ? "+" : "−"}
                      {baht2(Math.abs(diff))} ({diff > 0 ? "+" : "−"}
                      {((Math.abs(diff) / (p.prev || 1)) * 100).toFixed(1)}%)
                    </div>
                  )}
                </div>
              )
            }}
          />
          <Line
            dataKey="price"
            type="stepAfter"
            stroke="var(--color-price)"
            strokeWidth={2}
            connectNulls={false}
            isAnimationActive={false}
            activeDot={{ r: 4, strokeWidth: 0, fill: "var(--color-price)" }}
            dot={(props: { cx?: number; cy?: number; index?: number; payload?: Point }) => {
              const { cx, cy, index, payload } = props
              const key = `dot-${index}`
              if (cx == null || cy == null || !payload?.change || payload.price === null) return <g key={key} />
              const future = payload.t > todayT
              return <circle key={key} cx={cx} cy={cy} r={3.5} fill={future ? "#fff" : "var(--color-price)"} stroke="var(--color-price)" strokeWidth={1.5} />
            }}
          />
        </LineChart>
      </ChartContainer>
    </div>
  )
}
