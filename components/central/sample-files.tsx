"use client"

import { Download, FileArchive, FileSpreadsheet, FlaskConical, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Test files for the import page (public/samples/, built by scripts/make-sample-files.py from
 * a subset of the real exports). The sets build on each other: upload them in order.
 */
const SETS: {
  file: string
  title: string
  files: string
  zip?: boolean
  does: string[]
  issues: string[]
}[] = [
  {
    file: "sample-1-initial-3-files.zip",
    title: "ชุดนำเข้า 3 ไฟล์",
    files: "ไฟล์ zip: รายการยา + ราคายา + stock ยา",
    zip: true,
    does: ["ยา 30 รายการหลายรูปแบบ พร้อมราคาทุกหน่วยขายและประวัติราคา", "stock คลังกลาง 30 รายการ (Location TST-WH ณ 01/12/2026)", "แตก zip แล้วอัปโหลดตามลำดับ: รายการยา → ราคา → stock"],
    issues: ["ไม่มีหน่วยนับ 1 แถว (คำเตือน)", "รหัสยาที่ไม่มีในรายการยา ในไฟล์ราคาและ stock อย่างละ 1 แถว"],
  },
  {
    file: "sample-2-new-drugs_list.xlsx",
    title: "ชุดเพิ่มรายการยา",
    files: "ไฟล์ข้อมูลยา",
    does: ["ยาใหม่ 12 รายการ (สร้างใหม่)", "แก้ไขข้อมูลยาเดิม 3 รายการ: ผู้จัดจำหน่าย วิธีใช้ (อัปเดต)"],
    issues: ["แถวที่ไม่มีรหัสยา 1 แถว"],
  },
  {
    file: "sample-3-new-prices_price.xlsx",
    title: "ชุดข้อมูลราคายาใหม่",
    files: "ไฟล์ราคายา",
    does: ["ราคาขึ้น 9 รายการ และราคาลง 3 รายการ มีผล 05/12/2026", "ราคาใหม่ที่มีผลในอนาคต (01/01/2027) 2 รายการ", "ราคาของยา 12 รายการจากชุดที่ 2", "สาขาที่มียาเหล่านี้จะได้รับแจ้งให้ตรวจสอบราคา"],
    issues: ["รหัสยาที่ไม่มีในรายการยา 1 แถว"],
  },
  {
    file: "sample-4-new-stock_stock.xlsx",
    title: "ชุดข้อมูล stock ยาใหม่",
    files: "ไฟล์ stock ยา",
    does: ["stock รอบใหม่ ณ 08/12/2026: ขายออก รับเพิ่ม และยาหมด 1 รายการ", "stock ของยา 12 รายการจากชุดที่ 2"],
    issues: ["ยอดคงเหลือติดลบ 1 แถว (คำเตือน · บันทึกเป็น 0)"],
  },
]

export function SampleFiles({ className }: { className?: string }) {
  return (
    <section id="samples" className={cn("panel scroll-mt-20 overflow-hidden", className)}>
      <div className="flex flex-wrap items-start gap-3 border-b px-5 py-4">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
          <FlaskConical className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">ไฟล์ตัวอย่างสำหรับทดสอบ</h2>
          <p className="text-sm text-muted-foreground">
            ข้อมูลจริงบางส่วนในรูปแบบไฟล์เดียวกับระบบต้นทาง ใช้กับร้านที่ยังไม่มีสินค้า (เช่น ร้านยาทดสอบ) และอัปโหลดตามลำดับ 1 → 2 → 3 → 4 —
            แต่ละชุดมีแถวที่ผิดตั้งใจไว้ เพื่อดูการสรุปคุณภาพข้อมูลก่อนนำเข้า
          </p>
        </div>
      </div>
      <ol className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4">
        {SETS.map((s, i) => {
          const Icon = s.zip ? FileArchive : FileSpreadsheet
          return (
            <li key={s.file} className="flex flex-col gap-3 bg-card p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{i + 1}</span>
                <div className="min-w-0 leading-tight">
                  <div className="font-medium">{s.title}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Icon className="size-3.5" /> {s.files}
                  </div>
                </div>
              </div>
              <ul className="flex-1 space-y-1 text-xs text-muted-foreground">
                {s.does.map((d) => (
                  <li key={d} className="flex gap-1.5">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground/50" />
                    {d}
                  </li>
                ))}
                {s.issues.map((d) => (
                  <li key={d} className="flex gap-1.5 text-amber-700">
                    <TriangleAlert className="mt-px size-3 shrink-0" />
                    {d}
                  </li>
                ))}
              </ul>
              <Button variant="outline" className="h-9 w-full" asChild>
                <a href={`/samples/${s.file}`} download={s.file}>
                  <Download /> ดาวน์โหลด{s.zip ? " (.zip)" : " (.xlsx)"}
                </a>
              </Button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
