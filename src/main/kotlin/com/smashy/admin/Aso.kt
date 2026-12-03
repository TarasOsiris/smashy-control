package com.smashy.admin

import io.ktor.server.application.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * Pumf.it App Review reports per app: a weekly App Store / Google Play market and ASO report for each market (an app in
 * one country) the owner follows in Pumf, with the verdict, metrics, listing checks, recommendations, keyword ranks,
 * niche, suggested metadata and review themes, plus each market's report history (metrics, keyword ranks and verdict per
 * run) for trends. Like every app log import, the host timer reads the Pumf API token and hands the reports to the panel
 * through its CLI; the token never enters the panel.
 */
class Aso(private val db: Store) {
    companion object {
        /** The report parts the panel shows; the host already trims bulky ones (raw reviews, every unused phrase). */
        val reportKeys = setOf("summary", "metrics", "checks", "recommendations", "data_warnings", "results", "drop_hypotheses", "niche",
            "metadata", "listing_now", "keywords", "keyword_trends", "dropped", "unused", "voices", "strategies")
        /** Dropped in this order, largest first, when a report is over [MAX_REPORT], rather than refusing the import. */
        private val optional = listOf("keyword_trends", "strategies", "voices", "unused", "dropped", "drop_hypotheses")
        private val day = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val platform = Regex("[a-z]{2,12}")
        private val storeId = Regex("[A-Za-z0-9._]{1,150}")
        private val country = Regex("[a-z]{2}")
        private const val MAX_REPORT = 400_000
        private const val MAX_HISTORY = 52
    }

    init {
        db.execute("CREATE TABLE IF NOT EXISTS app_aso(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, market INTEGER NOT NULL, platform TEXT NOT NULL, store_id TEXT NOT NULL, country TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', run_id INTEGER NOT NULL, data_date TEXT NOT NULL, finished_at INTEGER NOT NULL DEFAULT 0, schema_version INTEGER NOT NULL DEFAULT 0, report TEXT NOT NULL DEFAULT '{}', history TEXT NOT NULL DEFAULT '[]', updated INTEGER NOT NULL, PRIMARY KEY(app_id, market))")
    }

    private fun JsonObject.longIn(key: String, range: LongRange): Long = ((this[key] as? JsonPrimitive)?.longOrNull ?: 0L).also { require(it in range) { "Invalid $key." } }

    /** A finite number (numeric strings from older reports count), else null. */
    private fun number(e: JsonElement?): JsonElement = (e as? JsonPrimitive)?.doubleOrNull?.takeIf { it.isFinite() }
        ?.let { if (e.isString) JsonPrimitive(it) else e } ?: JsonNull
    private fun metric(m: JsonObject) = obj("key" to m.str("key").take(120), "label" to m.str("label").take(120), "value" to number(m["value"]), "of" to number(m["of"]), "note" to m.str("note").take(200).ifEmpty { null })

    /** The report's shown parts with metrics as numbers; optional parts go, largest first, while it is over [MAX_REPORT]. */
    private fun report(value: JsonObject?): String {
        val kept = (value ?: JsonObject(emptyMap())).filterKeys { it in reportKeys }.toMutableMap()
        (kept["metrics"] as? JsonArray)?.let { list -> kept["metrics"] = JsonArray(list.mapNotNull { it as? JsonObject }.take(40).map(::metric)) }
        var text = JsonObject(kept).toString()
        for (key in optional) { if (text.length <= MAX_REPORT) break; if (kept.remove(key) != null) text = JsonObject(kept).toString() }
        require(text.length <= MAX_REPORT) { "The report is too large." }
        return text
    }

    /** One run in a market's history: its date, verdict, metrics and keyword ranks per country (null when not ranked). */
    private fun validateRun(e: JsonElement): JsonObject {
        val r = e.jsonObject
        val date = r.str("dataDate"); require(date.matches(day)) { "Invalid history date." }
        // Counts and lengths over the limits are cut rather than refused, so a long report never blocks the import.
        val metrics = (r["metrics"] as? JsonArray).orEmpty().take(40).map { it.jsonObject }
        val ranks = ((r["ranks"] as? JsonObject) ?: JsonObject(emptyMap())).entries.take(300)
        return obj("runId" to r.longIn("runId", 1L..Long.MAX_VALUE), "dataDate" to date, "verdict" to r.str("verdict").take(40),
            "metrics" to metrics.map(::metric),
            "ranks" to JsonObject(ranks.associate { (keyword, byCountry) ->
                val countries = byCountry.jsonObject.entries.filter { it.key.matches(country) }.take(60)
                keyword.take(200) to JsonObject(countries.associate { it.key to number(it.value) })
            }))
    }

    /**
     * Replaces one app's Pumf markets with the reports the host read: each market's latest report (only [reportKeys]) and its
     * run history, newest first. Markets missing from the import were removed in Pumf (or unlinked) and are dropped.
     */
    fun importAso(value: JsonObject): Int {
        val appId = value.long("app"); db.requireApp(appId)
        // Only an explicit empty list clears the app's markets; a missing list is a broken import, not a removal.
        val markets = ((value["markets"] as? JsonArray) ?: throw IllegalArgumentException("Give the markets list.")).map { it.jsonObject }
        require(markets.size <= 20) { "Too many markets in one import." }
        val now = System.currentTimeMillis()
        val rows = markets.map { m ->
            val p = m.str("platform"); val store = m.str("storeId"); val c = m.str("country"); val date = m.str("dataDate")
            require(p.matches(platform) && store.matches(storeId) && c.matches(country) && date.matches(day)) { "Invalid market." }
            val report = report(m["report"] as? JsonObject)
            val history = (m["history"] as? JsonArray).orEmpty()
            require(history.size <= MAX_HISTORY) { "Too many history runs." }
            listOf<Any>(appId, m.longIn("market", 1L..1_000_000_000_000L), p, store, c, m.str("name").take(200), m.longIn("runId", 1L..Long.MAX_VALUE), date,
                m.longIn("finishedAt", 0L..10_000_000_000L), m.longIn("schemaVersion", 0L..10_000L), report, JsonArray(history.map(::validateRun)).toString(), now)
        }
        db.setting("import_aso_at", now.toString())
        db.atomic {
            db.execute("DELETE FROM app_aso WHERE app_id=?", appId)
            rows.forEach { db.execute("INSERT INTO app_aso(app_id,market,platform,store_id,country,name,run_id,data_date,finished_at,schema_version,report,history,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", *it.toTypedArray()) }
        }
        return rows.size
    }

    /** What the panel holds per app as `market:run` pairs by market, which the host compares with Pumf before reading reports again. */
    fun runs(): JsonObject = obj("apps" to JsonObject(db.rows("SELECT app_id, market, run_id FROM app_aso ORDER BY app_id, market").groupBy { it.long("app_id") }
        .entries.associate { (app, rows) -> app.toString() to JsonPrimitive(rows.joinToString(",") { "${it.long("market")}:${it.long("run_id")}" }) }))

    private fun parse(text: String, fallback: JsonElement) = runCatching { Json.parseToJsonElement(text) }.getOrDefault(fallback)
    private fun market(r: JsonObject, full: Boolean): JsonObject {
        val base = obj("market" to r.long("market"), "platform" to r.str("platform"), "storeId" to r.str("store_id"), "country" to r.str("country"), "name" to r.str("name"),
            "runId" to r.long("run_id"), "dataDate" to r.str("data_date"), "finishedAt" to r.long("finished_at") * 1000, "schemaVersion" to r.long("schema_version"), "updated" to r.long("updated"))
        if (full) return JsonObject(base + mapOf("report" to parse(r.str("report"), JsonObject(emptyMap())), "history" to parse(r.str("history"), JsonArray(emptyList()))))
        return JsonObject(base + mapOf("summary" to parse(r.str("summary"), JsonNull), "metrics" to parse(r.str("metrics"), JsonArray(emptyList())),
            "recommendations" to JsonPrimitive(r.long("recommendations"))))
    }
    private val columns = "app_id, market, platform, store_id, country, name, run_id, data_date, finished_at, schema_version, updated"
    private val order = " ORDER BY CASE platform WHEN 'ios' THEN 0 WHEN 'mac' THEN 1 ELSE 2 END, country, market"

    /** One app's Pumf markets, each with its full latest report and run history (no markets before the first import). */
    fun aso(app: Long): JsonObject {
        db.requireApp(app)
        return obj("appId" to app, "markets" to db.rows("SELECT $columns, report, history FROM app_aso WHERE app_id=?$order", app).map { market(it, true) })
    }

    /** Every app's Pumf markets in brief: verdict, headline, key points and metrics of the latest report, read in SQL without parsing whole reports. */
    fun overview(): JsonObject = obj("apps" to db.rows("SELECT $columns, json_extract(report,'$.summary') summary, json_extract(report,'$.metrics') metrics, " +
        "COALESCE(json_array_length(report,'$.recommendations'),0) recommendations FROM app_aso$order").groupBy { it.long("app_id") }.map { (app, rows) ->
        obj("appId" to app, "markets" to rows.map { market(it, false) })
    })
}

fun Route.asoRoutes(aso: Aso) {
    // Part of the app log: members may read it.
    get("/api/aso") {
        val app = call.request.queryParameters["app"]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("Invalid app.") }
        call.json(if (app == null) aso.overview() else aso.aso(app))
    }
}
