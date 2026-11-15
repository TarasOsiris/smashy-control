import type { SVGProps } from "react"
import { Apple, CreditCard, Download, Globe, Laptop, Plane, ShoppingBag, SquareTerminal } from "lucide-react"
import { AppStoreLogo, GooglePlayLogo } from "./store-logos"
import { cn } from "@/lib/utils"

/** Android's robot head (Lucide has no brand marks). */
function AndroidIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M17.6 9.48 19.44 6.3a.64.64 0 0 0-1.1-.63L16.47 8.9a11.4 11.4 0 0 0-8.94 0L5.66 5.67a.64.64 0 0 0-1.1.63L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z" />
    </svg>
  )
}
/** The four Windows panes. */
function WindowsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M3 5.6 10.4 4.6v7H3ZM11.4 4.4 21 3v8.6h-9.6ZM3 12.4h7.4v7L3 18.4ZM11.4 12.4H21V21l-9.6-1.4Z" />
    </svg>
  )
}

const ICONS: Record<string, (props: SVGProps<SVGSVGElement>) => React.ReactElement> = {
  ios: (p) => <Apple {...p} />, mac: (p) => <Laptop {...p} />, android: AndroidIcon, windows: WindowsIcon, linux: (p) => <SquareTerminal {...p} />, web: (p) => <Globe {...p} />,
}

/** A platform's mark: Apple for iOS, a laptop for Mac, the Android robot, the Windows panes, a terminal for Linux, a globe for the web. */
export function PlatformIcon({ platform, className }: { platform: string; className?: string }) {
  const Icon = ICONS[platform]
  return Icon ? <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden /> : null
}

/**
 * A store's mark, for RevenueCat stores (app_store, mac_app_store, play_store, …) and release stores (app_store, play,
 * testflight, direct): the App Store and Google Play logos in color, a plane for TestFlight, a card for web payments.
 */
export function StoreIcon({ store, className }: { store: string; className?: string }) {
  if (store === "app_store" || store === "mac_app_store") return <AppStoreLogo className={cn("size-3.5 shrink-0", className)} />
  if (store === "play_store" || store === "play") return <GooglePlayLogo className={cn("size-3.5 shrink-0", className)} />
  if (store === "testflight") return <Plane className={cn("size-3.5 shrink-0", className)} aria-hidden />
  if (store === "direct") return <Download className={cn("size-3.5 shrink-0", className)} aria-hidden />
  if (store === "amazon") return <ShoppingBag className={cn("size-3.5 shrink-0", className)} aria-hidden />
  return <CreditCard className={cn("size-3.5 shrink-0", className)} aria-hidden />
}
