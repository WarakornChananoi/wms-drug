import { Suspense } from "react"
import { AppShell } from "@/components/app/app-shell"
import { Splash } from "@/components/app/data-gate"

/**
 * The whole app renders in the browser (data lives in IndexedDB), so the
 * static shell is only the splash screen — opt out of instant-nav validation.
 */
export const instant = false

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<Splash />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  )
}
