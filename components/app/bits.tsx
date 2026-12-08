"use client"

import Link from "next/link"
import { ArrowDown, ArrowRight, ArrowUpRight, CircleAlert, Lock, type LucideIcon } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Sparkline, type SparklineProps } from "@/components/app/sparkline"
import { REQ_STATUS, STOCK_STATUS, type StockStatus } from "@/lib/constants"
import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Branch, ReqStatus, User } from "@/lib/types"

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  eyebrow?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-medium text-primary">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Panel({
  title,
  description,
  action,
  children,
  footer,
  className,
  bodyClassName,
  icon: Icon,
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  /** pinned to the bottom, so panels sharing a grid row line their footers up */
  footer?: React.ReactNode
  className?: string
  bodyClassName?: string
  icon?: LucideIcon
}) {
  return (
    <section className={cn("panel flex flex-col", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
                {Icon && <Icon className="size-4 text-primary" />}
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn("flex-1 px-5 pb-5", !title && !action && "pt-5", bodyClassName)}>{children}</div>
      {footer && <div className="mt-auto flex items-center justify-between gap-3 border-t px-5 py-2.5 text-xs text-muted-foreground">{footer}</div>}
    </section>
  )
}

/**
 * Side column whose height follows the main column of the same grid row (it never makes the row taller),
 * so a long list beside short content scrolls inside its panel instead of leaving a gap under the main column.
 * Give the child panel `className="min-h-0 flex-1"` and a scrolling body (`min-h-0 overflow-y-auto`).
 * Below xl the columns stack and it is a plain block.
 */
export function ColumnFill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative min-w-0 xl:min-h-[28rem]", className)}>
      <div className="flex flex-col gap-5 xl:absolute xl:inset-0">{children}</div>
    </div>
  )
}

/** a row of selectable cards: scrolls sideways on small screens, one evenly filled row on wide ones */
export function ChoiceGrid({ children, className, label }: { children: React.ReactNode; className?: string; label: string }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "-mx-1 flex gap-2.5 overflow-x-auto px-1 pt-1 pb-2 xl:grid xl:grid-cols-[repeat(auto-fit,minmax(130px,1fr))] xl:overflow-visible",
        className
      )}
    >
      {children}
    </div>
  )
}

export function ChoiceCard({
  icon,
  title,
  description,
  badge,
  active,
  onClick,
  tileStyle,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  badge?: React.ReactNode
  active: boolean
  onClick: () => void
  /** custom colour for the icon tile while not selected (e.g. a role colour) */
  tileStyle?: React.CSSProperties
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "group relative flex w-[200px] shrink-0 flex-col gap-3 overflow-hidden rounded-2xl p-3.5 text-left ring-1 transition duration-200 outline-none focus-visible:ring-2 focus-visible:ring-primary xl:w-auto",
        active
          ? "bg-gradient-to-br from-indigo-600 to-indigo-400 text-white shadow-[0_14px_28px_-14px_rgba(59,93,224,0.95)] ring-indigo-500/60"
          : "bg-card/80 ring-slate-900/[0.06] hover:-translate-y-0.5 hover:bg-card hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]"
      )}
    >
      {active && <span className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-white/15 blur-[2px]" />}
      <div className="relative flex items-start justify-between gap-2">
        <div
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-xl transition [&_svg]:size-[18px]",
            active ? "bg-white/20 text-white ring-1 ring-white/30" : !tileStyle && "bg-secondary text-primary group-hover:bg-indigo-100",
            !active && tileStyle && "text-white"
          )}
          style={active ? undefined : tileStyle}
        >
          {icon}
        </div>
        {badge && <div className={cn("text-[10px] font-medium", active ? "text-white/90" : "text-muted-foreground")}>{badge}</div>}
      </div>
      <div className="relative min-w-0">
        <div className="text-[13.5px] leading-snug font-semibold">{title}</div>
        {description && (
          <div className={cn("mt-1 line-clamp-2 text-[11.5px] leading-relaxed xl:max-[1679px]:hidden", active ? "text-white/80" : "text-muted-foreground")}>{description}</div>
        )}
      </div>
    </button>
  )
}

export type StatTone = "indigo" | "sky" | "amber" | "orange" | "rose" | "pink" | "emerald" | "violet" | "slate"

/** glossy icon tile gradient + the accent used for the sparkline and trend arrow */
const STAT_TONES: Record<StatTone, { tile: string; glow: string; accent: string }> = {
  indigo: { tile: "from-[#97a3ff] to-[#5b63f0]", glow: "rgba(91,99,240,0.55)", accent: "#4f63e6" },
  violet: { tile: "from-[#c3a1ff] to-[#7c4dea]", glow: "rgba(124,77,234,0.5)", accent: "#7c4dea" },
  sky: { tile: "from-[#7fd0ff] to-[#2b8de6]", glow: "rgba(43,141,230,0.5)", accent: "#2b8de6" },
  amber: { tile: "from-[#fcc54a] to-[#e3860b]", glow: "rgba(227,134,11,0.5)", accent: "#e3960b" },
  orange: { tile: "from-[#ffa36a] to-[#ec5a2b]", glow: "rgba(236,90,43,0.5)", accent: "#ec5a2b" },
  rose: { tile: "from-[#ff8a9d] to-[#e5384f]", glow: "rgba(229,56,79,0.5)", accent: "#e5384f" },
  pink: { tile: "from-[#ff94c2] to-[#ea4c8c]", glow: "rgba(234,76,140,0.5)", accent: "#ea4c8c" },
  emerald: { tile: "from-[#5fe3ab] to-[#15a873]", glow: "rgba(21,168,115,0.5)", accent: "#22b573" },
  slate: { tile: "from-[#b2bbcd] to-[#66728b]", glow: "rgba(102,114,139,0.45)", accent: "#66728b" },
}

export function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  hint,
  note,
  info,
  trend,
  spark,
  tone = "indigo",
  className,
  children,
  href,
}: {
  icon: LucideIcon
  label: string
  value: React.ReactNode
  unit?: string
  /** context line under the title (period, scope) */
  hint?: React.ReactNode
  /** line under the value, shown when there is no trend */
  note?: React.ReactNode
  /** details behind the (!) icon */
  info?: React.ReactNode
  /** % change; null hides it. `suffix` names what changed or since when */
  trend?: { value: number | null; suffix?: string }
  spark?: { data: number[]; variant?: SparklineProps["variant"]; color?: string; emphasis?: SparklineProps["emphasis"]; label?: string }
  tone?: StatTone
  className?: string
  children?: React.ReactNode
  href?: string
}) {
  const t = STAT_TONES[tone]
  const accent = spark?.color ?? t.accent
  const tv = trend?.value
  const dir = tv === null || tv === undefined ? null : Math.abs(tv) < 0.05 ? "flat" : tv > 0 ? "up" : "down"
  const Arrow = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDown : ArrowRight
  const pct = tv !== null && tv !== undefined ? Math.abs(tv) : 0

  const body = (
    <div
      className={cn(
        "@container group relative flex h-full flex-col overflow-hidden rounded-[26px] bg-white p-5 ring-1 ring-slate-900/[0.04] transition duration-200 sm:p-6",
        "shadow-[0_1px_2px_rgba(15,23,42,0.04),0_22px_44px_-26px_rgba(30,41,90,0.28)]",
        href && "hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(15,23,42,0.05),0_28px_50px_-24px_rgba(30,41,90,0.36)]",
        className
      )}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={cn("relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-gradient-to-b text-white", t.tile)}
          style={{ boxShadow: `inset 0 1px 1px rgba(255,255,255,0.55), inset 0 -3px 6px rgba(0,0,0,0.12), 0 8px 16px -8px ${t.glow}` }}
        >
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
          <Icon className="relative size-[21px] drop-shadow-[0_1px_1px_rgba(0,0,0,0.15)]" strokeWidth={2.1} />
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="truncate text-[15px] leading-snug font-semibold tracking-tight text-foreground">{label}</div>
          {hint && <div className="mt-0.5 truncate text-[13px] text-muted-foreground">{hint}</div>}
        </div>
        {info && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="-mt-0.5 -mr-1 grid size-7 shrink-0 place-items-center rounded-full text-slate-400 transition hover:text-slate-600">
                <CircleAlert className="size-[18px]" strokeWidth={1.6} />
                <span className="sr-only">รายละเอียด</span>
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64">
              {info}
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      <div className={cn("mt-auto flex flex-col gap-4 pt-6", spark && "@[19rem]:flex-row @[19rem]:items-end @[19rem]:justify-between")}>
        <div className="min-w-0 shrink-0">
          <div className="flex items-baseline gap-1">
            <span className="num text-[32px] leading-none font-semibold tracking-[-0.035em] text-slate-950 @[19rem]:text-[36px]">{value}</span>
            {unit && <span className="text-[15px] font-semibold text-slate-700">{unit}</span>}
          </div>
          {dir ? (
            <div className="mt-2.5 flex items-center gap-1 text-[13px] text-muted-foreground">
              <span>
                {dir === "up" ? "เพิ่มขึ้น" : dir === "down" ? "ลดลง" : "คงที่"}
                {dir !== "flat" && <span className="num"> {pct >= 100 ? Math.round(pct) : pct.toFixed(1)}%</span>}
              </span>
              <Arrow className="size-3.5" strokeWidth={2.2} style={{ color: dir === "down" ? "#e5384f" : accent }} />
              {trend?.suffix && <span className="truncate text-slate-400">{trend.suffix}</span>}
            </div>
          ) : (
            note && <div className="mt-2.5 truncate text-[13px] text-muted-foreground">{note}</div>
          )}
        </div>
        {spark && (
          <div className="h-14 w-full @[19rem]:h-[72px] @[19rem]:max-w-[58%] @[19rem]:flex-1">
            <Sparkline data={spark.data} variant={spark.variant} color={accent} emphasis={spark.emphasis} label={spark.label} />
          </div>
        )}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
  return href ? (
    <Link href={href} className="block h-full rounded-[26px] outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {body}
    </Link>
  ) : (
    body
  )
}

export function Pill({ className, dot, children }: { className?: string; dot?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", className)}>
      {dot && <span className={cn("size-1.5 rounded-full", dot)} />}
      {children}
    </span>
  )
}

export function StockStatusPill({ status }: { status: StockStatus }) {
  const s = STOCK_STATUS[status]
  return (
    <Pill className={s.className} dot={s.dot}>
      {s.label}
    </Pill>
  )
}

export function ReqStatusPill({ status }: { status: ReqStatus }) {
  const s = REQ_STATUS[status]
  return (
    <Pill className={s.className} dot={s.dot}>
      {s.label}
    </Pill>
  )
}

export function BranchTypeBadge({ type, className }: { type: Branch["type"]; className?: string }) {
  return type === "main" ? (
    <Pill className={cn("bg-indigo-600 text-white ring-indigo-600", className)}>คลังกลาง</Pill>
  ) : (
    <Pill className={cn("bg-sky-50 text-sky-700 ring-sky-200", className)}>สาขาย่อย</Pill>
  )
}

export function UserAvatar({ user, className }: { user: Pick<User, "name" | "avatarColor">; className?: string }) {
  return (
    <Avatar className={cn("size-8", className)}>
      <AvatarFallback className="text-[11px] font-semibold text-white" style={{ background: `linear-gradient(135deg, ${user.avatarColor}, ${user.avatarColor}cc)` }}>
        {initials(user.name)}
      </AvatarFallback>
    </Avatar>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 py-12 text-center", className)}>
      <div className="grid size-12 place-items-center rounded-2xl bg-secondary text-primary">
        <Icon className="size-5" />
      </div>
      <div className="mt-1 font-medium">{title}</div>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Forbidden({ message }: { message?: string }) {
  return (
    <div className="panel mx-auto mt-10 max-w-lg">
      <EmptyState
        icon={Lock}
        title="ไม่มีสิทธิ์เข้าถึงหน้านี้"
        description={message ?? "บทบาทของคุณไม่มีสิทธิ์ใช้งานส่วนนี้ ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์เพิ่มเติม"}
        action={
          <Button asChild variant="outline">
            <Link href="/dashboard">กลับแดชบอร์ด</Link>
          </Button>
        }
      />
    </div>
  )
}

export function MeterBar({
  value,
  max,
  className,
  barClassName,
  marker,
}: {
  value: number
  max: number
  className?: string
  barClassName?: string
  /** optional marker position (e.g. reorder point) */
  marker?: number
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const m = marker !== undefined && max > 0 ? Math.min(100, Math.max(0, (marker / max) * 100)) : null
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={cn("relative h-1.5 w-full rounded-sm bg-slate-200/70 dark:bg-white/10", className)}
    >
      {pct > 0 && (
        <div
          className={cn("h-full min-w-1 rounded-sm transition-[width] duration-300 ease-out", barClassName ?? "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      )}
      {/* reorder point: a thin tick slightly taller than the track */}
      {m !== null && (
        <span aria-hidden className="absolute -inset-y-0.5 w-px -translate-x-1/2 bg-slate-500" style={{ left: `${m}%` }} />
      )}
    </div>
  )
}
