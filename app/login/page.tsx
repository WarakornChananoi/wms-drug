import type { Metadata } from "next"
import { Suspense } from "react"
import { Splash } from "@/components/app/data-gate"
import { LoginScreen } from "./login-screen"

export const instant = false

export const metadata: Metadata = { title: "เข้าสู่ระบบ" }

export default function LoginPage() {
  return (
    <Suspense fallback={<Splash />}>
      <LoginScreen />
    </Suspense>
  )
}
