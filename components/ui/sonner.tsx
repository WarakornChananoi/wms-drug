"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * App-wide toast host. Look & feel lives in `app/globals.css` under
 * "Toast notifications" — each type sets a `--tone` colour that drives the
 * icon badge, the accent stripe and the soft tinted wash.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="top-center"
      offset={20}
      gap={10}
      visibleToasts={4}
      duration={4000}
      closeButton
      className="toaster wms-toaster group"
      icons={{
        success: <CircleCheckIcon strokeWidth={2.25} />,
        info: <InfoIcon strokeWidth={2.25} />,
        warning: <TriangleAlertIcon strokeWidth={2.25} />,
        error: <OctagonXIcon strokeWidth={2.25} />,
        loading: <Loader2Icon strokeWidth={2.25} className="animate-spin" />,
      }}
      style={
        {
          "--width": "392px",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "transparent",
          "--border-radius": "16px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "wms-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
