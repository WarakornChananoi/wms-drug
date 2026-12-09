import type { ImportKind, Permission, ReqStatus, TxType } from "./types"

export const IMPORT_KINDS: Record<ImportKind, { label: string; file: string; description: string }> = {
  drugs: {
    label: "ข้อมูลยา",
    file: "ข้อมูลยา",
    description: "รหัสยา ชื่อยา ประเภท รูปแบบ หน่วยนับ บาร์โค้ด — เพิ่มเข้าสต็อกยาของคลังกลางทันที รหัสยาที่มีอยู่แล้วจะถูกอัปเดต",
  },
  prices: {
    label: "ข้อมูลราคายา",
    file: "ราคายา",
    description: "ราคาขายทุกหน่วย พร้อมวันเริ่ม/สิ้นสุด — สาขาต้องตรวจสอบก่อนใช้ราคาใหม่",
  },
  stock: {
    label: "ข้อมูล stock ยา",
    file: "stock ยา",
    description: "ยอดคงเหลือและตำแหน่งจัดเก็บของคลังกลาง — ยอดในไฟล์แทนที่ยอดเดิม",
  },
}

export const TX_TYPES: Record<TxType, { label: string; color: string }> = {
  receive: { label: "รับเข้าจากผู้จำหน่าย", color: "#22c55e" },
  transfer_in: { label: "รับโอนจากคลัง", color: "#0ea5e9" },
  transfer_out: { label: "โอนออกไปสาขา", color: "#8b5cf6" },
  dispense: { label: "จ่ายยา/ใช้ยา", color: "#f97316" },
  adjust: { label: "ปรับปรุงยอด", color: "#64748b" },
  dispose: { label: "ตัดจำหน่าย/ทำลาย", color: "#ef4444" },
}

export const REQ_STATUS: Record<
  ReqStatus,
  { label: string; className: string; dot: string }
> = {
  pending: { label: "รออนุมัติ", className: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  approved: { label: "อนุมัติแล้ว", className: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  shipped: { label: "กำลังจัดส่ง", className: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  received: { label: "รับของแล้ว", className: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  rejected: { label: "ไม่อนุมัติ", className: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
  cancelled: { label: "ยกเลิก", className: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
}

/** requisition statuses in workflow order — the order a status / progress column sorts by */
export const REQ_STATUS_RANK: Record<ReqStatus, number> = { pending: 0, approved: 1, shipped: 2, received: 3, rejected: 4, cancelled: 5 }

export type StockStatus = "out" | "critical" | "low" | "healthy" | "over"

export const STOCK_STATUS: Record<
  StockStatus,
  { label: string; className: string; dot: string; bar: string }
> = {
  out: { label: "หมดสต็อก", className: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-500", bar: "bg-slate-400" },
  critical: { label: "วิกฤต", className: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500", bar: "bg-rose-500" },
  low: { label: "ใกล้หมด", className: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500", bar: "bg-amber-400" },
  healthy: { label: "ปกติ", className: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  over: { label: "เกินสต็อก", className: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500", bar: "bg-sky-400" },
}

/** stock statuses from most to least urgent — the order a "status" column sorts by */
export const STOCK_STATUS_RANK: Record<StockStatus, number> = { out: 0, critical: 1, low: 2, healthy: 3, over: 4 }

export const PERMISSION_GROUPS: {
  label: string
  items: { key: Permission; label: string; hint?: string }[]
}[] = [
  {
    label: "ภาพรวม",
    items: [
      { key: "dashboard.view", label: "ดูแดชบอร์ด" },
      { key: "monitor.view", label: "ดูแผนที่ติดตามเครือข่าย", hint: "Network monitor" },
      { key: "alert.view", label: "ดูการแจ้งเตือน" },
    ],
  },
  {
    label: "รายการยา",
    items: [
      { key: "drug.view", label: "ดูรายการยา" },
      { key: "drug.create", label: "เพิ่มรายการยา" },
      { key: "drug.edit", label: "แก้ไขรายการยา" },
      { key: "drug.delete", label: "ลบรายการยา" },
    ],
  },
  {
    label: "คลังยา",
    items: [
      { key: "inventory.view", label: "ดูสต็อกยา" },
      { key: "inventory.adjust", label: "ปรับปรุงยอด/ตัดจำหน่าย" },
      { key: "inventory.update", label: "อัปเดตสต็อกสาขา", hint: "บันทึกการจ่ายยา/นับสต็อก" },
    ],
  },
  {
    label: "คลังกลาง",
    items: [
      { key: "central.import", label: "นำเข้าข้อมูลคลังกลาง", hint: "อัปโหลดไฟล์รายการยา ราคายา และ stock ยา" },
      { key: "central.assign", label: "เพิ่มยาเข้าสาขาจากคลังกลาง", hint: "ไม่ต้องผ่านใบเบิก" },
      { key: "price.review", label: "ตรวจสอบและอัปเดตราคาสาขา" },
    ],
  },
  {
    label: "ใบเบิกยา",
    items: [
      { key: "requisition.view", label: "ดูใบเบิกยา" },
      { key: "requisition.create", label: "สร้างใบเบิกยา" },
      { key: "requisition.approve", label: "อนุมัติ/ไม่อนุมัติใบเบิก" },
      { key: "requisition.ship", label: "จัดส่งยาตามใบเบิก" },
      { key: "requisition.receive", label: "รับยาเข้าสาขา" },
    ],
  },
  {
    label: "รายงาน",
    items: [
      { key: "report.view", label: "ดูรายงาน" },
      { key: "report.export", label: "ส่งออกรายงาน (CSV/PDF)" },
    ],
  },
  {
    label: "ผู้ดูแลระบบ",
    items: [
      { key: "branch.manage", label: "จัดการสาขา" },
      { key: "pharmacy.manage", label: "จัดการร้านยา (ทุกร้าน)" },
      { key: "user.manage", label: "จัดการผู้ใช้งาน" },
      { key: "role.manage", label: "จัดการบทบาทและสิทธิ์" },
      { key: "settings.manage", label: "ตั้งค่าระบบ/รีเซ็ตข้อมูล" },
    ],
  },
]

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) =>
  g.items.map((i) => i.key)
)

export const ROLE_SCOPE: Record<"system" | "pharmacy" | "branch", string> = {
  system: "ทั้งระบบ",
  pharmacy: "ทั้งร้านยา",
  branch: "เฉพาะสาขา",
}
