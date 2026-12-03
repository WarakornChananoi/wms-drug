"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { ClipboardList, Minus, PackageMinus, Plus, ShoppingBasket, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { EmptyState, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { cartHref, useCart } from "@/hooks/use-cart"
import { useCurrent } from "@/hooks/use-current"
import { num } from "@/lib/format"
import { branchStock } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"

/** Topbar cart button + side sheet. Hidden where the cart is not available. */
export function CartButton() {
  const cart = useCart()
  const [open, setOpen] = useState(false)
  if (!cart.enabled) return null
  return (
    <>
      <Button
        variant="outline"
        size="icon-lg"
        className="relative size-11 rounded-2xl border-none bg-white/85 ring-1 ring-slate-900/5"
        aria-label={`ตะกร้ายา (${cart.count} รายการ)`}
        onClick={() => setOpen(true)}
      >
        <ShoppingBasket className="size-[18px]" />
        {cart.count > 0 && (
          <span className="num absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-indigo-600 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
            {cart.count > 99 ? "99+" : cart.count}
          </span>
        )}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:sm:max-w-md">
          <CartPanel onDone={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  )
}

function CartPanel({ onDone }: { onDone: () => void }) {
  const db = useDatabase()
  const router = useRouter()
  const { branch } = useCurrent()
  const cart = useCart()
  const stock = useMemo(() => new Map(branch ? branchStock(db, branch.id).map((r) => [r.drug.id, r]) : []), [db, branch])
  const noStock = cart.items.filter((i) => (stock.get(i.drugId)?.qty ?? 0) <= 0).length

  const go = (path: string) => {
    onDone()
    router.push(cartHref(path))
  }

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <div className="flex items-center gap-2">
          <SheetTitle className="flex flex-1 items-center gap-2">
            <ShoppingBasket className="size-4 text-primary" /> ตะกร้ายา
          </SheetTitle>
          {cart.count > 0 && (
            <Button variant="ghost" size="sm" className="-my-1 text-muted-foreground hover:text-rose-600" onClick={() => cart.clear()}>
              <Trash2 /> ล้างตะกร้า
            </Button>
          )}
        </div>
        <SheetDescription>
          {branch?.name} · {num(cart.count)} รายการ — เลือกยาไว้ก่อน แล้วนำไปสร้างใบเบิกหรือบันทึกการจ่ายยา
        </SheetDescription>
      </SheetHeader>

      {cart.count === 0 ? (
        <EmptyState
          icon={ShoppingBasket}
          title="ตะกร้าว่าง"
          description="กดปุ่ม 'ใส่ตะกร้า' ที่หน้ารายการยา รายละเอียดยา หรือสต็อกยา เพื่อเลือกยาเก็บไว้"
          className="flex-1"
          action={
            <Button variant="outline" asChild onClick={onDone}>
              <Link href="/drugs">ไปหน้ารายการยา</Link>
            </Button>
          }
        />
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="divide-y">
            {cart.items.map((it) => {
              const r = stock.get(it.drugId)
              const qty = it.qty
              return (
                <li key={it.drugId} className="flex gap-3 px-4 py-3">
                  <DrugImage drug={it.drug} variant="thumb" className="size-11" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <Link href={`/drugs/${it.drugId}`} onClick={onDone} className="min-w-0 flex-1 leading-tight hover:text-primary">
                        <div className="truncate text-[13px] font-medium">
                          {it.drug.genericName} <span className="text-muted-foreground">{it.drug.strength}</span>
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">{it.drug.code}</div>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="-mt-1 -mr-1 text-muted-foreground hover:text-rose-600"
                        aria-label={`นำ ${it.drug.genericName} ออกจากตะกร้า`}
                        onClick={() => cart.remove(it.drugId)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        คงเหลือ <span className="num font-medium text-foreground">{num(r?.qty ?? 0)}</span>
                        {r ? <StockStatusPill status={r.status} /> : <span>(ไม่มีในสาขา)</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label="ลด"
                          disabled={!qty}
                          onClick={() => cart.setQty(it.drugId, qty && qty > 1 ? qty - 1 : null)}
                        >
                          <Minus />
                        </Button>
                        <Input
                          value={qty ?? ""}
                          onChange={(e) => {
                            const v = e.target.value.replace(/\D/g, "")
                            cart.setQty(it.drugId, v ? Number(v) : null)
                          }}
                          inputMode="numeric"
                          placeholder="อัตโนมัติ"
                          aria-label={`จำนวน ${it.drug.genericName}`}
                          className="num h-7 w-20 px-1 text-center text-xs placeholder:text-[11px]"
                        />
                        <Button variant="outline" size="icon-sm" aria-label="เพิ่ม" onClick={() => cart.setQty(it.drugId, (qty ?? 0) + 1)}>
                          <Plus />
                        </Button>
                        <span className="w-8 truncate text-[11px] text-muted-foreground">{it.drug.unit}</span>
                      </div>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </ScrollArea>
      )}

      {cart.count > 0 && (
        <SheetFooter className="border-t bg-muted/20">
          <p className="text-[11px] leading-snug text-muted-foreground">
            เว้นจำนวนว่างไว้ได้ — ใบเบิกจะใช้จำนวนแนะนำ (เติมถึงสต็อกสูงสุด) ส่วนบันทึกจ่ายยาจะให้กรอกภายหลัง · รายการที่ส่งสำเร็จจะถูกนำออกจากตะกร้าอัตโนมัติ
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {cart.canRequisition && (
              <Button className="h-9" onClick={() => go("/requisitions/new")}>
                <ClipboardList /> สร้างใบเบิกยา
              </Button>
            )}
            {cart.canDispense && (
              <Button
                variant={cart.canRequisition ? "outline" : "default"}
                className="h-9"
                disabled={noStock === cart.count}
                title={noStock === cart.count ? "ยาในตะกร้าไม่มีคงเหลือในสาขา" : undefined}
                onClick={() => go("/stock-update")}
              >
                <PackageMinus /> บันทึกการจ่ายยา
              </Button>
            )}
          </div>
          {cart.canDispense && noStock > 0 && noStock < cart.count && (
            <p className="text-[11px] text-amber-700">ยา {num(noStock)} รายการไม่มีคงเหลือ จะไม่ถูกนำไปบันทึกการจ่ายยา</p>
          )}
        </SheetFooter>
      )}
    </>
  )
}
