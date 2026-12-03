"use client"

import { Building2, Store, Warehouse } from "lucide-react"
import type { BranchType, Pharmacy } from "@/lib/types"
import { cn } from "@/lib/utils"

function LogoImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden bg-white ring-1 ring-slate-900/5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- public path or uploaded data URL */}
      <img src={src} alt={alt} className="size-full object-contain" />
    </div>
  )
}

interface PharmacyLogoProps {
  pharmacy: Pick<Pharmacy, "color" | "name"> & { logo?: string | null }
  className?: string
  iconClassName?: string
}

/** The pharmacy's logo, or its colour with a store icon when it has none. */
export function PharmacyLogo({ pharmacy, className, iconClassName }: PharmacyLogoProps) {
  if (pharmacy.logo) return <LogoImage src={pharmacy.logo} alt={`โลโก้ ${pharmacy.name}`} className={className} />
  return (
    <div
      className={cn("grid shrink-0 place-items-center text-white", className)}
      style={{ background: `linear-gradient(135deg, ${pharmacy.color}, ${pharmacy.color}b3)` }}
    >
      <Store className={cn("size-[50%]", iconClassName)} />
    </div>
  )
}

interface BranchLogoProps {
  branch: { type: BranchType; name: string; logo?: string | null }
  className?: string
  iconClassName?: string
  /** soft = light tinted tile for sub branches (tables, cards) */
  tone?: "solid" | "soft"
}

/** The branch's logo, or a warehouse (main) / building (sub) icon when it has none. */
export function BranchLogo({ branch, className, iconClassName, tone = "solid" }: BranchLogoProps) {
  if (branch.logo) return <LogoImage src={branch.logo} alt={`โลโก้ ${branch.name}`} className={className} />
  const main = branch.type === "main"
  const Icon = main ? Warehouse : Building2
  return (
    <div
      className={cn(
        "grid shrink-0 place-items-center",
        main
          ? "bg-gradient-to-br from-indigo-600 to-indigo-400 text-white"
          : tone === "soft"
            ? "bg-sky-50 text-sky-600"
            : "bg-gradient-to-br from-sky-400 to-cyan-500 text-white",
        className
      )}
    >
      <Icon className={cn("size-[50%]", iconClassName)} />
    </div>
  )
}
