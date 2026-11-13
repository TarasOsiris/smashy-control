import { useEffect, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

type Theme = "system" | "light" | "dark"
const order: Theme[] = ["system", "light", "dark"]
const names: Record<Theme, string> = { system: "match system", light: "light", dark: "dark" }
function stored(): Theme { try { const t = localStorage.getItem("theme"); return t === "light" || t === "dark" ? t : "system" } catch { return "system" } }
function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", !!dark)
  try { if (theme === "system") localStorage.removeItem("theme"); else localStorage.setItem("theme", theme) } catch { /* storage unavailable */ }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(stored)
  useEffect(() => {
    apply(theme)
    const media = window.matchMedia?.("(prefers-color-scheme: dark)")
    const follow = () => theme === "system" && apply("system")
    media?.addEventListener?.("change", follow)
    return () => media?.removeEventListener?.("change", follow)
  }, [theme])
  const next = order[(order.indexOf(theme) + 1) % order.length]
  const Icon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Theme: ${names[theme]}. Switch to ${names[next]}`} onClick={() => setTheme(next)}><Icon /></Button>
      </TooltipTrigger>
      <TooltipContent>Theme: {names[theme]}</TooltipContent>
    </Tooltip>
  )
}
