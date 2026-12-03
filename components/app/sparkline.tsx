"use client"

import { useEffect, useId, useRef, useState } from "react"
import { cn } from "@/lib/utils"

type Pt = [number, number]

/** monotone cubic path (no overshoot below the baseline, like d3's curveMonotoneX) */
function smoothPath(pts: Pt[]) {
  const n = pts.length
  if (n === 0) return ""
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`
  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0])
    m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1))
  }
  const t: number[] = [m[0]]
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]))
  t.push(m[n - 2])
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += `C${pts[i][0] + h},${pts[i][1] + h * t[i]} ${pts[i + 1][0] - h},${pts[i + 1][1] - h * t[i + 1]} ${pts[i + 1][0]},${pts[i + 1][1]}`
  }
  return d
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * Decorative trend chart for a stat card (no axes; the card states the number).
 * - area: smooth line with a fill fading to transparent
 * - bars: rounded bars; one half solid, the other pale (see `emphasis`)
 * - dots: smooth line with markers and dotted drop lines
 */
export interface SparklineProps {
  data: number[]
  variant?: "area" | "bars" | "dots"
  color?: string
  className?: string
  /** bars only: which half is drawn solid — the latest ("end", default) or the soonest ("start") */
  emphasis?: "end" | "start"
  /** accessible description, e.g. "มูลค่าคงคลัง 14 วัน" */
  label?: string
}

export function Sparkline({ data, variant = "area", color = "var(--chart-1)", className, emphasis = "end", label }: SparklineProps) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const id = useId().replace(/:/g, "")
  const values = data.length ? data : [0]
  const max = Math.max(...values)
  // bars start at zero; lines get a minimum span (25% of the peak) so a 53 → 54 wobble stays a gentle bump
  const min = variant === "bars" ? 0 : Math.min(Math.min(...values), max - Math.max(Math.abs(max) * 0.25, 1))
  const range = max - min || 1

  let body: React.ReactNode = null
  if (w > 0 && h > 0) {
    if (variant === "bars") {
      const n = values.length
      const gap = Math.max(4, Math.min(9, (w / n) * 0.45))
      const bw = Math.max(3, Math.min(14, (w - gap * (n - 1)) / n))
      const r = Math.min(bw / 2, 7)
      const x0 = w - (bw * n + gap * (n - 1)) // right-aligned like the value sits left
      const half = Math.ceil(n / 2)
      const solid = (i: number) => (emphasis === "start" ? i < half : i >= n - half)
      body = values.map((v, i) => {
        const bh = Math.max(bw * 1.5, h * 0.16, ((v - min) / range) * (h - 2))
        return (
          <rect
            key={i}
            x={x0 + i * (bw + gap)}
            y={h - bh}
            width={bw}
            height={bh}
            rx={r}
            fill={color}
            opacity={solid(i) ? 1 : 0.28}
          />
        )
      })
    } else {
      const pad = variant === "dots" ? 6 : 2
      const pts: Pt[] = values.map((v, i) => [
        values.length === 1 ? w / 2 : pad + (i / (values.length - 1)) * (w - pad * 2),
        pad + (1 - (v - min) / range) * (h * 0.78 - pad),
      ])
      const line = smoothPath(pts)
      const area = `${line}L${pts[pts.length - 1][0]},${h}L${pts[0][0]},${h}Z`
      const every = Math.max(1, Math.round((values.length - 1) / 5))
      const marks = variant === "dots" ? pts.filter((_, i) => i % every === 0 || i === pts.length - 1) : []
      body = (
        <>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={variant === "dots" ? 0.14 : 0.22} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#spark-${id})`} />
          {marks.map(([x, y], i) => (
            <line key={`l${i}`} x1={x} x2={x} y1={y} y2={h} stroke={color} strokeOpacity={0.3} strokeWidth={4} strokeDasharray="1 2" />
          ))}
          <path d={line} fill="none" stroke={color} strokeWidth={variant === "dots" ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round" />
          {marks.map(([x, y], i) => (
            <circle key={`c${i}`} cx={x} cy={y} r={4.5} fill={color} stroke="#fff" strokeWidth={1.5} />
          ))}
        </>
      )
    }
  }

  return (
    <div ref={ref} className={cn("relative h-full w-full", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {w > 0 && (
        <svg width={w} height={h} className="absolute inset-0 overflow-visible">
          {body}
        </svg>
      )}
    </div>
  )
}
