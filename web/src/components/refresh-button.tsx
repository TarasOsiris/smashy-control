import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useRefreshPage } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { useToast } from "./toaster"

/** Refresh: reloads what the current page shows, whichever page that is (in the top bar, and in panels that cover it). */
export function RefreshButton() {
  const refresh = useRefreshPage(), toast = useToast(), [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const failed = await refresh().catch((e: Error) => e)
    setBusy(false)
    if (failed instanceof Error) toast(failed.message, true)
    // null: signing out cleared the page mid-refresh, so there is nothing to report.
    else if (failed) toast(failed.length ? `Refreshed, except: ${failed.join(" ")}` : "Refreshed.", failed.length > 0)
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Refresh this page" aria-busy={busy} disabled={busy} onClick={run}><RefreshCw className={cn(busy && "animate-spin")} /></Button>
      </TooltipTrigger>
      <TooltipContent>Refresh this page</TooltipContent>
    </Tooltip>
  )
}
