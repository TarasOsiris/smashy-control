package com.smashy.admin

import io.ktor.server.application.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * What the stores say about each app beside its log: App Store and Google Play reviews, and daily App Store rating
 * snapshots per platform and storefront. Like every app log import, the host timer collects them and hands them to the
 * panel through its CLI; no store credentials enter the panel.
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
    }

    init {
        // Reviews never carry the reviewer's name. App Store reviews have no app version; Play reviews have no title.
        db.execute("CREATE TABLE IF NOT EXISTS app_reviews(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, store TEXT NOT NULL, review_id TEXT NOT NULL, at INTEGER NOT NULL, rating INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', territory TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', version TEXT NOT NULL DEFAULT '', responded INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY(app_id, store, review_id))")
        db.execute("CREATE INDEX IF NOT EXISTS app_reviews_by_time ON app_reviews(at)")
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
}

fun Route.insightRoutes(insights: Insights) {
    fun ApplicationCall.app(): Long? = request.queryParameters["app"]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("Invalid app.") }
    // Part of the app log: members may read it.
    get("/api/reviews") { call.json(insights.reviews(call.app())) }
}
