"use client"

import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { dayMonth, num } from "@/lib/format"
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
