import { createContext, useContext, useEffect, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api, onSessionExpired, setCsrf } from "./api"

export type Session = { authenticated: boolean; setupRequired: boolean; owner: string | null; role: "owner" | "admin" | "apps" | null; csrf: string | null; coolifyUrl?: string | null; manualImports?: boolean }
/** isOwner: the owner account itself (password, two-factor). fullAccess: the owner or an admin member, who see and do everything else. */
type Ctx = { session: Session; isOwner: boolean; fullAccess: boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }
const SessionContext = createContext<Ctx | null>(null)

export function useSessionQuery() {
  return useQuery({ queryKey: ["session"], queryFn: () => api<Session>("/api/session"), staleTime: Infinity, retry: 1 })
}

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  const client = useQueryClient()
  setCsrf(session.authenticated ? session.csrf : null)
  useEffect(() => onSessionExpired(() => { client.clear(); void client.invalidateQueries({ queryKey: ["session"] }) }), [client])
  const value: Ctx = {
    session,
    isOwner: !session.role || session.role === "owner",
    fullAccess: !session.role || session.role === "owner" || session.role === "admin",
    refresh: () => client.invalidateQueries({ queryKey: ["session"] }),
    signOut: async () => { await api("/api/logout", { method: "POST" }); setCsrf(null); client.clear(); await client.invalidateQueries({ queryKey: ["session"] }) },
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error("useSession outside SessionProvider")
  return ctx
}
