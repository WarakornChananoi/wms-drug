"use client"

import { cn } from "@/lib/utils"
import { alpha, tint } from "@/lib/color"
import { drugColor, formKind } from "@/lib/drug-meta"
import type { Drug } from "@/lib/types"
import { DrugIllustration } from "./drug-illustration"

interface Props {
  drug: Pick<Drug, "form" | "code" | "unit">
  className?: string
  /** plain = no background (for tiny thumbnails on colored rows) */
  variant?: "card" | "thumb" | "plain"
}

/** Drawn picture of a drug by its dosage form (the drug list has no photos). */
export function DrugImage({ drug, className, variant = "card" }: Props) {
  const color = drugColor(drug)
  const bg =
    variant === "plain"
      ? undefined
      : `radial-gradient(120% 90% at 25% 15%, #ffffff 0%, ${tint(color, 0.86)} 55%, ${alpha(color, 0.28)} 130%), linear-gradient(180deg, #f5f7ff, #eef0ff)`
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden",
        variant === "thumb" && "rounded-lg ring-1 ring-black/5",
        variant === "card" && "rounded-xl",
        className
      )}
      style={{ background: bg }}
    >
      <DrugIllustration form={formKind(drug.form, drug.unit)} color={color} className="h-full w-full" />
    </div>
  )
}
