package com.smashy.admin

import io.ktor.server.application.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * What the stores say about each app beside its log: App Store and Google Play reviews, and daily App Store rating
 * snapshots per platform and storefront; and whether the public URLs of Coolify resources answer, checked from the host
 * every two minutes. Like every app log import, the host timer collects them and hands them to the panel through its CLI;
 * no store credentials enter the panel.
 */
class Insights(private val db: Store) {
    companion object {
        val reviewStores = setOf("app_store", "play")
        /** Platforms with an App Store rating: iPhone and iPad apps (ios) and Mac apps (mac) are rated separately. */
        val ratingPlatforms = setOf("ios", "mac")
        private val reviewId = Regex("[A-Za-z0-9._:-]{1,160}")
        private val day = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val storefront = Regex("[a-z]{2}")
        /** App Store Connect names territories by ISO 3166-1 alpha-3 code (UKR, USA). */
        private val territory = Regex("[A-Z]{3}")
        private val language = Regex("[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,8}){0,2}")
        private val versionName = Regex("[A-Za-z0-9._()+ -]{0,60}")
        private const val DAY = 86_400_000L
        private val resourceId = Regex("[a-zA-Z0-9]{1,64}")
        /** Failed checks in a row that open a URL incident, and certificate days left that open a certificate incident. */
        const val DOWN_AFTER = 3
        const val CERT_DAYS = 14
    }

    init {
        // Reviews never carry the reviewer's name. App Store reviews have no app version; Play reviews have no title.
        db.execute("CREATE TABLE IF NOT EXISTS app_reviews(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, store TEXT NOT NULL, review_id TEXT NOT NULL, at INTEGER NOT NULL, rating INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', territory TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', version TEXT NOT NULL DEFAULT '', responded INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY(app_id, store, review_id))")
        db.execute("CREATE INDEX IF NOT EXISTS app_reviews_by_time ON app_reviews(at)")
        // Uptime checks of public URLs, kept seven days. Incidents are the monitoring table Features alerts from (same definition).
        db.execute("CREATE TABLE IF NOT EXISTS uptime_checks(uuid TEXT NOT NULL, at INTEGER NOT NULL, url TEXT NOT NULL, ok INTEGER NOT NULL, status INTEGER NOT NULL, ms INTEGER NOT NULL, cert_days INTEGER, error TEXT NOT NULL DEFAULT '', PRIMARY KEY(uuid, at))")
        db.execute("CREATE INDEX IF NOT EXISTS uptime_checks_by_time ON uptime_checks(at)")
        db.execute("CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,uuid TEXT NOT NULL,at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,detail TEXT NOT NULL,notified INTEGER NOT NULL DEFAULT 0)")
        db.execute("CREATE TABLE IF NOT EXISTS app_ratings(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, platform TEXT NOT NULL, country TEXT NOT NULL, day TEXT NOT NULL, rating REAL, count INTEGER NOT NULL, version TEXT NOT NULL DEFAULT '', version_rating REAL, version_count INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY(app_id, platform, country, day))")
    }

    private fun stamp(kind: String) = db.setting("import_${kind}_at", System.currentTimeMillis().toString())
    private fun requireApp(id: Long) { if (db.rows("SELECT id FROM apps WHERE id=?", id).isEmpty()) throw NoSuchElementException("App not found.") }
    private fun count(o: JsonObject, key: String) = ((o[key] as? JsonPrimitive)?.longOrNull ?: 0L).also { require(it in 0..1_000_000_000) { "Invalid $key." } }
    private fun stars(o: JsonObject, key: String) = (o[key] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull?.also { require(it.isFinite() && it in 0.0..5.0) { "Invalid $key." } }

    /**
     * Reviews and App Store rating snapshots of one app. Reviews upsert by store and review ID, so a review that was edited
     * or answered is updated, and reviews the store no longer lists (Play lists only the last week's) stay as stored.
     * Ratings keep one snapshot per platform, storefront and day.
     */
    fun importReviews(value: JsonObject): Int {
        val appId = value.long("app"); requireApp(appId)
        val reviews = (value["reviews"] as? JsonArray).orEmpty().map { it.jsonObject }
        val ratings = (value["ratings"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(reviews.size <= 5000 && ratings.size <= 200) { "Too many rows in one import." }
        val now = System.currentTimeMillis()
        stamp("reviews")
        return db.atomic {
            var rows = 0
            for (r in reviews) {
                val store = r.str("store"); val id = r.str("id"); val at = r.long("at"); val rating = r.long("rating")
                val place = r.str("territory").uppercase(); val lang = r.str("language"); val version = r.str("version").trim()
                if (store !in reviewStores || !reviewId.matches(id) || at !in 1..now + DAY || rating !in 1..5) continue
                if ((place.isNotEmpty() && !territory.matches(place)) || (lang.isNotEmpty() && !language.matches(lang)) || !versionName.matches(version)) continue
                db.execute("INSERT INTO app_reviews(app_id,store,review_id,at,rating,title,body,territory,language,version,responded,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,store,review_id) DO UPDATE SET at=excluded.at, rating=excluded.rating, title=excluded.title, body=excluded.body, " +
                    listOf("territory", "language", "version").joinToString("") { "$it=CASE WHEN excluded.$it='' THEN app_reviews.$it ELSE excluded.$it END, " } + "responded=excluded.responded, updated=excluded.updated",
                    appId, store, id, at, rating, r.str("title").trim().take(300), r.str("body").trim().take(6000), place, lang, version,
                    if ((r["responded"] as? JsonPrimitive)?.booleanOrNull == true) 1 else 0, now)
                rows++
            }
            for (r in ratings) {
                val date = r.str("day"); require(day.matches(date)) { "Invalid day." }
                val platform = r.str("platform"); val country = r.str("country"); val version = r.str("version").trim()
                if (platform !in ratingPlatforms || !storefront.matches(country) || !versionName.matches(version)) continue
                val total = count(r, "count"); val current = count(r, "versionCount")
                // An average without ratings behind it is the lookup's placeholder 0, not a rating.
                db.execute("INSERT INTO app_ratings(app_id,platform,country,day,rating,count,version,version_rating,version_count,updated) VALUES(?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,platform,country,day) DO UPDATE SET rating=excluded.rating, count=excluded.count, version=excluded.version, version_rating=excluded.version_rating, version_count=excluded.version_count, updated=excluded.updated",
                    appId, platform, country, date, stars(r, "rating")?.takeIf { total > 0 }, total, version, stars(r, "versionRating")?.takeIf { current > 0 }, current, now)
                rows++
            }
            rows
        }
    }

    /**
     * Reviews of the last 180 days, newest first, and App Store rating snapshots of those days per platform and storefront.
     * `summary` combines each app's storefronts on the latest day per platform: counts add up and averages are weighted by them.
     */
    fun reviews(app: Long?): JsonObject {
        val filter = if (app == null) "" else "AND app_id=?"
        fun query(sql: String, since: Any) = if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
        val reviews = query("SELECT app_id appId, store, review_id id, at, rating, title, body, territory, language, version, responded FROM app_reviews WHERE at>=? $filter ORDER BY at DESC LIMIT 2000", System.currentTimeMillis() - 180 * DAY)
            .map { JsonObject(it + ("responded" to JsonPrimitive(it.long("responded") == 1L))) }
        val ratings = query("SELECT app_id appId, platform, country, day, rating, count, version, version_rating versionRating, version_count versionCount FROM app_ratings WHERE day>=? $filter ORDER BY app_id, platform, day, country LIMIT 20000",
            java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(180).toString())
        val summary = ratings.groupBy { it.long("appId") to it.str("platform") }.map { (key, rows) ->
            val latest = rows.maxOf { it.str("day") }; val today = rows.filter { it.str("day") == latest }
            fun weighted(rating: String, count: String): Double? {
                val total = today.sumOf { it.long(count) }
                return if (total == 0L) null else today.sumOf { ((it[rating] as? JsonPrimitive)?.doubleOrNull ?: 0.0) * it.long(count) } / total
            }
            obj("appId" to key.first, "platform" to key.second, "day" to latest, "count" to today.sumOf { it.long("count") }, "rating" to weighted("rating", "count"),
                "version" to today.maxByOrNull { it.long("versionCount") }?.str("version").orEmpty(), "versionCount" to today.sumOf { it.long("versionCount") }, "versionRating" to weighted("versionRating", "versionCount"),
                "countries" to today.map { it.str("country") })
        }
        return obj("reviews" to reviews, "ratings" to ratings, "summary" to summary)
    }

    /**
     * One round of uptime checks from the host: per resource its first public https URL, whether it answered below HTTP 400,
     * the status, response time, days until its TLS certificate expires and why it failed. Three failed checks in a row open
     * an incident `url:<uuid>`, resolved by the next success; a certificate with fewer than 14 days left opens `cert:<uuid>`
     * once, resolved when it is renewed. The panel's monitoring loop sends the Telegram alerts for both.
     */
    fun importUptime(value: JsonObject): Int {
        val checks = (value["checks"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(checks.size <= 500) { "Too many checks in one import." }
        val now = System.currentTimeMillis()
        stamp("uptime")
        return db.atomic {
            var rows = 0
            for (c in checks.sortedBy { it.long("at") }) {
                val uuid = c.str("uuid"); val url = c.str("url"); val at = c.long("at")
                if (!resourceId.matches(uuid) || safeLink(url)?.startsWith("https://") != true || url.length > 300 || at !in now - DAY..now + 300_000) continue
                val ok = (c["ok"] as? JsonPrimitive)?.booleanOrNull == true; val status = c.long("status"); val ms = c.long("ms")
                val certDays = (c["certDays"] as? JsonPrimitive)?.longOrNull
                require(status in 0..599 && ms in 0..600_000 && (certDays == null || certDays in -3650..3650)) { "Invalid uptime check." }
                val error = c.str("error").trim().take(200)
                db.execute("INSERT OR REPLACE INTO uptime_checks(uuid,at,url,ok,status,ms,cert_days,error) VALUES(?,?,?,?,?,?,?,?)", uuid, at, url, if (ok) 1 else 0, status, ms, certDays, error)
                rows++
                val label = c.str("name").trim().take(100).ifEmpty { url }.let { if (it == url) url else "$it ($url)" }
                fun open(key: String) = db.rows("SELECT id FROM incidents WHERE uuid=? AND resolved=0", key).isNotEmpty()
                val down = "url:$uuid"
                if (ok) db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0", now, down)
                else {
                    val latest = db.rows("SELECT ok FROM uptime_checks WHERE uuid=? ORDER BY at DESC LIMIT $DOWN_AFTER", uuid)
                    if (latest.size == DOWN_AFTER && latest.all { it.long("ok") == 0L } && !open(down))
                        db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)", down, now, "$label is not answering (${error.ifEmpty { "HTTP $status" }}) after $DOWN_AFTER checks in a row")
                }
                val cert = "cert:$uuid"
                if (certDays != null && certDays < CERT_DAYS && !open(cert))
                    db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)", cert, now, "$label TLS certificate ${if (certDays < 0) "expired ${-certDays} days ago" else "expires in $certDays day${if (certDays == 1L) "" else "s"}"}")
                else if (certDays != null && certDays >= CERT_DAYS) db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0", now, cert)
            }
            db.execute("DELETE FROM uptime_checks WHERE at<?", now - 7 * DAY)
            rows
        }
    }

    /**
     * Uptime of every checked URL over the last 24 hours, per resource: its URL, the last check (when, whether it answered,
     * its status, error and certificate days left), the share of checks that succeeded and the median response time of those.
     */
    fun uptime(): List<JsonObject> = db.rows("SELECT uuid, url, at, ok, status, ms, cert_days certDays, error FROM uptime_checks WHERE at>? ORDER BY uuid, at", System.currentTimeMillis() - DAY)
        .groupBy { it.str("uuid") }.map { (uuid, checks) ->
            val last = checks.last(); val fast = checks.filter { it.long("ok") == 1L }.map { it.long("ms") }.sorted()
            val median = if (fast.isEmpty()) null else if (fast.size % 2 == 1) fast[fast.size / 2] else (fast[fast.size / 2 - 1] + fast[fast.size / 2]) / 2
            obj("uuid" to uuid, "url" to last.str("url"), "lastCheck" to last.long("at"), "ok" to (last.long("ok") == 1L), "status" to last.long("status"), "error" to last.str("error"),
                "certDays" to last["certDays"], "checks" to checks.size, "succeeded" to fast.size, "successPct" to fast.size * 100.0 / checks.size, "medianMs" to median)
        }
}

fun Route.insightRoutes(insights: Insights) {
    fun ApplicationCall.app(): Long? = request.queryParameters["app"]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("Invalid app.") }
    // Part of the app log: members may read it.
    get("/api/reviews") { call.json(insights.reviews(call.app())) }
}
