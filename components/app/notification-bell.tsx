"use client"

import Link from "next/link"
import { useState } from "react"
import { AlertTriangle, Bell, CheckCheck, CircleAlert, Info, PackageX, Truck, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsBadge, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAlerts, useNotifications } from "@/hooks/use-alerts"
import { useCurrent } from "@/hooks/use-current"
import { markRead } from "@/lib/actions"
import { timeAgo } from "@/lib/format"
import { useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { NotificationLevel } from "@/lib/types"

export const levelStyle: Record<NotificationLevel, { icon: typeof Info; className: string }> = {
  info: { icon: Info, className: "bg-sky-50 text-sky-600" },
  success: { icon: CheckCircle2, className: "bg-emerald-50 text-emerald-600" },
  warning: { icon: AlertTriangle, className: "bg-amber-50 text-amber-600" },
  critical: { icon: CircleAlert, className: "bg-rose-50 text-rose-600" },
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const { user } = useCurrent()
  const { list, unread } = useNotifications()
  const alerts = useAlerts()
  const commit = useDB((s) => s.commit)
  const urgent = alerts.filter((a) => a.level === "critical").length
  const count = unread.length + urgent

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon-lg" className="relative size-11 rounded-2xl border-none bg-white/85 ring-1 ring-slate-900/5" aria-label="การแจ้งเตือน">
          <Bell className="size-[18px]" />
          {count > 0 && (
            <span className="num absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] gap-0 rounded-2xl p-0">
        <Tabs defaultValue="events" className="gap-0">
          <div className="flex items-center justify-between gap-2 border-b px-4 pt-3 pb-2">
            <div className="font-semibold">การแจ้งเตือน</div>
            <TabsList className="group-data-horizontal/tabs:h-9">
              <TabsTrigger value="events" className="px-2.5 text-xs">
                กิจกรรม {unread.length > 0 && <TabsBadge tone="primary">{unread.length}</TabsBadge>}
              </TabsTrigger>
              <TabsTrigger value="stock" className="px-2.5 text-xs">
                สต็อก {alerts.length > 0 && <TabsBadge tone="rose">{alerts.length}</TabsBadge>}
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="events">
            <ScrollArea className="h-[360px]">
              {list.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">ยังไม่มีการแจ้งเตือน</div>}
              <div className="p-1.5">
                {list.slice(0, 30).map((n) => {
                  const s = levelStyle[n.level]
                  const isUnread = !n.readBy.includes(user.id)
                  return (
                    <Link
                      key={n.id}
                      href={n.link ?? "/alerts"}
                      onClick={() => {
                        commit((db) => markRead(db, [n.id], user.id))
                        setOpen(false)
                      }}
                      className="flex gap-3 rounded-[calc(var(--radius-2xl)-6px)] p-2.5 transition hover:bg-muted"
                    >
                      <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg", s.className)}>
                        <s.icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <div className={cn("flex-1 text-[13px] leading-snug", isUnread ? "font-semibold" : "font-medium text-slate-600")}>{n.title}</div>
                          {isUnread && <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">{n.message}</div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground/80">{timeAgo(n.createdAt)}</div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </ScrollArea>
            <div className="flex items-center justify-between border-t px-3 py-2">
              <Button variant="ghost" size="sm" disabled={!unread.length} onClick={() => commit((db) => markRead(db, unread.map((n) => n.id), user.id))}>
                <CheckCheck /> อ่านทั้งหมด
              </Button>
              <Button variant="link" size="sm" asChild>
                <Link href="/alerts" onClick={() => setOpen(false)}>
                  ดูทั้งหมด
                </Link>
              </Button>
            </div>
          </TabsContent>
          <TabsContent value="stock">
            <ScrollArea className="h-[404px]">
              {alerts.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">สต็อกปกติ ไม่มีรายการที่ต้องดำเนินการ</div>}
              <div className="p-1.5">
                {alerts.slice(0, 40).map((a) => {
                  const Icon = a.kind === "out" ? PackageX : a.kind.startsWith("req") ? Truck : a.level === "critical" ? CircleAlert : AlertTriangle
                  return (
                    <Link key={a.id} href={a.link} onClick={() => setOpen(false)} className="flex gap-3 rounded-[calc(var(--radius-2xl)-6px)] p-2.5 transition hover:bg-muted">
                      <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg", levelStyle[a.level].className)}>
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium">{a.title}</div>
                        <div className="text-xs text-muted-foreground">{a.message}</div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  )
}
