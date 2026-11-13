import { createContext, useCallback, useContext, useState, type ReactNode } from "react"
import { Toast } from "radix-ui"
import { CircleAlert, CircleCheck, X } from "lucide-react"
import { cn } from "@/lib/utils"

type Item = { id: number; message: string; error: boolean }
const ToastContext = createContext<(message: string, error?: boolean) => void>(() => {})
export const useToast = () => useContext(ToastContext)

/** Radix Toast rather than Sonner: it injects no <style> tags, so the strict CSP holds. */
export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const push = useCallback((message: string, error = false) => setItems((all) => [...all.slice(-2), { id: Date.now() + Math.random(), message, error }]), [])
  return (
    <ToastContext.Provider value={push}>
      <Toast.Provider swipeDirection="right" duration={5000}>
        {children}
        {items.map((t) => (
          <Toast.Root key={t.id} duration={t.error ? 8500 : 5000} onOpenChange={(open) => !open && setItems((all) => all.filter((x) => x.id !== t.id))}
            className={cn("flex items-start gap-3 rounded-lg border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg data-[state=closed]:animate-out data-[state=closed]:fade-out-80 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-2",
              t.error && "border-destructive/40")}>
            {t.error ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> : <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
            <Toast.Description className="flex-1">{t.message}</Toast.Description>
            <Toast.Close aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="size-4" /></Toast.Close>
          </Toast.Root>
        ))}
        <Toast.Viewport className="fixed bottom-4 right-4 z-[100] flex w-[min(420px,calc(100vw-2rem))] flex-col gap-2 outline-none" />
      </Toast.Provider>
    </ToastContext.Provider>
  )
}
