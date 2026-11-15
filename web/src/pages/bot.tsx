import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Activity, BadgeCheck, Bell, CircleAlert, DatabaseBackup, Download, ExternalLink, HeartPulse, LayoutDashboard, MessageSquare, MessageSquareReply, MessagesSquare, MousePointerClick, RefreshCw, Send, Star, Tag, Trophy, UserCheck, Users, type LucideIcon } from "lucide-react"
import { api, download } from "@/lib/api"
import { number, time } from "@/lib/format"
import { useBot } from "@/lib/queries"
import { href, navigate, useRoute } from "@/lib/router"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useConfirm } from "@/components/confirm"
import { PageHeader } from "@/components/page-header"
import { useToast } from "@/components/toaster"
import { InfraRefresh } from "./infra/projects"

function Stat({ label, value, foot, icon: Icon }: { label: string; value: unknown; foot: string; icon: LucideIcon }) {
  return <Card className="gap-1 p-4"><span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon className="size-4 shrink-0" aria-hidden />{label}</span><span className="text-2xl font-semibold tabular-nums">{value == null ? "—" : number(value)}</span><span className="text-xs text-muted-foreground">{foot}</span></Card>
}

export function BotPage() {
  const bot = useBot(), confirm = useConfirm(), toast = useToast(), client = useQueryClient(), { params } = useRoute()
  const tab = ["claims", "profiles", "feedback"].includes(params.get("tab") ?? "") ? params.get("tab")! : "overview"
  const [reply, setReply] = useState<{ id: number; to: string } | null>(null), [text, setText] = useState(""), [replyError, setReplyError] = useState("")
  const refreshBot = () => client.invalidateQueries({ queryKey: ["bot"] })
  const backup = () => confirm({
    title: "Download a bot database backup?", description: "A consistent snapshot of bot data, subscriptions and settings. Keep the file private.", action: "Download backup",
    run: async () => { download(`table-tennis-${new Date().toISOString().slice(0, 10)}.db`, await api<Blob>("/api/bot/backup", { method: "POST", binary: true })); toast("Database backup downloaded.") },
  })
  const actions = <><InfraRefresh /><Button variant="outline" onClick={backup}><Download /> Database backup</Button><Button asChild><a href="https://tt.smashyapps.com" target="_blank" rel="noopener noreferrer">Open site <ExternalLink /></a></Button></>
  if (!bot.data) return <><PageHeader title="Table Tennis Bot" actions={actions} />{bot.error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{bot.error.message}</AlertDescription></Alert> : <Skeleton className="h-64 rounded-xl" />}</>
  const b = bot.data, s = b.stats, stale = !!bot.error
  const days = b.dailyUsage ?? [], max = Math.max(1, ...days.map((d) => d.count)), usage = b.usage ?? [], usageMax = Math.max(1, ...usage.map((u) => u.count))
  return (
    <>
      <PageHeader title="Table Tennis Bot" actions={actions} />
      {stale && <Alert variant="destructive" className="mb-4"><CircleAlert /><AlertDescription>Couldn’t refresh the bot; showing its last data. {bot.error?.message}</AlertDescription></Alert>}
      <Tabs value={tab} onValueChange={(t) => navigate(href("tennis", { tab: t === "overview" ? null : t }), true)}>
        <TabsList className="mb-4">
          <TabsTrigger value="overview"><LayoutDashboard />Overview</TabsTrigger>
          <TabsTrigger value="claims"><UserCheck />Claims {s.pendingClaims ? <Badge variant="secondary" className="ml-1">{number(s.pendingClaims)}</Badge> : null}</TabsTrigger>
          <TabsTrigger value="profiles"><Users />Profiles</TabsTrigger>
          <TabsTrigger value="feedback"><MessageSquare />Feedback</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="grid gap-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat icon={MessagesSquare} label="Chats" value={s.chats} foot={`${number(s.privateChats)} private · ${number(s.groupChats)} group`} />
            <Stat icon={Activity} label="Active · 7 days" value={s.active7d} foot={`${number(s.active1d)} in 24 hours`} />
            <Stat icon={Bell} label="Subscriptions" value={s.subscriptions} foot={`${number(s.subscribedChats)} chats`} />
            <Stat icon={Trophy} label="Ranked players" value={b.players} foot={`${number(s.playersFollowed)} followed`} />
            <Stat icon={UserCheck} label="Pending claims" value={s.pendingClaims} foot="Awaiting review" />
            <Stat icon={Send} label="Alert queue" value={s.pending} foot="Waiting for delivery" />
          </div>
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="size-4 shrink-0 text-muted-foreground" aria-hidden />Activity · 7 days</CardTitle><CardDescription>Commands and button actions, Kyiv time. Admin activity excluded.</CardDescription></CardHeader>
              <CardContent className="grid gap-6">
                {days.some((d) => d.count) ? (
                  <div className="flex h-40 items-end gap-2" role="img" aria-label={`Daily interactions: ${days.map((d) => `${d.day}: ${d.count}`).join(", ")}`}>
                    {days.map((d) => <div key={d.day} className="flex flex-1 flex-col items-center gap-1"><span className="text-xs tabular-nums text-muted-foreground">{d.count}</span><div className="flex h-28 w-full items-end"><div className="w-full rounded-t bg-primary/80" style={{ height: `${(d.count / max) * 100}%` }} /></div><span className="text-xs text-muted-foreground">{d.day.slice(5)}</span></div>)}
                  </div>
                ) : <p className="text-sm text-muted-foreground">No activity recorded this week.</p>}
                <div className="grid gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-medium"><MousePointerClick className="size-4 text-muted-foreground" />Most used</h3>
                  {usage.length ? usage.slice(0, 6).map((u) => <div key={u.event} className="grid gap-1"><div className="flex justify-between text-sm"><span>{u.event}</span><span className="tabular-nums text-muted-foreground">{number(u.count)}</span></div><Progress value={(u.count / usageMax) * 100} className="h-1.5" aria-hidden /></div>) : <p className="text-sm text-muted-foreground">No usage yet.</p>}
                </div>
              </CardContent>
            </Card>
            <div className="grid content-start gap-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between"><CardTitle className="flex items-center gap-2"><HeartPulse className="size-4 shrink-0 text-muted-foreground" aria-hidden />Health</CardTitle>{b.ready ? <Badge variant="secondary">Ready</Badge> : <Badge variant="destructive">Degraded</Badge>}</CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  {([["Ranking refreshed", b.lastRefresh || "Waiting", RefreshCw], ["Version", b.version, Tag], ["Verified profiles", number(s.linkedChats), BadgeCheck], ["Last daily backup", b.lastBackup || "Not available", DatabaseBackup]] as [string, string, LucideIcon][]).map(([k, v, Icon]) => <div key={k} className="flex justify-between gap-3"><span className="flex items-center gap-1.5 text-muted-foreground"><Icon className="size-3.5 shrink-0" aria-hidden />{k}</span><span className="text-right">{v}</span></div>)}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2"><Star className="size-4 shrink-0 text-muted-foreground" aria-hidden />Most followed</CardTitle></CardHeader>
                <CardContent className="grid gap-2 text-sm">{b.popular.length ? b.popular.slice(0, 6).map((p) => <div key={p.name} className="flex justify-between"><span>{p.name}</span><span className="tabular-nums text-muted-foreground">{number(p.followers)}</span></div>) : <p className="text-muted-foreground">No subscriptions yet.</p>}</CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="claims">
          {b.claims.length ? (
            <Card className="py-0"><Table>
              <TableHeader><TableRow><TableHead>Requester</TableHead><TableHead>Player</TableHead><TableHead>Requested</TableHead><TableHead><span className="sr-only">Decision</span></TableHead></TableRow></TableHeader>
              <TableBody>{b.claims.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.userLabel}</TableCell><TableCell>{c.playerName || c.playerId}</TableCell><TableCell className="text-muted-foreground">{time(c.created)}</TableCell>
                  <TableCell><div className="flex justify-end gap-2">
                    {(["reject", "approve"] as const).map((decision) => (
                      <Button key={decision} size="sm" data-claim={c.id} data-decision={decision} variant={decision === "approve" ? "default" : "outline"} disabled={stale} title={stale ? "Refresh the bot before reviewing claims" : undefined}
                        onClick={() => confirm({ title: `${decision === "approve" ? "Approve" : "Reject"} this profile claim?`, description: "This updates the player link and notifies the requester through Telegram.", action: decision === "approve" ? "Approve claim" : "Reject claim", destructive: decision === "reject",
                          run: async () => { await api(`/api/bot/claims/${c.id}/${decision}`, { method: "POST" }); toast("Claim decision saved."); void refreshBot() } })}>
                        {decision === "approve" ? "Approve" : "Reject"}
                      </Button>
                    ))}
                  </div></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table></Card>
          ) : <Empty className="border"><EmptyHeader><EmptyTitle>No claims waiting</EmptyTitle></EmptyHeader></Empty>}
        </TabsContent>
        <TabsContent value="profiles">
          <Card className="py-0">
            {(b.profiles ?? []).length ? <div className="divide-y">{(b.profiles ?? []).map((p) => (
              <div key={p.chatId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div><div className="font-medium">{p.playerName || p.playerId}</div><div className="text-xs text-muted-foreground">{p.userLabel || p.chatId}</div></div>
                <Button size="sm" variant="destructive" disabled={stale} onClick={() => confirm({ title: "Unlink this verified profile?", description: "The account owner is notified through Telegram.", action: "Unlink profile", destructive: true,
                  run: async () => { await api(`/api/bot/profiles/${p.chatId}/unlink`, { method: "POST" }); toast("Profile unlinked."); void refreshBot() } })}>Unlink</Button>
              </div>
            ))}</div> : <p className="p-6 text-center text-sm text-muted-foreground">No verified profiles.</p>}
          </Card>
        </TabsContent>
        <TabsContent value="feedback" className="grid gap-3">
          {b.feedback.length ? b.feedback.map((f) => (
            <Card key={f.id} className="feedback-card gap-2 p-4">
              <div className="flex items-center justify-between gap-3 text-sm"><strong>{f.userLabel}</strong><time className="text-muted-foreground">{time(f.created)}</time></div>
              <p className="whitespace-pre-line text-sm">{f.text}</p>
              <Button size="sm" variant="outline" className="justify-self-start" disabled={stale} onClick={() => { setReply({ id: f.id, to: f.userLabel }); setText(""); setReplyError("") }}><MessageSquareReply /> Reply</Button>
            </Card>
          )) : <Empty className="border"><EmptyHeader><EmptyTitle>No feedback yet</EmptyTitle></EmptyHeader></Empty>}
        </TabsContent>
      </Tabs>
      <Dialog open={!!reply} onOpenChange={(o) => !o && setReply(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reply to {reply?.to}</DialogTitle><DialogDescription>Sent to the feedback author through Telegram after you review it.</DialogDescription></DialogHeader>
          <Textarea id="feedback-reply-text" rows={6} maxLength={3500} value={text} onChange={(e) => setText(e.target.value)} />
          {replyError && <p role="alert" className="text-sm text-destructive">{replyError}</p>}
          <DialogFooter><Button onClick={() => {
            if (!text.trim()) { setReplyError("Write a reply first."); return }
            const id = reply!.id
            confirm({ title: "Send this reply?", description: text.trim(), action: "Send reply", run: async () => { await api(`/api/bot/feedback/${id}/reply`, { method: "POST", body: { text: text.trim() } }); setReply(null); toast("Reply sent.") } })
          }}>Review reply</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
