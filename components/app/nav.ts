import {
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  FileBarChart2,
  FileUp,
  History,
  LayoutDashboard,
  type LucideIcon,
  Map,
  PackageSearch,
  RefreshCcw,
  Send,
  Settings,
  ShieldCheck,
  Store,
  Tag,
  Users,
} from "lucide-react"
import type { Permission } from "@/lib/types"

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  perm: Permission
  only?: "main" | "sub"
  badge?: "alerts" | "requisitions" | "prices"
}

export const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "ภาพรวม",
    items: [
      { href: "/dashboard", label: "แดชบอร์ด", icon: LayoutDashboard, perm: "dashboard.view" },
      { href: "/monitor", label: "แผนที่เครือข่าย", icon: Map, perm: "monitor.view" },
      { href: "/calendar", label: "ปฏิทิน", icon: CalendarDays, perm: "dashboard.view" },
      { href: "/alerts", label: "การแจ้งเตือน", icon: Bell, perm: "alert.view", badge: "alerts" },
    ],
  },
  {
    label: "คลังยา",
    items: [
      { href: "/inventory", label: "สต็อกยา", icon: PackageSearch, perm: "inventory.view" },
      { href: "/stock-update", label: "อัปเดตสต็อก", icon: RefreshCcw, perm: "inventory.update", only: "sub" },
      { href: "/requisitions", label: "ใบเบิกยา", icon: ClipboardList, perm: "requisition.view", badge: "requisitions" },
      { href: "/prices", label: "ตรวจสอบราคา", icon: Tag, perm: "price.review", only: "sub", badge: "prices" },
    ],
  },
  {
    label: "คลังกลาง",
    items: [
      { href: "/central/import", label: "นำเข้าข้อมูล", icon: FileUp, perm: "central.import" },
      { href: "/central/history", label: "ประวัติการนำเข้า", icon: History, perm: "central.import" },
      { href: "/central/assign", label: "เพิ่มยาเข้าสาขา", icon: Send, perm: "central.assign" },
    ],
  },
  {
    label: "วิเคราะห์",
    items: [{ href: "/reports", label: "รายงาน", icon: FileBarChart2, perm: "report.view" }],
  },
  {
    label: "ผู้ดูแลระบบ",
    items: [
      { href: "/admin/pharmacies", label: "ร้านยา", icon: Store, perm: "pharmacy.manage" },
      { href: "/admin/branches", label: "สาขา", icon: Building2, perm: "branch.manage" },
      { href: "/admin/users", label: "ผู้ใช้งาน", icon: Users, perm: "user.manage" },
      { href: "/admin/roles", label: "บทบาทและสิทธิ์", icon: ShieldCheck, perm: "role.manage" },
      { href: "/settings", label: "ตั้งค่าระบบ", icon: Settings, perm: "settings.manage" },
    ],
  },
]

/** whether the current user sees a nav item (sidebar and command menu) */
export function navVisible(i: NavItem, ctx: { can: (p: Permission) => boolean; isMain: boolean }) {
  if (!ctx.can(i.perm)) return false
  if (i.only && (i.only === "main" ? !ctx.isMain : ctx.isMain)) return false
  return true
}
