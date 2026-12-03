"use client"

import { Forbidden } from "@/components/app/bits"
import { BranchDashboard } from "@/components/dashboard/branch-dashboard"
import { MainDashboard } from "@/components/dashboard/main-dashboard"
import { useCurrent } from "@/hooks/use-current"

export default function DashboardPage() {
  const { can, isMain, branch } = useCurrent()
  if (!can("dashboard.view")) return <Forbidden />
  if (!branch) return <Forbidden message="ร้านยานี้ยังไม่มีสาขา กรุณาสร้างสาขาก่อน" />
  return isMain ? <MainDashboard /> : <BranchDashboard />
}
