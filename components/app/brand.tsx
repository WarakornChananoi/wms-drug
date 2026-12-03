import { Pill } from "lucide-react"
import { cn } from "@/lib/utils"

export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-500 to-sky-400 text-white shadow-[0_6px_16px_-6px_rgba(59,93,224,0.8)]",
        className
      )}
    >
      <div className="absolute -top-1/2 left-0 h-full w-full rounded-full bg-white/25 blur-md" />
      <Pill className="relative size-[55%] -rotate-12" strokeWidth={2.2} />
    </div>
  )
}

export function Brand({ size = "md", subtitle = "Pharmacy WMS" }: { size?: "md" | "lg"; subtitle?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className={size === "lg" ? "size-12 rounded-2xl" : undefined} />
      <div className="leading-tight">
        <div className={cn("font-semibold tracking-tight", size === "lg" ? "text-2xl" : "text-[15px]")}>
          Pharma<span className="text-primary">Hub</span>
        </div>
        <div className={cn("text-muted-foreground", size === "lg" ? "text-sm" : "text-[11px]")}>{subtitle}</div>
      </div>
    </div>
  )
}
