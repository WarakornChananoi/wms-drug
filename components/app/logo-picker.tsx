"use client"

import { useRef } from "react"
import { ImagePlus, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { fileToDataUrl } from "@/lib/image"
import { cn } from "@/lib/utils"

/** ready-made logos offered in the pharmacy and branch forms (files in public/logos) */
export const SAMPLE_LOGOS = [
  { src: "/logos/nakhon-thara.svg", label: "โรงพยาบาล" },
  { src: "/logos/wellnext.svg", label: "เครือข่ายร้านยา" },
  { src: "/logos/sample-warehouse.svg", label: "คลังยา" },
  { src: "/logos/sample-pill-bottle.svg", label: "ขวดยา" },
  { src: "/logos/sample-green-cross.svg", label: "กากบาทเขียว" },
  { src: "/logos/sample-mortar.svg", label: "ครกบดยา" },
  { src: "/logos/sample-capsule.svg", label: "แคปซูล" },
]

/**
 * Upload (click or drop), remove or pick a sample logo.
 * `preview` renders the current logo (or its fallback) at the given value.
 */
export function LogoPicker({
  value,
  onChange,
  label,
  hint,
  preview,
}: {
  value: string | null | undefined
  onChange: (logo: string | null) => void
  label: string
  /** what is shown when there is no logo */
  hint: string
  preview: (logo: string | null) => React.ReactNode
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const onFile = async (file?: File) => {
    if (!file) return
    try {
      // logos are shown small: 256px keeps the stored data URL compact
      onChange(await fileToDataUrl(file, 256, 0.9))
    } catch (e) {
      toast.error(String((e as Error).message ?? e))
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-3 sm:flex-row sm:items-center">
      <button
        type="button"
        className="group relative shrink-0 self-start rounded-2xl sm:self-auto"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          onFile(e.dataTransfer.files?.[0])
        }}
        aria-label="อัปโหลดโลโก้"
      >
        {preview(value ?? null)}
        <span className="absolute inset-0 grid place-items-center rounded-2xl bg-indigo-950/0 opacity-0 transition group-hover:bg-indigo-950/40 group-hover:opacity-100">
          <Upload className="size-5 text-white" />
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <Label>{label}</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">PNG, JPG, WebP หรือ SVG · แนะนำรูปสี่เหลี่ยมจัตุรัส · ลากไฟล์มาวางได้ · {hint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => fileRef.current?.click()}>
            <ImagePlus /> {value ? "เปลี่ยนโลโก้" : "อัปโหลดโลโก้"}
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" className="h-8 text-rose-600 hover:text-rose-700" onClick={() => onChange(null)}>
              <Trash2 /> ลบโลโก้
            </Button>
          )}
          <span className="ml-1 text-xs text-muted-foreground">หรือใช้โลโก้ตัวอย่าง:</span>
          {SAMPLE_LOGOS.map((l) => (
            <button
              key={l.src}
              type="button"
              title={l.label}
              aria-label={`ใช้โลโก้ตัวอย่าง ${l.label}`}
              onClick={() => onChange(l.src)}
              className={cn("rounded-lg ring-2 ring-offset-1 transition hover:scale-105", value === l.src ? "ring-primary" : "ring-transparent")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static sample in public/logos */}
              <img src={l.src} alt="" className="size-8 rounded-lg bg-white object-contain ring-1 ring-slate-900/5" />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
