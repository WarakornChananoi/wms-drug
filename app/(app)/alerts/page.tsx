"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarX2,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Info,
  ListChecks,
  PackageX,
  RefreshCcw,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Tabs, TabsBadge, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { EmptyState, Forbidden, PageHeader, StatCard } from "@/components/app/bits"
import { levelStyle } from "@/components/app/notification-bell"
import { DrugImage } from "@/components/drug/drug-image"
import { useNotifications } from "@/hooks/use-alerts"
import { useCurrent } from "@/hooks/use-current"
import { markRead } from "@/lib/actions"
import { dateTime, timeAgo } from "@/lib/format"
import { branchMap, computeAlerts, drugMap, pharmacyBranches, type AlertKind } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"

type Group = "all" | "stock" | "expiry" | "workflow"
const GROUP: Record<AlertKind, Exclude<Group, "all">> = {
  out: "stock",
  low: "stock",
  expired: "expiry",
  expiring: "expiry",
  req_pending: "workflow",
  req_approved: "workflow",
  req_shipped: "workflow",
  stale: "workflow",
}
const KIND_ICON: Record<AlertKind, typeof Bell> = {
  out: PackageX,
  low: AlertTriangle,
  expired: CalendarX2,
  expiring: CalendarX2,
  req_pending: ClipboardList,
  req_approved: ClipboardList,
  req_shipped: ClipboardList,
  stale: RefreshCcw,
}

const GROUPS: { value: Group; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "stock", label: "สต็อก" },
  { value: "expiry", label: "วันหมดอายุ" },
  { value: "workflow", label: "งาน" },
]
const LEVELS: { value: "all" | "critical" | "warning" | "info"; label: string; dot?: string; on?: string }[] = [
  { value: "all", label: "ทุกระดับ" },
  { value: "critical", label: "วิกฤต", dot: "bg-rose-500", on: "data-[state=on]:bg-rose-500 data-[state=on]:ring-rose-500 data-[state=on]:shadow-rose-500/30" },
  { value: "warning", label: "เฝ้าระวัง", dot: "bg-amber-500", on: "data-[state=on]:bg-amber-500 data-[state=on]:ring-amber-500 data-[state=on]:shadow-amber-500/30" },
  { value: "info", label: "ทั่วไป", dot: "bg-sky-500", on: "data-[state=on]:bg-sky-500 data-[state=on]:ring-sky-500 data-[state=on]:shadow-sky-500/30" },
]

const CHIP =
  "h-8 gap-1.5 rounded-full bg-white px-3 text-[13px] text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 hover:text-slate-900 data-[state=on]:bg-primary data-[state=on]:text-white data-[state=on]:shadow-md data-[state=on]:shadow-primary/25 data-[state=on]:ring-primary"

export default function AlertsPage() {
  const { can } = useCurrent()
  if (!can("alert.view")) return <Forbidden />
  return <Alerts />
}

function Alerts() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { branch, isMain, user, pharmacy } = useCurrent()
  const [network, setNetwork] = useState(false)
  const [group, setGroup] = useState<Group>("all")
  const [level, setLevel] = useState<"all" | "critical" | "warning" | "info">("all")
  const [unreadOnly, setUnreadOnly] = useState(false)
  const { list: notifications, unread } = useNotifications()
  const bm = branchMap(db.branches)
  const dm = drugMap(db.drugs)

  // the main warehouse may review alerts across every branch of its pharmacy
  const scopeIds = useMemo(
    () => (network && isMain ? pharmacyBranches(db, pharmacy?.id).map((b) => b.id) : branch ? [branch.id] : []),
    [network, isMain, db, pharmacy?.id, branch]
  )
  const alerts = useMemo(() => computeAlerts(db, scopeIds), [db, scopeIds])
  const shown = alerts.filter((a) => (group === "all" || GROUP[a.kind] === group) && (level === "all" || a.level === level))
  const groupCount = (g: Group) => (g === "all" ? alerts.length : alerts.filter((a) => GROUP[a.kind] === g).length)
  const notifShown = (unreadOnly ? unread : notifications).slice(0, 80)

  return (
    <div className="space-y-5">
      <PageHeader
        title="การแจ้งเตือน"
        description={`สิ่งที่ต้องดำเนินการและกิจกรรมล่าสุดของ${network ? "ทุกสาขา" : branch?.shortName ?? ""}`}
        actions={
          isMain && (
            <Label className="flex h-9 items-center gap-2 rounded-lg bg-card px-3 text-sm ring-1 ring-border">
              <Switch checked={network} onCheckedChange={setNetwork} /> รวมทุกสาขา
            </Label>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={CircleAlert} tone="rose" label="วิกฤต" value={alerts.filter((a) => a.level === "critical").length} unit="รายการ" hint="ยาหมด/หมดอายุ/ต่ำวิกฤต" />
        <StatCard icon={AlertTriangle} tone="amber" label="เฝ้าระวัง" value={alerts.filter((a) => a.level === "warning").length} unit="รายการ" hint="ต่ำกว่าจุดสั่งซื้อ/ใกล้หมดอายุ" />
        <StatCard icon={Info} tone="sky" label="งานรอดำเนินการ" value={alerts.filter((a) => GROUP[a.kind] === "workflow").length} unit="รายการ" hint="ใบเบิก/การอัปเดตสต็อก" />
        <StatCard icon={BellRing} tone="violet" label="ยังไม่ได้อ่าน" value={unread.length} unit="ข้อความ" hint="กิจกรรมจากสาขาอื่น" />
      </div>

      <Tabs defaultValue="alerts" className="gap-4">
        <TabsList className="group-data-horizontal/tabs:h-11">
          <TabsTrigger value="alerts" className="gap-2 px-4">
            <ListChecks /> ต้องดำเนินการ
            <TabsBadge tone="solidRose" muted={alerts.length === 0}>{alerts.length}</TabsBadge>
          </TabsTrigger>
          <TabsTrigger value="activity" className="gap-2 px-4">
            <Bell /> กิจกรรม
            {unread.length > 0 && <TabsBadge tone="primary">{unread.length}</TabsBadge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="alerts">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">ประเภท</span>
                <ToggleGroup type="single" value={group} onValueChange={(v) => v && setGroup(v as Group)}>
                  {GROUPS.map((g) => (
                    <ToggleGroupItem key={g.value} value={g.value} className={CHIP}>
                      {g.label}
                      <span className="num rounded-full bg-slate-100 px-1.5 text-[11px] leading-4 text-slate-500 group-data-[state=on]/toggle:bg-white/25 group-data-[state=on]/toggle:text-white">
                        {groupCount(g.value)}
                      </span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                <span className="text-xs font-medium text-slate-500">ระดับ</span>
                <ToggleGroup type="single" value={level} onValueChange={(v) => v && setLevel(v as typeof level)}>
                  {LEVELS.map((l) => (
                    <ToggleGroupItem key={l.value} value={l.value} className={cn(CHIP, l.on)}>
                      {l.dot && <span className={cn("size-2 rounded-full group-data-[state=on]/toggle:bg-white", l.dot)} />}
                      {l.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
            {shown.length === 0 ? (
              <EmptyState icon={CheckCheck} title="ไม่มีรายการที่ต้องดำเนินการ" description="ทุกอย่างอยู่ในเกณฑ์ปกติ" />
            ) : (
              shown.slice(0, 150).map((a) => {
                const Icon = KIND_ICON[a.kind]
                const drug = a.drugId ? dm.get(a.drugId) : undefined
                return (
                  <Link key={a.id} href={a.link} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-muted/50">
                    <div className={cn("relative grid size-9 shrink-0 place-items-center rounded-xl", levelStyle[a.level].className)}>
                      <Icon className="size-4" />
                    </div>
                    {drug && <DrugImage drug={drug} variant="thumb" className="hidden size-9 sm:flex" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {a.title}
                        {network && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">{bm.get(a.branchId)?.shortName}</span>}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{a.message}</div>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
                  </Link>
                )
              })
            )}
            {shown.length > 150 && <div className="px-4 py-2 text-center text-xs text-muted-foreground">แสดง 150 จาก {shown.length} รายการ</div>}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <Label className="flex items-center gap-2 text-sm">
                <Switch checked={unreadOnly} onCheckedChange={setUnreadOnly} /> เฉพาะที่ยังไม่อ่าน
              </Label>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto bg-white"
                disabled={!unread.length}
                onClick={() => {
                  commit((d) => markRead(d, unread.map((n) => n.id), user.id))
                  toast.success("ทำเครื่องหมายว่าอ่านแล้วทั้งหมด")
                }}
              >
                <CheckCheck /> อ่านทั้งหมด
              </Button>
            </div>
            <div className="divide-y divide-slate-100">
              {notifShown.length === 0 ? (
                <EmptyState icon={Bell} title="ไม่มีข้อความ" />
              ) : (
                notifShown.map((n) => {
                  const s = levelStyle[n.level]
                  const isUnread = !n.readBy.includes(user.id)
                  const body = (
                    <>
                      <div className={cn("grid size-9 shrink-0 place-items-center rounded-xl", s.className)}>
                        <s.icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className={cn("text-sm", isUnread ? "font-semibold" : "font-medium")}>{n.title}</div>
                        <div className="text-xs text-muted-foreground">{n.message}</div>
                      </div>
                      <div className="shrink-0 text-right text-[11px] text-muted-foreground" title={dateTime(n.createdAt)}>
                        {timeAgo(n.createdAt)}
                        {isUnread && <span className="mt-1 ml-auto block size-2 rounded-full bg-primary" />}
                      </div>
                    </>
                  )
                  const cls = cn("flex items-center gap-3 px-4 py-3 transition hover:bg-muted/50", isUnread && "bg-primary/[0.03]")
                  const read = () => isUnread && commit((d) => markRead(d, [n.id], user.id))
                  return n.link ? (
                    <Link key={n.id} href={n.link} onClick={read} className={cls}>
                      {body}
                    </Link>
                  ) : (
                    <button key={n.id} type="button" onClick={read} className={cn(cls, "w-full text-left")}>
                      {body}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
