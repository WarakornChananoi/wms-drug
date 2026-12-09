"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ChevronLeft, Menu } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useAlerts, useNotifications } from "@/hooks/use-alerts"
import { usePriceScheduler } from "@/hooks/use-price-scheduler"
import { useCurrent, useCurrentOptional } from "@/hooks/use-current"
import { useDatabase, useUI } from "@/lib/store"
import { cn } from "@/lib/utils"
import { CartButton } from "@/components/cart/cart-button"
import { UserAvatar } from "./bits"
import { Brand, BrandMark } from "./brand"
import { BranchSwitcher } from "./branch-switcher"
import { CommandMenu } from "./command-menu"
import { DataGate, Splash } from "./data-gate"
import { priceDiffs } from "@/lib/central"
import { NAV, navVisible } from "./nav"
import { NotificationBell } from "./notification-bell"
import { UserMenu } from "./user-menu"

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <DataGate>
      <AuthedShell>{children}</AuthedShell>
    </DataGate>
  )
}

function AuthedShell({ children }: { children: React.ReactNode }) {
  const ctx = useCurrentOptional()
  const router = useRouter()
  useEffect(() => {
    if (!ctx) router.replace("/login")
  }, [ctx, router])
  if (!ctx) return <Splash label="กำลังไปหน้าเข้าสู่ระบบ…" />
  return <ShellLayout>{children}</ShellLayout>
}

function ShellLayout({ children }: { children: React.ReactNode }) {
  const collapsed = useUI((s) => s.sidebarCollapsed)
  const toggle = useUI((s) => s.toggleSidebar)
  const { branch } = useCurrent()
  usePriceScheduler(branch?.id)

  // Ctrl/⌘ + B toggles the sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [toggle])

  return (
    <div className="min-h-dvh">
      <aside
        className={cn(
          "no-print fixed inset-y-3 left-3 z-30 hidden transition-[width] duration-300 ease-out lg:flex",
          collapsed ? "w-[76px]" : "w-[252px]"
        )}
      >
        <SidebarContent collapsed={collapsed} />
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
              aria-expanded={!collapsed}
              className="absolute top-[30px] -right-3 grid size-6 place-items-center rounded-full bg-white text-slate-500 shadow-md ring-1 ring-slate-900/10 transition hover:text-primary"
            >
              <ChevronLeft className={cn("size-3.5 transition-transform duration-300", collapsed && "rotate-180")} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? "ขยายเมนู" : "ย่อเมนู"} <span className="opacity-60">Ctrl+B</span>
          </TooltipContent>
        </Tooltip>
      </aside>
      <div
        className={cn(
          "flex min-h-dvh min-w-0 flex-col transition-[padding] duration-300 ease-out print:pl-0!",
          collapsed ? "lg:pl-[92px]" : "lg:pl-[268px]"
        )}
      >
        <Topbar />
        <main className="flex-1 px-4 pt-2 pb-10 sm:px-6 lg:pr-6 lg:pl-3 print:p-0!">{children}</main>
      </div>
      <Watchers />
    </div>
  )
}

function SidebarContent({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const pathname = usePathname()
  const db = useDatabase()
  const current = useCurrent()
  const { can, branch, isMain, user, role, pharmacy } = current
  const alerts = useAlerts()

  const reqBadge = useMemo(() => {
    if (!branch) return 0
    return db.requisitions.filter((r) =>
      isMain ? r.toBranchId === branch.id && (r.status === "pending" || r.status === "approved") : r.fromBranchId === branch.id && r.status === "shipped"
    ).length
  }, [db.requisitions, branch, isMain])
  const alertBadge = alerts.filter((a) => a.level !== "info").length
  const priceBadge = useMemo(
    () => (branch && !isMain && can("price.review") ? priceDiffs(db, branch.id).length : 0),
    [db, branch, isMain, can]
  )

  return (
    <div className="glass flex h-full w-full flex-col overflow-hidden rounded-3xl">
      <div className={cn("pt-5 pb-4", collapsed ? "flex justify-center px-0" : "px-5")}>
        {collapsed ? <BrandMark /> : <Brand subtitle={pharmacy?.shortName ?? "Pharmacy WMS"} />}
      </div>
      <nav className={cn("flex-1 space-y-4 overflow-x-hidden overflow-y-auto pb-3", collapsed ? "px-2.5" : "px-3")}>
        {NAV.map((g) => {
          const items = g.items.filter((i) => navVisible(i, current))
          if (!items.length) return null
          return (
            <div key={g.label}>
              {collapsed ? (
                <div className="mx-auto mb-2 h-px w-6 bg-slate-300/70" aria-hidden />
              ) : (
                <div className="px-3 pb-1.5 text-[11px] font-medium tracking-wide whitespace-nowrap text-muted-foreground/80 uppercase">{g.label}</div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
                  const badge = item.badge === "alerts" ? alertBadge : item.badge === "requisitions" ? reqBadge : item.badge === "prices" ? priceBadge : 0
                  const badgeText = badge > 99 ? "99+" : badge
                  const badgeColor = active ? "bg-white/25 text-white" : item.badge === "alerts" ? "bg-rose-500 text-white" : "bg-indigo-100 text-indigo-700"
                  const link = (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      aria-label={collapsed ? item.label : undefined}
                      className={cn(
                        "group relative flex h-10 items-center rounded-xl text-[13.5px] font-medium text-slate-600 transition",
                        collapsed ? "justify-center px-0" : "gap-3 px-3",
                        active
                          ? "bg-gradient-to-r from-indigo-600 to-indigo-400 text-white shadow-[0_8px_20px_-10px_rgba(59,93,224,0.9)]"
                          : "hover:bg-white hover:text-foreground hover:shadow-sm"
                      )}
                    >
                      <item.icon className={cn("size-[18px] shrink-0", active ? "text-white" : "text-slate-400 group-hover:text-primary")} />
                      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                      {badge > 0 &&
                        (collapsed ? (
                          <span
                            className={cn(
                              "num absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9.5px] font-semibold ring-2 ring-white",
                              active && item.badge !== "alerts" ? "bg-white text-indigo-700" : item.badge === "alerts" ? "bg-rose-500 text-white" : "bg-indigo-100 text-indigo-700"
                            )}
                          >
                            {badgeText}
                          </span>
                        ) : (
                          <span className={cn("num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold", badgeColor)}>{badgeText}</span>
                        ))}
                    </Link>
                  )
                  if (!collapsed) return link
                  return (
                    <Tooltip key={item.href}>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right" sideOffset={8}>
                        {item.label}
                        {badge > 0 && <span className="num opacity-70">({badgeText})</span>}
                      </TooltipContent>
                    </Tooltip>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="m-2.5 mt-0 grid place-items-center rounded-[calc(var(--radius-3xl)-10px)] bg-white/80 p-2 ring-1 ring-slate-900/5">
              <UserAvatar user={user} className="size-9" />
            </div>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {user.name} · {role.name}
          </TooltipContent>
        </Tooltip>
      ) : (
        <div className="m-3 mt-0 flex items-center gap-2.5 rounded-[calc(var(--radius-3xl)-12px)] bg-white/80 p-2.5 ring-1 ring-slate-900/5">
          <UserAvatar user={user} className="size-9" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-medium">{user.name}</div>
            <div className="truncate text-[11px] text-muted-foreground">{role.name}</div>
          </div>
        </div>
      )}
    </div>
  )
}

function Topbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])
  return (
    <header
      className={cn(
        "no-print sticky top-0 z-20 flex h-16 items-center gap-2 px-4 transition sm:px-6 lg:pr-6 lg:pl-3",
        scrolled && "bg-background/70 backdrop-blur-xl"
      )}
    >
      <Button variant="outline" size="icon" className="bg-white/80 lg:hidden" onClick={() => setOpen(true)} aria-label="เมนู">
        <Menu />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[280px] border-none bg-transparent p-3 shadow-none" showCloseButton={false}>
          <SheetTitle className="sr-only">เมนู</SheetTitle>
          <SidebarContent onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <BranchSwitcher />
      <div className="flex-1" />
      <CommandMenu />
      <CartButton />
      <NotificationBell />
      <UserMenu />
    </header>
  )
}

/** toasts for incoming notifications (e.g. from another tab) and storage errors */
function Watchers() {
  const { unread } = useNotifications()
  const { user, branch } = useCurrent()
  const seen = useRef<Set<string> | null>(null)
  const scope = useRef<string | null>(null)
  const router = useRouter()

  // cacheComponents keeps this layout alive (hidden) while on /login, so refs
  // survive logout → login. Forget the baseline whenever the shell is hidden.
  useEffect(
    () => () => {
      seen.current = null
    },
    []
  )

  useEffect(() => {
    // first run, or after login / user switch / branch switch: take what is
    // already unread as the baseline — only toast notifications that arrive later
    const key = `${user.id}:${branch?.id ?? ""}`
    if (!seen.current || scope.current !== key) {
      seen.current = new Set(unread.map((n) => n.id))
      scope.current = key
      return
    }
    for (const n of unread) {
      if (seen.current.has(n.id)) continue
      seen.current.add(n.id)
      if (n.readBy.includes(user.id)) continue
      const fn = n.level === "critical" ? toast.error : n.level === "warning" ? toast.warning : n.level === "success" ? toast.success : toast.info
      fn(n.title, {
        description: n.message,
        action: n.link ? { label: "ดู", onClick: () => router.push(n.link!) } : undefined,
      })
    }
  }, [unread, user.id, branch?.id, router])

  useEffect(() => {
    const onErr = (e: Event) => toast.error((e as CustomEvent<string>).detail)
    window.addEventListener("wms:storage-error", onErr)
    return () => window.removeEventListener("wms:storage-error", onErr)
  }, [])
  return null
}
