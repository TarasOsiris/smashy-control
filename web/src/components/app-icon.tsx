import { cn } from "@/lib/utils"
import type { App } from "@/lib/applog"

const tints = ["bg-indigo-500/15 text-indigo-700 dark:text-indigo-300", "bg-violet-500/15 text-violet-700 dark:text-violet-300", "bg-sky-500/15 text-sky-700 dark:text-sky-300", "bg-amber-500/15 text-amber-700 dark:text-amber-300"]

export function AppIcon({ app, className }: { app: Pick<App, "name" | "icon">; className?: string }) {
  if (app.icon) return <img src={app.icon} alt="" className={cn("size-9 shrink-0 rounded-[22%] object-cover ring-1 ring-border", className)} />
  let h = 0
  for (const ch of app.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const initials = app.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()
  return <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-[22%] text-xs font-semibold", tints[h % 4], className)}>{initials}</span>
}
