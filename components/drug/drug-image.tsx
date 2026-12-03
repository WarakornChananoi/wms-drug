"use client"

import { cn } from "@/lib/utils"
import { alpha, tint } from "@/lib/color"
import type { Drug } from "@/lib/types"
import { DrugIllustration } from "./drug-illustration"

interface Props {
  drug: Pick<Drug, "form" | "color" | "image" | "genericName">
  className?: string
  /** plain = no background (for tiny thumbnails on colored rows) */
  variant?: "card" | "thumb" | "plain"
}

export function DrugImage({ drug, className, variant = "card" }: Props) {
  const bg =
    variant === "plain"
      ? undefined
      : `radial-gradient(120% 90% at 25% 15%, #ffffff 0%, ${tint(drug.color, 0.86)} 55%, ${alpha(drug.color, 0.28)} 130%), linear-gradient(180deg, #f5f7ff, #eef0ff)`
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
      {drug.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- user uploaded data URL
        <img
          src={drug.image}
          alt={drug.genericName}
          className={cn("h-full w-full", variant === "card" ? "object-contain p-3" : "object-cover")}
        />
      ) : (
        <DrugIllustration form={drug.form} color={drug.color} className="h-full w-full" />
      )}
    </div>
  )
}
