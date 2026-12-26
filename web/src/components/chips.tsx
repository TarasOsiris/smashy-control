import type { ReactNode } from "react"
import { Megaphone } from "lucide-react"
import { cn } from "@/lib/utils"
import { PLATFORMS, type Tone } from "@/lib/applog"
import { PlatformIcon } from "./platform-icon"

const platformTint: Record<string, string> = {
  ios: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300",
  mac: "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300",
  android: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300",
}
export function PlatformChip({ platform, label }: { platform: string; label?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", platformTint[platform] ?? "bg-muted text-muted-foreground ring-border")}><PlatformIcon platform={platform} className="size-3" />{label ?? PLATFORMS[platform] ?? platform}</span>
}

const toneTint: Record<Tone, string> = {
  live: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  ready: "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  pending: "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300",
  bad: "bg-destructive/10 text-destructive ring-destructive/25",
  neutral: "bg-muted text-muted-foreground ring-border",
}
export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", toneTint[tone])}>{children}</span>
}

export function TypeChip({ icon, label, className }: { icon: ReactNode; label: string; className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset [&_svg]:size-3.5", className)}>{icon}{label}</span>
}

/** Marks a customer who came from an ad. It is solid, so it stands out next to the tinted chips; `source` is the ad network. */
export function AdsBadge({ source }: { source: string }) {
  return <span title={`This customer came from ${source}`} className="ads-badge inline-flex shrink-0 items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white"><Megaphone aria-hidden className="size-3 shrink-0" />From ads</span>
}
