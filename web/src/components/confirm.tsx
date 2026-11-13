import { createContext, useCallback, useContext, useState, type ReactNode } from "react"
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

type Request = { title: string; description: string; action: string; destructive?: boolean; run: () => Promise<unknown> }
const ConfirmContext = createContext<(request: Request) => void>(() => {})
export const useConfirm = () => useContext(ConfirmContext)

/** Every consequential action asks first; failures stay in the dialog instead of vanishing. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const open = useCallback((r: Request) => { setError(""); setRequest(r) }, [])
  async function run() {
    if (!request || busy) return
    setBusy(true); setError("")
    try { await request.run(); setRequest(null) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <ConfirmContext.Provider value={open}>
      {children}
      <AlertDialog open={!!request} onOpenChange={(o) => { if (!o && !busy) setRequest(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{request?.title}</AlertDialogTitle>
            <AlertDialogDescription>{request?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            {!error && <Button variant={request?.destructive ? "destructive" : "default"} disabled={busy} onClick={run}>{busy ? "Working…" : request?.action}</Button>}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  )
}
