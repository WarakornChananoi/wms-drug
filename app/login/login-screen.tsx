"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ArrowRight, Building2, Eye, EyeOff, FlaskConical, Lock, Mail, ShieldCheck, Sparkles, Store, UserRound, Warehouse } from "lucide-react"
import { toast } from "sonner"
import { UserAvatar } from "@/components/app/bits"
import { DataGate } from "@/components/app/data-gate"
import { LoosePill, PillBottle } from "@/components/login/pill-bottle"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { touchLogin } from "@/lib/actions"
import { useDatabase, useDB, useSession } from "@/lib/store"
import type { User } from "@/lib/types"

export function LoginScreen() {
  return (
    <DataGate>
      <LoginInner />
    </DataGate>
  )
}

const GROUPS: {
  key: string
  label: string
  icon: typeof ShieldCheck
  ids: string[]
}[] = [
  {
    key: "super",
    label: "Super Admin · ทำได้ทุกอย่าง",
    icon: ShieldCheck,
    ids: ["usr_admin"],
  },
  {
    key: "main",
    label: "รพ.นครธารา · Admin (คลังกลาง)",
    icon: Warehouse,
    ids: ["usr_mainph", "usr_director"],
  },
  {
    key: "branch",
    label: "รพ.นครธารา · เภสัชกรสาขา",
    icon: Building2,
    ids: ["usr_bp_banphai", "usr_bp_chumphae", "usr_bs_namphong", "usr_bp_kalasin"],
  },
  {
    key: "retail",
    label: "Wellnext · ร้านยา",
    icon: Store,
    ids: ["usr_wn_mainph", "usr_wn_bp_siam", "usr_wn_bp_bangkae"],
  },
  {
    key: "test",
    label: "ร้านยาทดสอบ · ยังไม่มีสินค้า (ทดสอบอัปโหลด)",
    icon: FlaskConical,
    ids: ["usr_tst_mainph", "usr_tst_bp_a", "usr_tst_bp_b"],
  },
]

function LoginInner() {
  const db = useDatabase()
  const router = useRouter()
  const userId = useSession((s) => s.userId)
  const setUser = useSession((s) => s.setUser)
  const commit = useDB((s) => s.commit)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [demoId, setDemoId] = useState("")

  useEffect(() => {
    if (userId && db.users.some((u) => u.id === userId)) router.replace("/dashboard")
  }, [userId, db.users, router])

  const signIn = (u: User) => {
    setUser(u.id)
    commit((d) => touchLogin(d, u.id))
    toast.success(`ยินดีต้อนรับ ${u.name}`)
    router.replace("/dashboard")
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const u = db.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase())
    if (!u || u.password !== password) return toast.error("อีเมลหรือรหัสผ่านไม่ถูกต้อง")
    if (!u.active) return toast.error("บัญชีนี้ถูกระงับการใช้งาน")
    signIn(u)
  }

  const groups = GROUPS.map((g) => ({
    ...g,
    users: g.ids.map((id) => db.users.find((u) => u.id === id)).filter((u): u is User => !!u && u.active),
  })).filter((g) => g.users.length)

  const pickDemo = (id: string) => {
    const u = db.users.find((x) => x.id === id)
    if (!u) return
    setDemoId(id)
    setEmail(u.email)
    setPassword(u.password)
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#c9def0] p-3 sm:p-5 lg:h-dvh lg:p-6">
      <BackdropLines />

      <Hero>
        {/* login card: its own column inside the hero, centred with even space around it */}
        <div className="relative w-full max-w-[460px] lg:flex lg:max-h-full">
          <LoosePill kind="tablet" colors={["#f8fafc"]} className="float-y pointer-events-none absolute -top-6 -right-5 z-20 w-14 rotate-[28deg]" />
          <LoosePill
            kind="capsule"
            colors={["#c62828", "#f6c431"]}
            className="float-y pointer-events-none absolute -bottom-5 -left-6 z-20 w-11 rotate-[-20deg] [animation-delay:-2.5s]"
          />

          <section className="relative isolate w-full overflow-hidden rounded-[2rem] bg-white/95 text-foreground shadow-[0_40px_90px_-30px_rgba(12,35,80,0.65)] ring-1 ring-white/80 backdrop-blur-xl lg:overflow-y-auto">
            {/* glow in its own clipped layer so it never creates scroll overflow */}
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
              <div className="absolute -top-32 -right-24 size-72 rounded-full bg-indigo-100/80 blur-3xl" />
            </div>

            <form onSubmit={submit} className="p-7 sm:p-9">
              <h2 className="text-[1.85rem] leading-tight font-semibold tracking-tight">ยินดีต้อนรับกลับ</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">เข้าสู่ระบบเพื่อจัดการคลังยาของ{db.pharmacies[0]?.name ?? "คุณ"}</p>

              {/* demo account picker */}
              <div className="mt-7 mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">บัญชีตัวอย่าง</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                  รหัสผ่าน <span className="font-mono font-medium text-slate-700">demo1234</span>
                </span>
              </div>
              <Select value={demoId} onValueChange={pickDemo}>
                <SelectTrigger
                  aria-label="เลือกบัญชีตัวอย่าง"
                  className="h-12! w-full gap-3 rounded-full border-0 bg-primary/[0.07] pr-4 pl-5 text-left text-sm text-foreground ring-1 ring-primary/15 hover:bg-primary/10 data-placeholder:text-slate-500 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:justify-start [&>svg]:text-primary"
                >
                  <UserRound className="size-4 text-primary" />
                  <SelectValue placeholder="เลือกบัญชีเพื่อกรอกให้อัตโนมัติ" />
                </SelectTrigger>
                <SelectContent position="popper" className="max-h-80 rounded-2xl p-1">
                  {groups.map((g, i) => (
                    <SelectGroup key={g.key}>
                      {i > 0 && <SelectSeparator />}
                      <SelectLabel className="flex items-center gap-1.5 text-[11px]">
                        <g.icon className="size-3.5" /> {g.label}
                      </SelectLabel>
                      {g.users.map((u) => {
                        const role = db.roles.find((r) => r.id === u.roleId)
                        const branch = db.branches.find((b) => b.id === u.branchId)
                        return (
                          <SelectItem key={u.id} value={u.id} className="rounded-[calc(var(--radius-2xl)-8px)] py-1.5">
                            <UserAvatar user={u} className="size-6" />
                            <span className="truncate">{u.name}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              {role?.name}
                              {branch ? ` · ${branch.shortName}` : ""}
                            </span>
                          </SelectItem>
                        )
                      })}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>

              <div className="my-5 flex items-center gap-3 text-[11px] text-slate-400">
                <span className="h-px flex-1 bg-slate-200" /> หรือกรอกข้อมูลเอง <span className="h-px flex-1 bg-slate-200" />
              </div>

              <div className="space-y-3">
                <Field icon={Mail} label="อีเมล">
                  <input
                    id="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      setDemoId("")
                    }}
                    placeholder="อีเมล เช่น name@nth.demo"
                    autoComplete="username"
                    className="h-full w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                  />
                </Field>
                <Field icon={Lock} label="รหัสผ่าน">
                  <input
                    id="password"
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="รหัสผ่าน"
                    autoComplete="current-password"
                    className="h-full w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="grid size-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600"
                    aria-label={showPw ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  >
                    {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </Field>
              </div>

              <button
                type="submit"
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 to-indigo-500 text-[15px] font-semibold text-white shadow-[0_14px_28px_-12px_rgba(59,93,224,0.85)] transition hover:-translate-y-0.5 hover:from-indigo-700 hover:to-indigo-600 active:translate-y-0"
              >
                เข้าสู่ระบบ <ArrowRight className="size-4" />
              </button>
            </form>

            <div className="flex items-start gap-2 border-t border-slate-100 bg-slate-50/80 px-7 py-4 text-[11px] leading-relaxed text-slate-500 sm:px-9">
              <ShieldCheck className="mt-px size-3.5 shrink-0 text-slate-400" />
              ข้อมูลทั้งหมดเป็นข้อมูลสมมติเพื่อการสาธิต และจัดเก็บใน IndexedDB ของเบราว์เซอร์นี้เท่านั้น
            </div>
          </section>
        </div>
      </Hero>
    </div>
  )
}

function Field({ icon: Icon, label, children }: { icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <label className="flex h-12 items-center gap-3 rounded-full bg-slate-100/80 pr-2 pl-5 ring-1 ring-transparent transition focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(74,111,234,0.12)] focus-within:ring-primary/40">
      <Icon className="size-4 shrink-0 text-slate-400" />
      <span className="sr-only">{label}</span>
      {children}
    </label>
  )
}

function Hero({ children }: { children: React.ReactNode }) {
  return (
    <section className="relative isolate flex flex-col overflow-hidden rounded-[2.5rem] bg-gradient-to-b from-[#4677a8] via-[#5f91c0] to-[#8db8dc] p-5 text-white shadow-[0_40px_80px_-40px_rgba(30,58,110,0.55)] sm:p-8 lg:h-full">
      <Leaves />
      <div className="absolute inset-x-0 top-0 -z-10 h-2/3 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(255,255,255,0.22),transparent)]" />

      {/* top bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="grid size-10 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur">
            <Warehouse className="size-5" />
          </div>
          <span className="text-xl font-semibold tracking-tight">PharmaHub</span>
        </div>
        <div className="hidden gap-2 sm:flex">
          {["สต็อก", "เบิกจ่าย", "รายงาน"].map((t) => (
            <span key={t} className="rounded-full bg-white/15 px-4 py-2 text-sm ring-1 ring-white/20 backdrop-blur">
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* body: showcase on the left, login card in its own column on the right */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1760px] flex-1 flex-col gap-6 lg:flex-row lg:gap-4">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* headline */}
          <div className="relative mt-8 text-center lg:mt-[3vh]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium ring-1 ring-white/25 backdrop-blur">
              <Sparkles className="size-3.5" /> คลังยาอัจฉริยะ
            </span>
            <h1 className="mt-4 text-[3rem] leading-[0.95] font-semibold tracking-tight drop-shadow-[0_6px_24px_rgba(20,40,80,0.25)] sm:text-[4.4rem] lg:text-[clamp(3.4rem,9vh,5.8rem)]">
              PharmaHub <span className="font-light text-white/75">WMS</span>
            </h1>
            <p className="mt-3 text-sm text-white/80 sm:text-base">ระบบบริหารคลังยาสำหรับโรงพยาบาลและร้านยาหลายสาขา</p>
          </div>

          {/* bottles */}
          <div className="relative mx-auto mt-4 h-[300px] w-full max-w-[540px] sm:h-[380px] lg:mt-0 lg:h-auto lg:min-h-0 lg:max-w-[1040px] lg:flex-1">
            {/* soft halo behind the bottles */}
            <div className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[115%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.28),rgba(255,255,255,0.08)_60%,transparent)]" />
            <div className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[92%] -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white/20" />
            <div className="pointer-events-none absolute top-1/2 left-1/2 hidden aspect-square h-[128%] -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white/10 lg:block" />

            <div className="float-y absolute right-[-2%] bottom-[2%] hidden aspect-[200/318] w-[24%] rotate-[9deg] opacity-95 [animation-delay:-1.5s] sm:block lg:aspect-auto lg:h-[52%]">
              <PillBottle
                color="#2cc4b0"
                deep="#0b5f57"
                pill="capsule"
                pillColors={["#9b4f9a", "#f4b6cf"]}
                name="Omeprazole"
                dose="20 mg"
                count={90}
                className="h-full w-full"
              />
            </div>
            <div className="float-y absolute bottom-[8%] left-[-3%] hidden aspect-[200/318] w-[20%] rotate-[-22deg] opacity-90 [animation-delay:-4s] lg:block lg:aspect-auto lg:h-[42%]">
              <PillBottle
                color="#7c6cf2"
                deep="#2b2189"
                pill="tablet"
                pillColors={["#f59e0b"]}
                name="Vitamin C"
                dose="1000 mg"
                count={30}
                className="h-full w-full"
              />
            </div>

            <LoosePill kind="tablet" colors={["#f8fafc"]} className="float-y absolute top-[18%] left-[6%] w-10 rotate-[-25deg] [animation-delay:-1s]" />
            <LoosePill
              kind="capsule"
              colors={["#c62828", "#f6c431"]}
              className="float-y absolute bottom-[1%] left-[46%] w-12 rotate-[30deg] [animation-delay:-3s]"
            />
            <LoosePill kind="tablet" colors={["#f8fafc"]} className="float-y absolute right-[30%] bottom-[2%] w-8 rotate-[10deg] [animation-delay:-4.5s]" />

            <div className="float-y absolute bottom-[4%] left-[12%] aspect-[200/318] w-[38%] rotate-[-14deg] lg:aspect-auto lg:h-[78%]">
              <PillBottle color="#fcc93a" deep="#c27803" pill="tablet" pillColors={["#f8fafc"]} name="Paracetamol" dose="500 mg" className="h-full w-full" />
            </div>
            <div className="float-y absolute top-[6%] right-[8%] aspect-[200/318] w-[37%] rotate-[16deg] [animation-delay:-3s] lg:aspect-auto lg:h-[76%]">
              <PillBottle
                color="#d81b55"
                deep="#5e0624"
                pill="capsule"
                pillColors={["#c62828", "#f6c431"]}
                name="Amoxicillin"
                dose="500 mg"
                count={60}
                className="h-full w-full"
              />
            </div>

            {/* floating stat chips */}
            <div className="float-y absolute top-[30%] left-0 hidden rounded-2xl bg-white/90 px-3 py-2 text-slate-800 shadow-lg backdrop-blur [animation-delay:-2s] sm:block">
              <div className="text-[10px] text-slate-500">สต็อกพร้อมจ่าย</div>
              <div className="text-base font-semibold">
                98.4<span className="text-xs">%</span>
              </div>
            </div>
            <div className="float-y absolute top-[8%] right-[2%] hidden rounded-2xl bg-white/90 px-3 py-2 text-slate-800 shadow-lg backdrop-blur [animation-delay:-5s] sm:block">
              <div className="text-[10px] text-slate-500">ใกล้หมดอายุ</div>
              <div className="flex items-center gap-1.5 text-base font-semibold">
                <span className="size-2 rounded-full bg-amber-400" /> 12 รายการ
              </div>
            </div>
          </div>

          {/* tagline */}
          <div className="mt-auto pt-6 text-center lg:pt-2">
            <p className="text-sm text-white/70">เกี่ยวกับ PharmaHub</p>
            <p className="mx-auto mt-2 max-w-md text-2xl leading-snug font-semibold text-white sm:text-[1.7rem]">
              ช่วยให้ทุกสาขามียาพร้อมใช้
              <br />
              ปลอดภัย และไม่ขาดสต็อก
            </p>
          </div>
        </div>

        <div className="flex min-h-0 items-center justify-center pt-2 pb-3 lg:w-[clamp(420px,36%,640px)] lg:shrink-0 lg:py-4">{children}</div>
      </div>
    </section>
  )
}

function Leaves() {
  const leaf = "M0,0 C30,-70 130,-80 190,-10 C130,40 40,50 0,0 Z"
  return (
    <svg className="absolute inset-0 -z-10 h-full w-full" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g fill="#ffffff" opacity="0.09">
        <path d={leaf} transform="translate(60 470) rotate(-50) scale(1.4)" />
        <path d={leaf} transform="translate(420 380) rotate(20) scale(1.2)" />
        <path d={leaf} transform="translate(330 640) rotate(-20) scale(1.1)" />
      </g>
      <g fill="#1e3a6e" opacity="0.08">
        <path d={leaf} transform="translate(120 330) rotate(-120) scale(1)" />
        <path d={leaf} transform="translate(520 560) rotate(150) scale(1.3)" />
      </g>
    </svg>
  )
}

/** thin sweeping lines on the page background, like the reference */
function BackdropLines() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden>
      <g fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.2">
        <path d="M-50,220 C300,120 520,420 900,300 S1450,80 1700,180" />
        <path d="M-80,760 C260,600 600,900 980,760 S1500,520 1700,640" />
        <path d="M300,-40 C380,260 260,600 420,1040" />
        <path d="M1260,-40 C1180,300 1400,620 1280,1040" />
      </g>
    </svg>
  )
}
