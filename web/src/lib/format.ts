const NUMBER = new Intl.NumberFormat()
export const number = (v: unknown) => NUMBER.format(Number(v || 0))
/** A duration in seconds: "2.4 s" below ten, "38 s" above. */
export const seconds = (v: number) => `${v < 9.95 ? v.toFixed(1) : number(Math.round(v))} s`
const MINUTES = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
/** Time in the app, in milliseconds: "<1 min", "8.5 min", "2 h 58 min". */
export function duration(ms: number) {
  if (ms < 60000) return "<1 min"
  if (ms < 59.95 * 60000) return `${MINUTES.format(ms / 60000)} min`
  const minutes = Math.round(ms / 60000), rest = minutes % 60
  return `${number(Math.floor(minutes / 60))} h${rest ? ` ${rest} min` : ""}`
}
/** An average of counts: one decimal below ten ("8.4"), whole numbers above. */
export const average = (v: number) => (v > 0 && v < 9.95 ? v.toFixed(1) : number(Math.round(v)))
/** A date and time, with the year when it isn't this year: "Nov 12, 09:24 AM", "Aug 1, 2025, 10:00 AM". */
export const time = (v: unknown) => v ? new Date(Number(v)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", ...(new Date(Number(v)).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) }) : "Not available"
/** A full date and time, always with the year: "15 Nov 2026, 08:39". */
export const dateTime = (v: unknown) => new Date(Number(v)).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
export const clock = (v: unknown) => new Date(Number(v)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
export function relative(v: unknown) {
  const m = Math.max(0, Math.floor((Date.now() - Number(v)) / 60000))
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}
export const plural = (n: number, word: string) => `${number(n)} ${word}${Number(n) === 1 ? "" : "s"}`
export function money(amount: number, currency = "USD") {
  return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount || 0)
}
export const utcDay = (ms: number) => new Date(Number(ms)).toISOString().slice(0, 10)
export function localDay(ms: number) {
  const d = new Date(Number(ms))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
export function dayLabel(day: string, today = localDay(Date.now())) {
  const date = new Date(`${day}T12:00:00`), yesterday = localDay(Date.parse(`${today}T12:00:00`) - 86400000)
  const full = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) })
  return day === today ? `Today · ${full}` : day === yesterday ? `Yesterday · ${full}` : full
}
