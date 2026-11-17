package com.smashy.admin

import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * "Needs attention" items the owner snoozed on the apps page: hidden until a date. The page also brings one back early
 * when it gets clearly worse than its `measure` when snoozed (more people hit, more customers at risk, ...). Items are
 * named by the page's keys, which carry the version where one matters, so a snooze never covers the next release.
 */
class Snoozes(private val db: Store) {
    companion object {
        const val MAX_DAYS = 90
        private val key = Regex("[A-Za-z0-9:._|+-]{1,200}")
    }

    init {
        db.execute("CREATE TABLE IF NOT EXISTS attention_snoozes(key TEXT PRIMARY KEY, until INTEGER NOT NULL, measure REAL, actor TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)")
    }

    /** The snoozes still running. */
    fun list(now: Long = System.currentTimeMillis()): List<JsonObject> =
        db.rows("SELECT key, until, measure, actor, created FROM attention_snoozes WHERE until>? ORDER BY until", now).map {
            obj("key" to it.str("key"), "until" to it.long("until"), "measure" to (it["measure"] as? JsonPrimitive)?.doubleOrNull, "by" to it.str("actor"), "created" to it.long("created"))
        }

    fun snooze(key: String, days: Int, measure: Double?, actor: String, now: Long = System.currentTimeMillis()) {
        require(Snoozes.key.matches(key)) { "Choose an item." }
        require(days in 1..MAX_DAYS) { "Snooze for 1 to $MAX_DAYS days." }
        // Ended snoozes go when a new one is set, so reading the list never writes.
        db.execute("DELETE FROM attention_snoozes WHERE until<=?", now)
        db.execute("INSERT INTO attention_snoozes(key, until, measure, actor, created) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until, measure=excluded.measure, actor=excluded.actor, created=excluded.created",
            key, now + days * DAY, measure?.takeIf { it.isFinite() }, actor, now)
    }

    fun wake(key: String) { db.execute("DELETE FROM attention_snoozes WHERE key=?", key) }
}

/** The apps page's snoozes (owner and admins). */
fun Route.attentionRoutes(snoozes: Snoozes, db: Store) {
    get("/api/attention/snoozes") { call.json(obj("snoozes" to snoozes.list())) }
    post("/api/attention/snoozes") {
        val b = call.input(); val key = b.str("key"); val actor = call.actor(db)
        snoozes.snooze(key, (b["days"] as? JsonPrimitive)?.intOrNull ?: 0, (b["measure"] as? JsonPrimitive)?.doubleOrNull, actor)
        db.audit(actor, "attention:${key.take(80)}", "snooze", "${b["days"]} days")
        call.json(obj("snoozes" to snoozes.list()))
    }
    post("/api/attention/snoozes/wake") {
        val key = call.input().str("key")
        snoozes.wake(key)
        db.audit(call.actor(db), "attention:${key.take(80)}", "snooze", "woken")
        call.json(obj("snoozes" to snoozes.list()))
    }
}
