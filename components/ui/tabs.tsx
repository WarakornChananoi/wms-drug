"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Tabs as TabsPrimitive } from "radix-ui"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-3 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

/*
 * default: segmented control — white track with a crisp ring and soft shadow,
 *          so it stands out on both the tinted page background and white panels.
 *          The active tab is a filled primary pill.
 * line:    underline tabs for dense headers.
 */
const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit max-w-full items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:items-stretch",
  {
    variants: {
      variant: {
        default:
          "gap-1 rounded-xl bg-white p-1 text-slate-600 shadow-[0_1px_2px_oklch(0.3_0.08_266/0.06),0_4px_12px_-6px_oklch(0.35_0.12_266/0.18)] ring-1 ring-slate-900/10 group-data-horizontal/tabs:h-10 dark:bg-card dark:ring-white/10",
        line: "gap-1 rounded-none border-b border-slate-200 bg-transparent text-slate-500 group-data-horizontal/tabs:h-10",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        // base
        "group/tab relative inline-flex h-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[calc(var(--radius-xl)-4px)] px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-200 outline-none select-none group-data-vertical/tabs:h-9 group-data-vertical/tabs:justify-start disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "focus-visible:ring-2 focus-visible:ring-primary/35 focus-visible:ring-offset-2 focus-visible:ring-offset-white",
        // default (segmented) variant
        "group-data-[variant=default]/tabs-list:text-slate-600 group-data-[variant=default]/tabs-list:hover:bg-slate-100 group-data-[variant=default]/tabs-list:hover:text-slate-900",
        "group-data-[variant=default]/tabs-list:data-active:bg-primary group-data-[variant=default]/tabs-list:data-active:text-primary-foreground group-data-[variant=default]/tabs-list:data-active:shadow-md group-data-[variant=default]/tabs-list:data-active:shadow-primary/30 group-data-[variant=default]/tabs-list:data-active:hover:bg-primary",
        "dark:group-data-[variant=default]/tabs-list:text-muted-foreground dark:group-data-[variant=default]/tabs-list:hover:bg-white/5 dark:group-data-[variant=default]/tabs-list:hover:text-foreground",
        // line variant
        "group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:px-3 group-data-[variant=line]/tabs-list:hover:text-slate-900 group-data-[variant=line]/tabs-list:data-active:text-primary",
        "after:absolute after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-2 group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:h-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

/*
 * Count badge for a tab. Inactive it shows its tone; on the active (primary)
 * tab it turns into a translucent white chip so it stays readable.
 * `muted` keeps a toned badge neutral (e.g. when its count is 0).
 */
const tabsBadgeTones = {
  neutral: "bg-slate-100 text-slate-600 ring-slate-200",
  primary: "bg-primary/10 text-primary ring-primary/15",
  amber: "bg-amber-100 text-amber-800 ring-amber-200",
  rose: "bg-rose-100 text-rose-700 ring-rose-200",
  violet: "bg-violet-100 text-violet-700 ring-violet-200",
  emerald: "bg-emerald-100 text-emerald-700 ring-emerald-200",
  sky: "bg-sky-100 text-sky-700 ring-sky-200",
  solidRose: "bg-rose-500 text-white ring-rose-500",
} as const

function TabsBadge({
  className,
  tone = "neutral",
  muted = false,
  ...props
}: React.ComponentProps<"span"> & {
  tone?: keyof typeof tabsBadgeTones
  muted?: boolean
}) {
  return (
    <span
      data-slot="tabs-badge"
      className={cn(
        "num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold ring-1 ring-inset transition-colors",
        tabsBadgeTones[muted ? "neutral" : tone],
        "group-data-[variant=default]/tabs-list:group-data-[state=active]/tab:bg-white/20 group-data-[variant=default]/tabs-list:group-data-[state=active]/tab:text-white group-data-[variant=default]/tabs-list:group-data-[state=active]/tab:ring-white/30",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsBadge, TabsContent, tabsListVariants }
