"use client"

import { useId } from "react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { dateMed, dateShort, dayMonth, num } from "@/lib/format"
import { dayKey, MOVEMENT_SPAN, type MovementPeriod, type MovementPoint } from "@/lib/selectors"
import { cn } from "@/lib/utils"

export interface Series {
  key: string
  label: string
  /** css color, e.g. var(--chart-1) */
  color: string
}

function toConfig(series: Series[]): ChartConfig {
  return Object.fromEntries(series.map((s) => [s.key, { label: s.label, color: s.color }]))
}

const tickDate = (v: string) => dayMonth(v)
const tickNum = (v: number) => (v >= 1000 ? `${Number((v / 1000).toFixed(v % 1000 === 0 || v >= 10000 ? 0 : 1))}k` : String(v))

/** time series of quantities (area, 2px lines, soft fill) */
export function TrendArea({
  data,
  series,
  className,
  unit = "หน่วย",
}: {
  data: Record<string, string | number>[]
  series: Series[]
  className?: string
  unit?: string
}) {
  return (
    <ChartContainer config={toConfig(series)} className={cn("aspect-auto h-[260px] w-full", className)}>
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${s.key})`} stopOpacity={0.22} />
              <stop offset="100%" stopColor={`var(--color-${s.key})`} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 4" />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={tickDate} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={tickNum} />
        <ChartTooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, p) => (p?.[0]?.payload?.date ? dayMonth(p[0].payload.date) : "")}
              formatter={(value, name, item) => (
                <div className="flex w-full items-center gap-2">
                  <span className="size-2.5 rounded-[3px]" style={{ background: item.color }} />
                  <span className="text-muted-foreground">{series.find((s) => s.key === name)?.label}</span>
                  <span className="num ml-auto font-medium text-foreground">
                    {num(Number(value))} {unit}
                  </span>
                </div>
              )}
            />
          }
        />
        {series.map((s) => (
          <Area
            key={s.key}
            dataKey={s.key}
            type="monotone"
            stroke={`var(--color-${s.key})`}
            strokeWidth={2}
            fill={`url(#fill-${s.key})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
          />
        ))}
        {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
      </AreaChart>
    </ChartContainer>
  )
}

const ymd = (v: string) => new Date(`${v}T00:00:00`)
const beYear = (v: string) => String(ymd(v).getFullYear() + 543)

/** x-axis tick, tooltip title and stock label for each period */
const PERIOD_FMT: Record<MovementPeriod, { tick: (p: MovementPoint) => string; title: (p: MovementPoint) => string; stock: string }> = {
  day: { tick: (p) => dayMonth(p.date), title: (p) => dateMed(p.date), stock: "คงคลังสิ้นวัน" },
  week: {
    tick: (p) => dayMonth(p.date),
    title: (p) => `สัปดาห์ ${dayMonth(p.date)} – ${dateShort(p.end)}`,
    stock: "คงคลังสิ้นสัปดาห์",
  },
  month: {
    tick: (p) => ymd(p.date).toLocaleDateString("th-TH", { month: "short", year: "2-digit" }),
    title: (p) => ymd(p.date).toLocaleDateString("th-TH", { month: "long", year: "numeric" }),
    stock: "คงคลังสิ้นเดือน",
  },
  year: { tick: (p) => beYear(p.date), title: (p) => `ปี ${beYear(p.date)}`, stock: "คงคลังสิ้นปี" },
}

const STOCK_COLOR = "var(--chart-1)"
const IN_COLOR = "var(--chart-3)"
const OUT_COLOR = "var(--chart-2)"

export const MOVEMENT_PERIODS: Record<MovementPeriod, { label: string; span: string }> = {
  day: { label: "วัน", span: `${MOVEMENT_SPAN.day} วัน` },
  week: { label: "สัปดาห์", span: `${MOVEMENT_SPAN.week} สัปดาห์` },
  month: { label: "เดือน", span: `${MOVEMENT_SPAN.month} เดือน` },
  year: { label: "ปี", span: `${MOVEMENT_SPAN.year} ปี` },
}

/** day / week / month / year switch for a panel header */
export function MovementPeriodToggle({ value, onChange }: { value: MovementPeriod; onChange: (p: MovementPeriod) => void }) {
  return (
    <ToggleGroup type="single" size="sm" spacing={0.5} value={value} onValueChange={(v) => v && onChange(v as MovementPeriod)} className="shrink-0 rounded-[10px] bg-muted p-0.5" aria-label="ช่วงเวลา">
      {(Object.keys(MOVEMENT_PERIODS) as MovementPeriod[]).map((k) => (
        <ToggleGroupItem
          key={k}
          value={k}
          className="h-7 rounded-[8px] px-2.5 text-xs text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-sm"
        >
          {MOVEMENT_PERIODS[k].label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** one stock-level line; buckets with stock in or out get a coloured dot on the line */
export function StockMovementLine({
  data,
  period = "day",
  className,
  fill = false,
  unit = "หน่วย",
  stockLabel = "จำนวนยาในคลัง",
  inLabel = "รับเข้า",
  outLabel = "จ่ายออกให้สาขา",
}: {
  data: MovementPoint[]
  period?: MovementPeriod
  className?: string
  /** stretch the plot to the wrapper's height instead of a fixed 260px */
  fill?: boolean
  unit?: string
  stockLabel?: string
  inLabel?: string
  outLabel?: string
}) {
  const gradientId = `fill-stock-${useId().replace(/:/g, "")}`
  const fmt = PERIOD_FMT[period]
  const today = dayKey(new Date())
  const rows = data.map((p) => ({ ...p, label: fmt.tick(p) }))
  const config: ChartConfig = { units: { label: stockLabel, color: STOCK_COLOR } }
  return (
    <div className={cn("flex w-full flex-col", className)}>
      <ChartContainer config={config} className={cn("aspect-auto w-full", fill ? "min-h-0 flex-1" : "h-[260px]")}>
        <AreaChart data={rows} margin={{ left: 4, right: 12, top: 12 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-units)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--color-units)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={period === "day" ? 28 : 12} />
          <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={tickNum} domain={["auto", "auto"]} />
          <ChartTooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as MovementPoint | undefined
              if (!active || !p) return null
              const current = p.end === today
              return (
                <div className="grid min-w-[11rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-medium">{fmt.title(p)}</div>
                  <TipRow color={STOCK_COLOR} label={current ? "คงคลังปัจจุบัน" : fmt.stock} value={`${num(p.units)} ${unit}`} bold />
                  {p.in > 0 && <TipRow color={IN_COLOR} label={inLabel} value={`+${num(p.in)} ${unit}`} dot />}
                  {p.out > 0 && <TipRow color={OUT_COLOR} label={outLabel} value={`−${num(p.out)} ${unit}`} dot />}
                </div>
              )
            }}
          />
          <Area
            dataKey="units"
            type="monotone"
            stroke="var(--color-units)"
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
            activeDot={{ r: 3, strokeWidth: 0, fill: "var(--color-units)" }}
            dot={(props: { cx?: number; cy?: number; index?: number; payload?: MovementPoint }) => {
              const { cx, cy, index, payload } = props
              const key = `dot-${index}`
              if (cx == null || cy == null || !payload) return <g key={key} />
              const hasIn = payload.in > 0
              const hasOut = payload.out > 0
              if (!hasIn && !hasOut) return <g key={key} />
              // both in one bucket: sit the two dots side by side on the line
              const off = hasIn && hasOut ? 4 : 0
              return (
                <g key={key}>
                  {hasIn && <circle cx={cx - off} cy={cy} r={4.5} fill={IN_COLOR} stroke="#fff" strokeWidth={1.5} />}
                  {hasOut && <circle cx={cx + off} cy={cy} r={4.5} fill={OUT_COLOR} stroke="#fff" strokeWidth={1.5} />}
                </g>
              )
            }}
          />
        </AreaChart>
      </ChartContainer>
      <div className="mt-2 flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full" style={{ background: STOCK_COLOR }} /> {stockLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: IN_COLOR }} /> {inLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: OUT_COLOR }} /> {outLabel}
        </span>
      </div>
    </div>
  )
}

function TipRow({ color, label, value, dot, bold }: { color: string; label: string; value: string; dot?: boolean; bold?: boolean }) {
  return (
    <div className="flex w-full items-center gap-2">
      <span className={cn(dot ? "size-2.5 rounded-full" : "h-0.5 w-2.5 rounded-full")} style={{ background: color }} />
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("num ml-auto text-foreground", bold ? "font-semibold" : "font-medium")}>{value}</span>
    </div>
  )
}

/** single-series daily bars */
export function DailyBars({
  data,
  dataKey,
  label,
  color = "var(--chart-1)",
  className,
  unit = "หน่วย",
}: {
  data: Record<string, string | number>[]
  dataKey: string
  label: string
  color?: string
  className?: string
  unit?: string
}) {
  return (
    <ChartContainer config={{ [dataKey]: { label, color } }} className={cn("aspect-auto h-[240px] w-full", className)}>
      <BarChart data={data} margin={{ left: 4, right: 8, top: 8 }} barCategoryGap={4}>
        <CartesianGrid vertical={false} strokeDasharray="3 4" />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={20} tickFormatter={tickDate} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={tickNum} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              hideIndicator
              labelFormatter={(_, p) => (p?.[0]?.payload?.date ? dayMonth(p[0].payload.date) : "")}
              formatter={(value) => (
                <span className="num font-medium">
                  {label} {num(Number(value))} {unit}
                </span>
              )}
            />
          }
        />
        <Bar dataKey={dataKey} fill={`var(--color-${dataKey})`} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ChartContainer>
  )
}

/** magnitude list: horizontal bars, one hue, direct labels */
export function BarList({
  items,
  format = num,
  className,
}: {
  items: { key: string; label: React.ReactNode; value: number; sub?: React.ReactNode; color?: string }[]
  format?: (n: number) => string
  className?: string
}) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className={cn("space-y-3", className)}>
      {items.map((i) => (
        <div key={i.key} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <div className="min-w-0 truncate">{i.label}</div>
            <div className="num shrink-0 font-medium">{format(i.value)}</div>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100">
            <div
              className="h-full rounded-full transition-all group-hover:opacity-80"
              style={{ width: `${Math.max(2, (i.value / max) * 100)}%`, background: i.color ?? "var(--chart-1)" }}
              title={`${format(i.value)}`}
            />
          </div>
          {i.sub && <div className="mt-1 text-[11px] text-muted-foreground">{i.sub}</div>}
        </div>
      ))}
    </div>
  )
}
