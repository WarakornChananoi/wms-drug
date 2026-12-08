"use client"

import { Check, ShoppingBasket } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useCart } from "@/hooks/use-cart"
import { cn } from "@/lib/utils"
import type { Drug } from "@/lib/types"
import { drugName } from "@/lib/drug-meta"

/**
 * Toggles a drug in the current user's cart. Renders nothing when the cart is
 * unavailable (main branch, or no requisition/stock-update permission).
 */
export function AddToCartButton({
  drug,
  iconOnly = false,
  className,
  size,
  variant,
}: {
  drug: Pick<Drug, "id" | "genericName" | "tradeName">
  iconOnly?: boolean
  className?: string
  size?: React.ComponentProps<typeof Button>["size"]
  variant?: React.ComponentProps<typeof Button>["variant"]
}) {
  const cart = useCart()
  if (!cart.enabled) return null
  const inCart = cart.has(drug.id)
  const label = inCart ? "อยู่ในตะกร้า" : "ใส่ตะกร้า"

  return (
    <Button
      type="button"
      size={size ?? (iconOnly ? "icon" : "default")}
      variant={variant ?? (inCart ? "secondary" : "outline")}
      aria-pressed={inCart}
      aria-label={iconOnly ? `${label}: ${drugName(drug)}` : undefined}
      title={inCart ? "กดอีกครั้งเพื่อนำออกจากตะกร้า" : "ใส่ตะกร้าเพื่อนำไปสร้างใบเบิก/บันทึกจ่ายยา"}
      className={cn(inCart && "text-emerald-700 hover:text-rose-600", className)}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        cart.toggle(drug.id)
        if (inCart) toast(`นำ ${drugName(drug)} ออกจากตะกร้าแล้ว`)
        else toast.success(`ใส่ ${drugName(drug)} ลงตะกร้าแล้ว`, { description: `ในตะกร้ามี ${cart.count + 1} รายการ` })
      }}
    >
      {inCart ? <Check /> : <ShoppingBasket />}
      {!iconOnly && label}
    </Button>
  )
}
