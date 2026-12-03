import type { Metadata } from "next"
import { Anuphan, Geist, Geist_Mono } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import "./globals.css"

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] })
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] })
const anuphan = Anuphan({ variable: "--font-anuphan", subsets: ["thai", "latin"] })

export const metadata: Metadata = {
  title: {
    default: "PharmaHub WMS — ระบบบริหารคลังยา",
    template: "%s · PharmaHub WMS",
  },
  description: "ระบบบริหารคลังยาสำหรับร้านยาและโรงพยาบาลแบบหลายสาขา (Demo)",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="th"
      className={`${geist.variable} ${geistMono.variable} ${anuphan.variable} h-full antialiased`}
    >
      <body className="app-bg min-h-full">
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        <Toaster />
      </body>
    </html>
  )
}
