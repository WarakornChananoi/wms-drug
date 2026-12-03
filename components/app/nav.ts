import {
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  FileBarChart2,
  LayoutDashboard,
  type LucideIcon,
  Map,
  PackageSearch,
  Pill,
  RefreshCcw,
  Settings,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react"
import type { Permission } from "@/lib/types"

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  perm: Permission
  only?: "main" | "sub"
  badge?: "alerts" | "requisitions"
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
      { href: "/drugs", label: "รายการยา", icon: Pill, perm: "drug.view" },
      { href: "/inventory", label: "สต็อกยา", icon: PackageSearch, perm: "inventory.view" },
      { href: "/stock-update", label: "อัปเดตสต็อก", icon: RefreshCcw, perm: "inventory.update", only: "sub" },
      { href: "/requisitions", label: "ใบเบิกยา", icon: ClipboardList, perm: "requisition.view", badge: "requisitions" },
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
