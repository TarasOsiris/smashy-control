import type { App } from "@/lib/applog"
import type { Review } from "@/lib/insights"
import { notesPath, replyPath, useReleaseNotes, useReviewReply } from "@/lib/queries"
import type { VersionInfo } from "@/lib/versions"
import { AiDraft } from "./ai-draft"

/** Google Play refuses longer replies; App Store Connect takes up to 5,970 characters. */
export const REPLY_LIMIT: Record<Review["store"], number> = { play: 350, app_store: 5970 }
export const reviewKey = (r: Review) => `${r.store}:${r.id}`

/** Where the owner posts the reply: the app's ratings and reviews in App Store Connect, or the Play Console. */
export function consoleLink(app: App, r: Review) {
  return r.store === "app_store" ? (app.ascId ? `https://appstoreconnect.apple.com/apps/${app.ascId}/distribution/activity/ios/ratingsResponses` : "https://appstoreconnect.apple.com/apps") : "https://play.google.com/console"
}

/** A reply to one review, drafted by Codex from the review and the app's recent fixes and release notes. */
export function ReplyDraft({ app, review, onClose }: { app: App; review: Review; onClose: () => void }) {
  const key = reviewKey(review), query = useReviewReply(app.id, key)
  return (
    <AiDraft title="Reply draft" label="Reply" query={query} queryKey={["reply", app.id, key]} path={replyPath(app.id, key)} text={(r) => r.reply} meta={(r) => r.language}
      limit={REPLY_LIMIT[review.store]} overNote={review.store === "play" ? "Google Play refuses longer replies" : undefined} copied="Reply copied. Paste it in the store’s console."
      link={{ href: consoleLink(app, review), label: review.store === "play" ? "Open Play Console" : "Open App Store Connect" }} onClose={onClose} />
  )
}

/** Google Play takes 500 characters of release notes per language; App Store Connect's What's New 4,000. */
export const notesLimit = (platform: string) => (platform === "android" ? 500 : 4000)

/** Where the version's notes go: its App Store Connect version page, the Play Console, or nowhere the panel knows (a direct download's appcast). */
export function notesLink(app: App, v: VersionInfo) {
  if (v.platform === "android") return { href: "https://play.google.com/console", label: "Open Play Console" }
  if (!v.releases.some((r) => r.store === "app_store")) return undefined
  const os = v.platform === "mac" ? "macos" : "ios"
  return { href: app.ascId ? `https://appstoreconnect.apple.com/apps/${app.ascId}/distribution/${os}/version/inflight` : "https://appstoreconnect.apple.com/apps", label: "Open App Store Connect" }
}

/** A version's release notes, drafted by Codex from the changes people will notice since the platform's production release. */
export function NotesDraft({ app, v, onClose }: { app: App; v: VersionInfo; onClose: () => void }) {
  const query = useReleaseNotes(app.id, v.platform, v.version)
  return (
    <AiDraft title={`What’s new in ${v.version}`} label="Release notes" query={query} queryKey={["notes", app.id, v.platform, v.version]} path={notesPath(app.id, v.platform, v.version)} text={(r) => r.notes}
      limit={notesLimit(v.platform)} overNote={v.platform === "android" ? "Google Play refuses longer notes" : undefined} copied="Release notes copied. Paste them in the store’s console."
      link={notesLink(app, v)} onClose={onClose} />
  )
}
