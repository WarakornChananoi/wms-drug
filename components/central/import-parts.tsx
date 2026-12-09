"use client"

import { Boxes, ListChecks, Tag, type LucideIcon } from "lucide-react"
import { Pill } from "@/components/app/bits"
import { num } from "@/lib/format"
import { downloadTemplate } from "@/lib/spreadsheet"
import type { ImportIssue, ImportKind, ImportLog } from "@/lib/types"

export const KIND_ICON: Record<ImportKind, LucideIcon> = { drugs: ListChecks, prices: Tag, stock: Boxes }

const STATUS: Record<ImportLog["status"], { label: string; className: string }> = {
  success: { label: "สำเร็จ", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  partial: { label: "สำเร็จบางส่วน", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  failed: { label: "ไม่สำเร็จ", className: "bg-rose-50 text-rose-700 ring-rose-200" },
}

export function ImportStatusPill({ status }: { status: ImportLog["status"] }) {
  return <Pill className={STATUS[status].className}>{STATUS[status].label}</Pill>
}

/** "สาขา A เพิ่มยา 3 · ราคา 5 รายการ" — what an import did (or will do) at a selected branch */
export function syncText(branch: string | undefined, s: { updated: number; added?: number }) {
  const parts = [s.added ? `เพิ่มยา ${num(s.added)}` : "", s.updated ? `ราคา ${num(s.updated)}` : ""].filter(Boolean)
  return `${branch ?? "-"} ${parts.length ? `${parts.join(" · ")} รายการ` : "ไม่มีการเปลี่ยนแปลง"}`
}

/** problem rows of an import as an Excel file, to fix and upload again */
export function downloadIssues(fileName: string, issues: ImportIssue[]) {
  const base = fileName.replace(/\.[^.]+$/, "")
  downloadTemplate(
    `${base}_ปัญหาการนำเข้า`,
    "xlsx",
    {
      name: "ปัญหาการนำเข้า",
      rows: [
        ["แถวในไฟล์", "รหัสยา", "ชื่อ", "ระดับ", "ปัญหา", "รายละเอียด"],
        ...issues.map((i) => [i.row, i.code, i.name, i.level === "error" ? "นำเข้าไม่ได้" : "คำเตือน", i.message, i.detail ?? ""]),
      ],
      widths: [10, 12, 40, 12, 36, 30],
    },
    []
  )
}
