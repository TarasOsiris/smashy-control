import { createContext, useContext, useEffect, type ReactNode } from "react"
import { useQuery, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query"
import { api, onSessionExpired, setCsrf } from "./api"

export type Session = { authenticated: boolean; setupRequired: boolean; owner: string | null; role: "owner" | "admin" | "apps" | null; csrf: string | null; coolifyUrl?: string | null; manualImports?: boolean }
/** isOwner: the owner account itself (password, two-factor). fullAccess: the owner or an admin member, who see and do everything else. */
type Ctx = { session: Session; isOwner: boolean; fullAccess: boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }
const SessionContext = createContext<Ctx | null>(null)

export function useSessionQuery() {
  return useQuery({ queryKey: ["session"], queryFn: () => api<Session>("/api/session"), staleTime: Infinity, retry: 1 })
}

/** Everything the panel loaded, without the sign-in itself. */
export const notSession = (q: Query) => q.queryKey[0] !== "session"

/** Back to the sign-in page, without the data that was on screen. client.clear() alone does not tell the open page. */
function leave(client: QueryClient) {
  setCsrf(null)
  client.removeQueries({ predicate: notSession })
  return client.resetQueries({ queryKey: ["session"] })
}

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  const client = useQueryClient()
  setCsrf(session.authenticated ? session.csrf : null)
  useEffect(() => onSessionExpired(() => { void leave(client) }), [client])
  const value: Ctx = {
    session,
    isOwner: !session.role || session.role === "owner",
    fullAccess: !session.role || session.role === "owner" || session.role === "admin",
    refresh: () => client.invalidateQueries({ queryKey: ["session"] }),
    signOut: async () => { await api("/api/logout", { method: "POST" }); await leave(client) },
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error("useSession outside SessionProvider")
  return ctx
}
