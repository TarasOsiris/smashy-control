package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import java.nio.file.Files
import kotlin.test.*

class AppLogTest {
    @Test fun `upcoming subscriptions exclude cancelled and past plans and distinguish charges from expirations`() {
        val dir = Files.createTempDirectory("app-upcoming")
        try {
            Store(dir.resolve("admin.db").toString()).use { db ->
                val log = AppLog(db, seedApps = true); val app = log.apps().first().long("id")
                val now = 1_800_000_000_000L; val day = 86_400_000L
                fun add(id: String, at: Long, renewal: String = "will_renew", status: String = "active", store: String = "app_store", access: Boolean = true, ownership: String = "purchased") {
                    val rc = obj("subscriptions" to listOf(obj("product" to "Monthly", "status" to status, "autoRenew" to renewal,
                        "store" to store, "access" to access, "ownership" to ownership, "periodEndsAt" to at)))
                    db.execute("INSERT INTO app_customers(app_id,customer,status,spent,revenuecat,updated) VALUES(?,?,?,?,?,?)", app, id, status, 5.0, rc.toString(), now)
                }
                add("renewing", now + 1000)
                add("trial", now + day, status = "trialing")
                add("cancelled", now + day, renewal = "will_not_renew")
                add("cancelled-trial", now + day, renewal = "will_not_renew", status = "trialing")
                add("expired", now - 1)
                add("now", now)
                add("too-far", now + 9 * day)
                add("no-access", now + day, access = false)
                add("finite", now + 2 * day, renewal = "not_applicable")
                // Promotional access is never a cancelled purchase; include its real expiration.
                add("grant", now + 3 * day, renewal = "will_not_renew", store = "promotional")
                add("family", now + 4 * day, ownership = "family_shared")
                val upcoming = log.customerSummary(now).first { it.long("appId") == app }.list("upcoming")
                assertEquals(listOf("renewing", "trial", "finite", "grant"), upcoming.map { it.str("customer") })
                assertEquals(listOf("charge", "charge", "expiration", "expiration"), upcoming.map { it.str("kind") })
                assertEquals(JsonPrimitive(true), upcoming[1]["trial"])
                assertEquals(now + day, upcoming[1].long("at"))
            }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `upcoming prices use last plan charge or catalog estimate and carry country`() {
        val dir = Files.createTempDirectory("app-prices")
        try {
            Store(dir.resolve("admin.db").toString()).use { db ->
                val log = AppLog(db, seedApps = true); val app = log.apps().first().long("id"); val now = System.currentTimeMillis()
                fun add(id: String, status: String = "active", price: Double? = 12.99, country: String = "UA", renewal: String = "will_renew", other: Double? = null) {
                    val rc = obj("country" to "DE", "subscriptions" to listOf(obj("product" to "Monthly", "period" to "month", "status" to status,
                        "autoRenew" to renewal, "store" to "app_store", "access" to true, "periodEndsAt" to now + 10000,
                        "usd" to 599.0, "priceUsd" to price, "otherStoreUsd" to other, "country" to country)))
                    db.execute("INSERT INTO app_customers(app_id,customer,status,spent,revenuecat,updated) VALUES(?,?,?,?,?,?)", app, id, status, 599.0, rc.toString(), now)
                }
                fun paid(customer: String, key: String, amount: Double, ago: Long, product: String = "Monthly", period: String = "month") {
                    db.execute("INSERT INTO app_customer_events(app_id,key,at,kind,project,customer,product,period,store,country,usd,updated) VALUES(?,?,?,'renewal','p',?,?,?,'app_store','UA',?,?)", app, key, now - ago, customer, product, period, amount, now)
                }
                add("renewing"); paid("renewing", "old", 5.99, 200); paid("renewing", "latest", 7.99, 100)
                paid("renewing", "other-product", 99.0, 10, product = "Yearly")
                paid("renewing", "other-period", 89.0, 5, period = "year")
                add("trial", "trialing"); paid("trial", "previous-subscription", 1.99, 500)
                add("regional", "trialing", price = null, other = 19.99)
                // A Google Play plan without catalog or regional price takes the App Store price of the same plan.
                add("play", "trialing", price = null, country = "PL", other = 19.99)
                add("unknown", price = null, country = "")
                add("expiry", renewal = "will_pause")
                val rows = log.customerSummary(now).first { it.long("appId") == app }.list("upcoming").associateBy { it.str("customer") }
                assertEquals(7.99, rows.getValue("renewing").num("amountUsd"))
                assertEquals("last_charge", rows.getValue("renewing").str("priceSource"))
                assertEquals(12.99, rows.getValue("trial").num("amountUsd"))
                assertEquals("product_price", rows.getValue("trial").str("priceSource"))
                assertEquals(7.99, rows.getValue("regional").num("amountUsd"))
                assertEquals("regional_charge", rows.getValue("regional").str("priceSource"))
                assertEquals(19.99, rows.getValue("play").num("amountUsd"))
                assertEquals("other_store", rows.getValue("play").str("priceSource"))
                assertEquals(JsonNull, rows.getValue("unknown")["amountUsd"])
                assertEquals(JsonNull, rows.getValue("expiry")["amountUsd"])
                assertEquals("UA", rows.getValue("renewing").str("country"))
                assertEquals("DE", rows.getValue("unknown").str("country"))
            }
        } finally { dir.toFile().deleteRecursively() }
    }

    private fun commit(sha: Char, message: String, date: String = "2026-11-13T09:30:00Z", parents: Int = 1, author: String = "TarasOsiris") =
        obj("sha" to sha.toString().repeat(40), "message" to message, "date" to date, "parents" to parents, "author" to author)

    @Test fun `apps created before icons existed gain the icon columns`() {
        val dir = Files.createTempDirectory("app-migrate"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db -> db.execute("CREATE TABLE apps(id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, platforms TEXT NOT NULL DEFAULT '', repos TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', app_store TEXT NOT NULL DEFAULT '', play_store TEXT NOT NULL DEFAULT '', asc_id TEXT NOT NULL DEFAULT '', play_package TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)") }
            Store(path).use { db -> val log = AppLog(db, seedApps = true); assertEquals(5, log.apps().size); assertEquals("", log.apps().first().str("icon")) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `testing statuses become plain marks once`() {
        val dir = Files.createTempDirectory("app-marks"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db ->
                val log = AppLog(db, seedApps = true); val id = log.apps().first().long("id")
                listOf("needs", "passed", "failed").forEachIndexed { i, t -> db.execute("INSERT INTO app_changes(app_id,at,title,source,sha,testing) VALUES(?,?,?,'git',?,?)", id, 1L, t, "$i".repeat(40), t) }
                db.execute("DELETE FROM settings WHERE key='app_marks'")
            }
            Store(path).use { db -> assertEquals(mapOf("needs" to false, "passed" to true, "failed" to false), AppLog(db, seedApps = true).changes(null, 10).associate { it.str("title") to (it["marked"] as JsonPrimitive).boolean }) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `mobile apps are seeded once and stay deleted`() {
        val dir = Files.createTempDirectory("app-seed"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db ->
                val log = AppLog(db, seedApps = true)
                assertEquals(listOf("Captions Bro", "Checklist Routines", "Screenshot Bro", "Table Tennis Tracker", "Tennis Tracker"), log.apps().map { it.str("name") })
                assertContains(log.repos(), "TarasOsiris/captions-bro-android")
                log.delete(log.apps().first { it.str("name") == "Screenshot Bro" }.long("id"))
            }
            Store(path).use { db -> assertEquals(4, AppLog(db, seedApps = true).apps().size) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `apps and changes are validated and testing status is tracked`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val app = log.create(obj("name" to "Screenshot Bro", "platforms" to listOf("Windows"), "repos" to listOf("TarasOsiris/screenshot-bro-win")))
            assertEquals("screenshot-bro-2", app.str("slug"))
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "No platform", "platforms" to emptyList<String>())) }
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "Bad repo", "platforms" to listOf("Mac"), "repos" to listOf("not a repo"))) }
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "Bad link", "platforms" to listOf("Mac"), "website" to "javascript:alert(1)")) }
            val id = app.long("id")
            assertEquals(1, log.import(obj("repo" to "TarasOsiris/screenshot-bro-win", "commits" to listOf(commit('a', "Batch export\n\nExports every frame")))))
            val change = log.changes(id, 10).single()
            assertEquals(JsonPrimitive(false), change["marked"]); assertEquals("git", change.str("source")); assertEquals("windows", change.str("platforms"))
            assertFalse(change.containsKey("testing"))
            assertEquals("Batch export", log.edit(change.long("id"), obj("title" to "Rewritten")).str("title"))
            val marked = log.edit(change.long("id"), obj("marked" to true))
            assertEquals(JsonPrimitive(true), marked["marked"]); assertTrue(marked.long("markedAt") > 0)
            assertEquals(JsonPrimitive(false), log.edit(change.long("id"), obj("marked" to false))["marked"])
            log.delete(id); assertFailsWith<NoSuchElementException> { log.change(change.long("id")) }
        }
    }

    @Test fun `commit import classifies, skips merges and never duplicates`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            val batch = obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(
                commit('a', "Add karaoke word highlighting\n\nWords light up as they are spoken.\n\nCo-Authored-By: Someone <x@y.z>"),
                commit('b', "docs: explain the export pipeline"),
                commit('c', "Merge branch 'feature'", parents = 2),
                commit('d', "Website: refresh the hero"),
            ))
            assertEquals(3, log.import(batch)); assertEquals(0, log.import(batch))
            val changes = log.changes(captions, 100).associateBy { it.str("title") }
            assertEquals(setOf("Add karaoke word highlighting", "docs: explain the export pipeline", "Website: refresh the hero"), changes.keys)
            val feature = changes.getValue("Add karaoke word highlighting")
            assertEquals(JsonPrimitive(false), feature["minor"]); assertEquals("Words light up as they are spoken.", feature.str("details"))
            assertEquals("TarasOsiris", feature.str("author")); assertEquals("Someone", feature.str("coauthors"))
            db.execute("UPDATE app_changes SET author='', coauthors='' WHERE sha=?", "a".repeat(40)); log.import(batch)
            assertEquals("TarasOsiris", log.changes(captions, 100).first { it.str("sha") == "a".repeat(40) }.str("author"))
            assertEquals("https://github.com/TarasOsiris/caption-bro/commit/${"a".repeat(40)}", feature.str("url"))
            assertEquals(JsonPrimitive(true), changes.getValue("docs: explain the export pipeline")["minor"])
            assertEquals(JsonPrimitive(true), changes.getValue("Website: refresh the hero")["minor"])
            for (t in listOf("Bump version to 1.12 (323)", "Add the update-carousel skill for Edits-style posts", "Add whisper to the en-US and Mac keyword fields", "Document Edits as the Mac design north star", "Add the shape, extract and replace screenshot scenes", "Add UI tests for onboarding")) assertTrue(AppLog.isMinor(AppLog.typeOf(t)), t)
            val expected = mapOf(
                "Fix the Mac asset browser's stuck tab highlight" to "fix", "Stop Mac voiceover takes recording as silence" to "fix",
                "Add whisper to the en-US and Mac keyword fields for 1.12" to "aso", "Bump version to 1.12 (323)" to "release",
                "Offer 30% off the first year to free users" to "monetization", "Improve translations and RTL editor layouts" to "l10n",
                "Keep the timeline smooth while scrubbing on a slow phone" to "fix", "Smooth preview playback across mixed media" to "perf",
                "Restyle the timeline ruler" to "ui", "Add the A4 Ukrainian print poster generator" to "marketing", "Add the update-carousel skill" to "tooling",
                "Adapt the e2e journey to the iOS 27.2 simulators" to "tests", "Document Edits as the Mac design north star" to "docs",
                "Revert \"Detach the outgoing player\"" to "revert", "Move App's plain values below the features" to "refactor", "Add Loop Playback" to "feature", "Catch up with iOS 1.12 and rebuild the migrated UI" to "ui", "Review loop ends with a full UI/UX review" to "tooling",
            )
            for ((title, type) in expected) assertEquals(type, AppLog.typeOf(title), title)
            assertEquals("aso", log.changes(captions, 100).first { it.str("title").startsWith("docs") }.let { AppLog.typeOf("Route teleprompter searches to the product page") })
            for (t in listOf("Make getting back to Projects work like a Mac app", "Revert \"Detach the outgoing player\"", "Keep the timeline smooth while scrubbing on a slow phone", "Fix crash when importing long videos")) assertFalse(AppLog.isMinor(AppLog.typeOf(t)), t)
            assertEquals(0, log.import(obj("repo" to "TarasOsiris/unlinked", "commits" to listOf(commit('e', "Something")))))
        }
    }

    @Test fun `app log APIs require a session, origin and csrf`() = testApplication {
        val dir = Files.createTempDirectory("app-routes")
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val token0 = randomToken(); db.prepareSetup(token0); check(db.setup(token0, "owner", "owner password for test only"))
            application { adminModule(db, object : ProjectControl {
                override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
                override suspend fun action(uuid: String, action: String) {}
                override suspend fun logs(uuid: String, container: String) = ""
            }, object : BotControl {
                override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj(); override suspend fun backup() = byteArrayOf()
            }, "https://admin.test") }
            assertEquals(HttpStatusCode.Unauthorized, client.get("/api/apps").status)
            assertEquals(HttpStatusCode.Unauthorized, client.get("/api/changes").status)
            val token = db.newSession(); val cookie = "admin_session=$token"
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(commit('c', "Widget refresh"))))
            val id = log.changes(1, 10).single().long("id")
            val body = obj("marked" to true).toString()
            assertEquals(HttpStatusCode.Forbidden, client.post("/api/changes/$id") { header(HttpHeaders.Cookie, cookie); header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); setBody(body) }.status)
            val manual = client.post("/api/changes") {
                header(HttpHeaders.Cookie, cookie); header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); header("X-CSRF-Token", digest("csrf:$token"))
                contentType(ContentType.Application.Json); setBody(obj("app" to 1, "day" to "2026-11-13", "title" to "Manual").toString())
            }
            assertEquals(HttpStatusCode.MethodNotAllowed, manual.status)
            val saved = client.post("/api/changes/$id") {
                header(HttpHeaders.Cookie, cookie); header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); header("X-CSRF-Token", digest("csrf:$token"))
                contentType(ContentType.Application.Json); setBody(body)
            }
            assertEquals(HttpStatusCode.OK, saved.status, saved.bodyAsText())
            assertContains(client.get("/api/changes?app=1") { header(HttpHeaders.Cookie, cookie) }.bodyAsText(), "\"marked\":true")
        }
        dir.toFile().deleteRecursively()
    }

    @Test fun `commits are tagged with the platforms they touch`() {
        val all = listOf("ios", "mac", "android")
        assertEquals(listOf("android"), AppLog.platformsFor("Keep the playhead cap rim inside its bounds", listOf("android"), "TarasOsiris/captions-bro-android", all))
        assertEquals(listOf("mac"), AppLog.platformsFor("Polish the Mac sticker maker", listOf("apple"), "TarasOsiris/caption-bro", all))
        assertEquals(listOf("ios"), AppLog.platformsFor("Keep the timeline smooth while scrubbing", listOf("apple"), "TarasOsiris/caption-bro", all))
        assertEquals(listOf("mac"), AppLog.platformsFor("Drive experiments from MCP", listOf("apple"), "TarasOsiris/screenshot-mac", listOf("ios", "mac")))
        assertEquals(listOf("ios", "android"), AppLog.platformsFor("Share streak logic", listOf("shared"), "TarasOsiris/tttracker", listOf("ios", "android")))
        assertEquals(listOf("ios"), AppLog.platformsFor("Fix the iOS widget", listOf("ios", "other"), "TarasOsiris/tttracker", listOf("ios", "android")))
        assertEquals(emptyList(), AppLog.platformsFor("Website: refresh the hero", listOf("other"), "TarasOsiris/tttracker", listOf("ios", "android")))
        assertEquals(emptyList(), AppLog.platformsFor("Polish the Mac layout", listOf("apple"), "TarasOsiris/tttracker", listOf("ios", "android")).filter { it == "mac" })
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val captions = log.apps().first { it.str("name") == "Captions Bro" }
            assertEquals(listOf("ios", "mac", "android"), captions["platformKeys"]!!.jsonArray.map { it.jsonPrimitive.content })
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(commit('f', "Give the Mac timeline a travelling playhead").let { JsonObject(it + ("hints" to JsonArray(listOf(JsonPrimitive("apple"))))) })))
            assertEquals("mac", log.changes(captions.long("id"), 10).single().str("platforms"))
            val tagged = log.changes(captions.long("id"), 10).single().long("id")
            assertEquals("ios,mac", log.edit(tagged, obj("platforms" to listOf("mac", "ios"))).str("platforms"))
            assertFailsWith<IllegalArgumentException> { log.edit(tagged, obj("platforms" to listOf("windows"))) }
        }
    }

    @Test fun `an import counts as arrived only when every app's part did`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val now = System.currentTimeMillis()
            val (first, second) = log.apps().map { it.long("id") }
            fun import(app: Long) = log.importPortraits(obj("app" to app, "project" to "projf6cc2c24", "all" to emptyList<String>()))
            import(first); import(second)
            assertTrue(log.importTimes().long("portraits") > now - 60_000)
            // One app's import fails for five hours while the other one arrives.
            db.setting("import_portraits_at_$first", (now - 5 * 3_600_000L).toString())
            assertEquals(now - 5 * 3_600_000L, log.importTimes().long("portraits")); assertTrue(log.importTime("portraits") > now - 60_000)
            assertEquals(log.apps().first { it.long("id") == first }.str("name"), log.appImports("portraits").minBy { it.at }.name)
            // Each app has its own time.
            assertEquals(now - 5 * 3_600_000L, log.importTimes(first).long("portraits")); assertTrue(log.importTimes(second).long("portraits") > now - 60_000)
            // Silent for two weeks: its key was removed, so it no longer counts.
            db.setting("import_portraits_at_$first", (now - 15 * 86_400_000L).toString())
            assertTrue(log.importTimes().long("portraits") > now - 60_000)
        }
    }

    @Test fun `an optional import has no time until it arrives`() {
        Store(":memory:").use { db ->
            // An earlier version gave every import a time at its first start.
            db.setting("import_ads_at", "1000"); db.setting("import_website_at", "1000"); Insights(db)
            db.execute("INSERT INTO site_website(site,property_id,updated,summary,days,sources,pages,countries,devices,clicks) VALUES('tennis-bot','1',1,'{}','[]','{}','{}','{}','{}','{}')")
            val times = AppLog(db, seedApps = true).importTimes()
            assertEquals(listOf(0L, 1000L, 0L), listOf("ads", "website", "aso").map { times.long(it) }); assertTrue(times.long("commits") > 0)
        }
    }

    @Test fun `a long free offer and a free purchase are neither trials nor payments nor at risk`() {
        val now = System.currentTimeMillis(); val day = 86_400_000L
        fun customer(status: String, sub: JsonObject? = null, buy: JsonObject? = null, spent: Double = 0.0) =
            obj("id" to "c", "status" to status, "spent" to spent, "revenuecat" to obj("subscriptions" to listOfNotNull(sub), "purchases" to listOfNotNull(buy)))
        fun sub(days: Long, vararg extra: Pair<String, Any?>) = JsonObject(obj("product" to "Yearly", "period" to "year", "store" to "app_store", "status" to "trialing", "autoRenew" to "will_not_renew", "access" to true, "usd" to 0,
            "priceUsd" to 19.99, "startsAt" to now - day, "periodStartsAt" to now - day, "periodEndsAt" to now + days * day) + obj(*extra))
        val gift = customer("trialing", sub(364)); val cancelled = customer("trialing", sub(2))
        assertTrue(Portrait.freeAccess(gift)); assertFalse(Portrait.inTrial(gift)); assertEquals(null, Portrait.risk(gift))
        assertTrue(Portrait.state(gift).startsWith("free access from an offer code, until "))
        assertTrue(Portrait.inTrial(cancelled)); assertEquals("cancelled the trial", Portrait.risk(cancelled)!!.first); assertTrue(Portrait.state(cancelled).startsWith("trial cancelled"))
        val brief = AppLog.customerBrief(listOf(gift, cancelled))
        assertEquals(listOf(1L, 1L), listOf(brief.long("inTrial"), brief.long("atRisk")))
        assertEquals("free one-time purchase", Portrait.state(customer("purchase", buy = obj("status" to "owned", "usd" to 0))))
        assertEquals("bought (one-time)", Portrait.state(customer("purchase", buy = obj("status" to "owned", "usd" to 7), spent = 7.0)))
        // A Google Play plan has no catalog price: before a first payment, the App Store price of the same plan stands in.
        assertEquals(2.0, Portrait.monthlyValue(sub(2, "priceUsd" to null, "otherStoreUsd" to 24.0)))
        assertEquals(1.0, Portrait.monthlyValue(sub(364, "priceUsd" to null, "otherStoreUsd" to 24.0, "usd" to 12)))
    }

    @Test fun `daily purchases are stored per app and refreshed`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            assertTrue(log.storeIds().any { it.str("slug") == "captions-bro" })
            fun day(revenue: Double, incomplete: Boolean) = obj("day" to "2026-11-13", "revenue" to revenue, "transactions" to 6, "subscriptions" to 2, "trials" to 1, "refunds" to 0, "incomplete" to incomplete)
            db.setting("import_purchases_at", "1")
            assertEquals(1, log.importPurchases(obj("app" to captions, "currency" to "USD", "days" to listOf(day(5.5, true)))))
            assertTrue(log.importTimes().long("purchases") > System.currentTimeMillis() - 60_000)
            log.importPurchases(obj("app" to captions, "currency" to "usd", "days" to listOf(day(50.94, false))))
            val p = log.purchases(captions).single()
            assertEquals(50.94, p["revenue"]!!.jsonPrimitive.double); assertEquals(6L, p.long("transactions")); assertEquals(0L, p.long("incomplete")); assertEquals("USD", p.str("currency"))
            // Cancellations come from consecutive "set to cancel" snapshots plus expirations, and snapshots survive later imports.
            log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-14", "setToCancel" to 12, "expired" to 0))))
            log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-15", "setToCancel" to 13, "expired" to 2))))
            log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-14", "revenue" to 3, "expired" to 0))))
            val byDay = log.purchases(captions).associateBy { it.str("day") }
            assertEquals(12L, byDay.getValue("2026-11-14").long("setToCancel")); assertEquals(3L, byDay.getValue("2026-11-15").long("cancellations"))
            assertEquals(JsonNull, byDay.getValue("2026-11-14")["cancellations"]); assertEquals(2L, byDay.getValue("2026-11-15").long("expired"))
            assertFailsWith<IllegalArgumentException> { log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "today", "revenue" to 1)))) }
            assertFailsWith<IllegalArgumentException> { log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-13", "revenue" to -1)))) }
        }
    }

    @Test fun `subscription metrics are daily snapshots kept until an import carries new ones`() {
        val dir = Files.createTempDirectory("app-subscriptions"); val path = dir.resolve("admin.db").toString()
        try {
            // A database from before these metrics gains their columns, and its days read as not imported (null).
            Store(path).use { db ->
                val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
                listOf("mrr", "actives", "active_trials", "trial_conversions", "completed_trials", "new_customers").forEach { db.execute("ALTER TABLE app_purchases DROP COLUMN $it") }
                db.execute("INSERT INTO app_purchases(app_id,day,currency,revenue,transactions,subscriptions,trials,refunds,incomplete,updated) VALUES(?,?,?,?,?,?,?,?,?,?)", captions, "2026-11-12", "USD", 4.0, 1, 0, 0, 0, 0, 1L)
            }
            Store(path).use { db ->
                val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
                assertEquals(JsonNull, log.purchases(captions).single()["mrr"])
                log.importPurchases(obj("app" to captions, "currency" to "USD", "days" to listOf(obj("day" to "2026-11-13", "revenue" to 10, "mrr" to 141.24, "actives" to 47.0, "activeTrials" to 3.0, "trialConversions" to 1.0, "completedTrials" to 2.0, "newCustomers" to 78.0))))
                val day = log.purchases(captions).first { it.str("day") == "2026-11-13" }
                assertEquals(141.24, day["mrr"]!!.jsonPrimitive.double); assertEquals(47L, day.long("actives")); assertEquals(3L, day.long("activeTrials"))
                assertEquals(1L, day.long("trialConversions")); assertEquals(2L, day.long("completedTrials")); assertEquals(78L, day.long("newCustomers"))
                // A later import without the metrics (the "set to cancel" snapshot alone) keeps them; one with them replaces them.
                log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-13", "revenue" to 11, "setToCancel" to 5))))
                assertEquals(47L, log.purchases(captions).first { it.str("day") == "2026-11-13" }.long("actives"))
                log.importPurchases(obj("app" to captions, "days" to listOf(obj("day" to "2026-11-13", "revenue" to 11, "actives" to 48, "mrr" to JsonNull))))
                val again = log.purchases(captions).first { it.str("day") == "2026-11-13" }
                assertEquals(48L, again.long("actives")); assertEquals(141.24, again["mrr"]!!.jsonPrimitive.double)
                for (bad in listOf(obj("mrr" to -1), obj("actives" to "47"), obj("newCustomers" to Double.NaN), obj("activeTrials" to 2e9)))
                    assertFailsWith<IllegalArgumentException> { log.importPurchases(obj("app" to captions, "days" to listOf(JsonObject(obj("day" to "2026-11-14") + bad)))) }
                assertTrue(log.purchases(captions).none { it.str("day") == "2026-11-14" })
            }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `paywall and purchase people are stored with versions and never count as failures`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id"); val now = System.currentTimeMillis()
            fun version(v: String, users: Int, events: JsonObject) = obj("platform" to "ios", "version" to v, "firstSeen" to now - 9 * 86_400_000L, "lastSeen" to now, "users" to users, "weekUsers" to users, "events" to events)
            val pair = { n: Int, people: Int -> listOf(n, people) }
            log.importAnalytics(obj("app" to captions, "project" to 483956, "versions" to listOf(
                version("1.9", 518, obj("\$paywall" to pair(847, 458), "\$purchase" to pair(18, 18), "paywall_viewed" to pair(847, 458), "purchase_completed" to pair(18, 18), "export_failed" to pair(30, 25), "export_started" to pair(400, 300))),
                version("1.8", 235, obj("\$paywall" to pair(372, 205), "\$purchase" to pair(6, 6), "export_failed" to pair(5, 5), "export_started" to pair(300, 200)))),
                "days" to listOf(obj("day" to "2026-11-13", "platform" to "ios", "version" to "", "event" to "\$paywall", "count" to 26, "users" to 20))))
            val stored = log.versionStats(captions).first { it.str("version") == "1.9" }["events"]!!.jsonObject
            assertEquals(listOf(847L, 458L), stored["\$paywall"]!!.jsonArray.map { it.jsonPrimitive.long }); assertEquals(listOf(18L, 18L), stored["\$purchase"]!!.jsonArray.map { it.jsonPrimitive.long })
            assertEquals("\$paywall", log.usageDays(captions, "2026-11-01").single().str("event"))
            val health = Health.release(log.versionStats(captions), emptyList(), emptyList(), "ios", "1.9")!!
            assertEquals(listOf("export_failed"), health["failures"]!!.jsonArray.map { it.jsonObject.str("event") })
        }
    }

    @Test fun `family sharing ownership and corrected event kinds survive reimport`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val app = log.apps().first().long("id"); val now = System.currentTimeMillis()
            fun entry(kind: String, ownership: String = "") = obj("key" to "txn:shared:t1", "at" to now, "customer" to "family-member", "kind" to kind, "ownership" to ownership)
            fun load(e: JsonObject) = log.importCustomers(obj("app" to app, "project" to "projf6cc2c24", "events" to listOf(e)))
            load(entry("trial"))
            load(entry("family_share", "family_shared"))
            val event = log.customerEvents(app).single()
            assertEquals("family_share", event.str("kind"))
            assertEquals("family_shared", event.str("ownership"))
            assertEquals(0.0, event["usd"]!!.jsonPrimitive.double)
            load(entry("family_share"))
            assertEquals("family_shared", log.customerEvents(app).single().str("ownership"))
        }
    }

    @Test fun `customer events are keyed, validated and listed newest first`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            val now = System.currentTimeMillis()
            fun event(key: String, kind: String, at: Long, usd: Double = 0.0) = obj("key" to key, "kind" to kind, "at" to at, "customer" to "\$RCAnonymousID:abc", "product" to "Captions Bro Yearly", "period" to "year", "store" to "app_store", "country" to "us", "usd" to usd, "amount" to usd, "currency" to "usd")
            assertEquals(4, log.importCustomers(obj("app" to captions, "project" to "projf6cc2c24", "events" to listOf(
                event("txn:sub1:1", "trial", now - 3_000), event("txn:sub1:2", "conversion", now - 2_000, 19.99), event("cancel:sub1:1", "cancel", now - 1_000),
                event("cancel:sub2:1", "trial_cancel", now - 500),
                event("bad key!", "trial", now), event("txn:sub1:4", "trial", 0)))))
            // A kind the panel does not know fails the whole import, so the host sends it again after the panel learns it.
            assertFailsWith<IllegalArgumentException> { log.importCustomers(obj("app" to captions, "project" to "projf6cc2c24", "events" to listOf(event("txn:sub1:5", "trial", now), event("txn:sub1:3", "teleport", now)))) }
            // Re-importing the same key updates the event instead of adding another.
            log.importCustomers(obj("app" to captions, "project" to "projf6cc2c24", "events" to listOf(event("txn:sub1:2", "conversion", now - 2_000, 21.0))))
            val events = log.customerEvents(captions)
            assertEquals(listOf("trial_cancel", "cancel", "conversion", "trial"), events.map { it.str("kind") })
            val paid = events[2]
            assertEquals(21.0, paid["usd"]!!.jsonPrimitive.double); assertEquals("f6cc2c24", paid.str("project")); assertEquals("US", paid.str("country")); assertEquals("USD", paid.str("currency"))
            assertEquals("\$RCAnonymousID:abc", paid.str("customer"))
            assertFailsWith<IllegalArgumentException> { log.importCustomers(obj("app" to captions, "project" to "../x", "events" to emptyList<String>())) }
            assertFailsWith<NoSuchElementException> { log.importCustomers(obj("app" to 999, "project" to "proj1234ab", "events" to emptyList<String>())) }
        }
    }

    @Test fun `posthog usage is stored per version and per day`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            val now = System.currentTimeMillis(); val day = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(2).toString()
            fun version(platform: String, version: String, users: Int, events: Map<String, List<Int>> = emptyMap(), first: Long = now - 86_400_000) =
                obj("platform" to platform, "version" to version, "firstSeen" to first, "lastSeen" to now, "users" to users, "weekUsers" to users / 2, "events" to obj(*events.map { (k, v) -> k to v }.toTypedArray()))
            fun usage(platform: String, version: String, count: Int, date: String = day) = obj("day" to date, "platform" to platform, "version" to version, "event" to "export_failed", "count" to count, "users" to 2)
            db.setting("import_analytics_at", "1")
            val rows = log.importAnalytics(obj("app" to captions, "project" to 483956, "versions" to listOf(
                version("android", "0.1.15", 113, mapOf("export_failed" to listOf(22, 9), "export_started" to listOf(56, 40))),
                version("android", "", 287),
                version("watch", "1.0", 3),
                version("ios", "1.11", 150, mapOf("bad name!" to listOf(1, 1), "export_failed" to listOf(13, 5), "export_started" to listOf(-1, 2))),
                version("ios", "1.12", 4, first = 0)),
                "days" to listOf(usage("android", "0.1.15", 19), usage("ios", "1.11", 3), usage("watch", "1.0", 1), usage("all", "", 1),
                    obj("day" to day, "platform" to "all", "version" to "", "event" to "transcription_completed.seconds:p50", "count" to 2500, "users" to 9))))
            // Unknown platforms, invalid first-seen times and malformed events are left out. Platform "all" holds only timings of all platforms.
            assertEquals(6, rows)
            assertEquals(483956L, log.app(captions).long("posthogProject"))
            assertTrue(log.importTimes().long("analytics") > now - 60_000)
            // A later import updates days and versions in place.
            log.importAnalytics(obj("app" to captions, "project" to 483956, "versions" to listOf(version("android", "0.1.15", 120, first = now)), "days" to listOf(usage("android", "0.1.15", 20))))
            val a = log.analytics(captions)
            val versions = a["versions"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("platform") + " " + it.str("version") }
            assertEquals(setOf("android 0.1.15", "android ", "ios 1.11"), versions.keys)
            assertEquals(setOf("export_failed"), versions.getValue("ios 1.11")["events"]!!.jsonObject.keys)
            assertEquals(120L, versions.getValue("android 0.1.15").long("users"))
            assertEquals(now - 86_400_000, versions.getValue("android 0.1.15").long("firstSeen"), "first seen never moves later")
            assertEquals(listOf("[$captions,\"$day\",\"all\",\"\",\"transcription_completed.seconds:p50\",2500,9]", "[$captions,\"$day\",\"android\",\"0.1.15\",\"export_failed\",20,2]", "[$captions,\"$day\",\"ios\",\"1.11\",\"export_failed\",3,2]"), a["days"]!!.jsonArray.map { it.toString() }.sorted())
            assertFailsWith<IllegalArgumentException> { log.importAnalytics(obj("app" to captions, "project" to 0)) }
            assertFailsWith<IllegalArgumentException> { log.importAnalytics(obj("app" to captions, "project" to 1, "days" to listOf(usage("ios", "1.11", 1, "today")))) }
            assertFailsWith<IllegalArgumentException> { log.importAnalytics(obj("app" to captions, "project" to 1, "days" to listOf(usage("ios", "1.11", -4)))) }
            assertFailsWith<NoSuchElementException> { log.importAnalytics(obj("app" to 999, "project" to 1)) }
        }
    }

    @Test fun `active people replace their days and carry the paying customers`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            val today = java.time.LocalDate.now(java.time.ZoneOffset.UTC); val day = today.minusDays(1).toString(); val old = today.minusDays(5).toString()
            fun row(source: String, users: Int, customers: Int?, date: String = day, platform: String = "ios") = obj("day" to date, "platform" to platform, "source" to source, "users" to users, "customers" to customers)
            fun import(from: String, vararg rows: JsonObject) = log.importAudience(obj("app" to captions, "from" to from, "to" to today.toString(), "days" to rows.toList()))
            assertEquals(0L, log.audience(captions).long("updated"))
            assertEquals(2, import(old, row("unknown", 4, null, old), row("unknown", 30, 3)))
            // A source that became known later moves people; days outside the import stay.
            assertEquals(2, import(day, row("ads", 10, 1), row("organic", 20, 2)))
            val stored = log.audience(captions)
            assertEquals(listOf("$old unknown 4 null", "$day ads 10 1", "$day organic 20 2"), stored["days"]!!.jsonArray.map { it.jsonObject }.map { "${it.str("day")} ${it.str("source")} ${it.long("users")} ${it["customers"]}" })
            assertTrue(stored.long("updated") > System.currentTimeMillis() - 60_000)
            for (bad in listOf(row("tiktok", 1, 0), row("ads", 1, 2), row("ads", -1, 0), row("ads", 1, 0, platform = "watch"), row("ads", 1, 0, date = old))) assertFailsWith<IllegalArgumentException> { import(day, bad) }
            assertFailsWith<IllegalArgumentException> { log.importAudience(obj("app" to captions, "from" to old, "to" to today.toString())) }
            assertEquals(3, log.audience(captions)["days"]!!.jsonArray.size, "a refused import changes nothing")
            assertFailsWith<NoSuchElementException> { log.importAudience(obj("app" to 999, "from" to day, "to" to day, "days" to emptyList<JsonObject>())) }
            // The install cohort of a day: without installs they are not known, a missing part is 0, and no part can be larger than the installs.
            assertTrue(log.audience(captions)["days"]!!.jsonArray.all { it.jsonObject["installs"] == JsonNull })
            fun cohort(installs: Int, d7: Int) = JsonObject(row("ads", 0, 0) + mapOf("installs" to JsonPrimitive(installs), "activated" to JsonPrimitive(2), "d1" to JsonPrimitive(3), "d7" to JsonPrimitive(d7)))
            assertEquals(1, import(day, cohort(5, 1)))
            assertEquals("5 2 3 1 0", log.audience(captions)["days"]!!.jsonArray.last().jsonObject.let { r -> listOf("installs", "activated", "d1", "d7", "d30").joinToString(" ") { r.long(it).toString() } })
            assertFailsWith<IllegalArgumentException> { import(day, cohort(5, 6)) }
        }
    }

    @Test fun `subscription payments leave out trials, refunds, one-time purchases and family sharing`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id"); val now = System.currentTimeMillis()
            fun event(key: String, kind: String, at: Long, usd: Double, customer: String = "anna") = obj("key" to key, "kind" to kind, "at" to at, "customer" to customer, "usd" to usd, "amount" to usd, "currency" to "USD")
            log.importCustomers(obj("app" to captions, "project" to "f6cc2c24", "events" to listOf(event("1", "trial", now - 9000, 0.0), event("2", "conversion", now - 5000, 9.99), event("3", "renewal", now - 1000, 9.99), event("4", "refund", now - 4000, 5.0, "ben"),
                event("5", "purchase", now - 20000, 4.99), JsonObject(event("6", "new", now - 8000, 9.99, "cara") + obj("ownership" to "family_shared")))))
            assertEquals(obj(captions.toString() to obj("anna" to listOf(now - 5000, now - 1000))), log.subscriptionPayments())
        }
    }

    @Test fun `sentry projects are linked per app and crash-free releases and issues are stored`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val captions = log.app(log.apps().first { it.str("name") == "Captions Bro" }.long("id"))
            val id = captions.long("id"); val now = System.currentTimeMillis()
            assertEquals(listOf("captions-bro", "captions-bro-android"), captions["sentryProjects"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertEquals(listOf("todo-ios", "todo-android"), log.storeIds().first { it.str("slug") == "checklist-routines" }["sentry"]!!.jsonArray.map { it.jsonPrimitive.content })
            // The Edit dialog changes them; slugs are checked.
            log.update(id, JsonObject(captions + ("sentryProjects" to JsonArray(listOf(JsonPrimitive("Captions-Bro"), JsonPrimitive("captions-bro-android"))))))
            assertEquals("captions-bro,captions-bro-android", db.rows("SELECT sentry FROM apps WHERE id=?", id).single().str("sentry"))
            assertFailsWith<IllegalArgumentException> { log.update(id, JsonObject(captions + ("sentryProjects" to JsonArray(listOf(JsonPrimitive("../x")))))) }
            fun release(version: String, users: Int, crashFree: Double) = obj("platform" to "android", "version" to version, "release" to "com.smashyapps.captionsbro@$version+1", "sessions" to users * 4, "users" to users,
                "crashFreeUsers" to crashFree, "crashFreeSessions" to 0.9, "newIssues" to 6, "url" to "https://nineva-studios.sentry.io/issues/?project=1&query=firstRelease%3A%22x%22")
            fun issue(issue: String, first: Long, extra: Map<String, Any> = emptyMap()) = JsonObject(obj("id" to issue, "shortId" to "CAPTIONS-BRO-ANDROID-D", "platform" to "android", "title" to "SIGSEGV: Segfault", "culprit" to "", "level" to "fatal", "unhandled" to true,
                "status" to "unresolved", "substatus" to "ongoing", "firstSeen" to first, "lastSeen" to now, "events" to 65, "users" to 17, "version" to "0.1.15", "url" to "https://nineva-studios.sentry.io/issues/7812421530/") + extra.mapValues { element(it.value) })
            db.setting("import_sentry_at", "1")
            assertEquals(3, log.importSentry(obj("app" to id, "releases" to listOf(release("0.1.17", 124, 0.9274), release("bad version!", 1, 1.0)),
                "issues" to listOf(issue("7812421530", now - 86_400_000), issue("12", now - 3_600_000, mapOf("level" to "noise")), issue("x1", now), issue("13", now - 7_200_000, mapOf("url" to "https://evil.example/x", "version" to ""))))))
            assertTrue(log.importTimes().long("sentry") > now - 60_000)
            // Later imports update in place and keep a known first version.
            log.importSentry(obj("app" to id, "releases" to listOf(release("0.1.17", 130, 0.93)), "issues" to listOf(issue("7812421530", now - 86_400_000, mapOf("users" to 20, "version" to "")))))
            val a = log.analytics(id)
            val crash = a["crashFree"]!!.jsonArray.single().jsonObject
            assertEquals(130L, crash.long("users")); assertEquals(0.93, crash["crashFreeUsers"]!!.jsonPrimitive.double); assertEquals(6L, crash.long("newIssues"))
            val issues = a["issues"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("id") }
            assertEquals(setOf("7812421530", "13"), issues.keys)
            assertEquals(20L, issues.getValue("7812421530").long("users")); assertEquals("0.1.15", issues.getValue("7812421530").str("version")); assertEquals(1L, issues.getValue("7812421530").long("unhandled"))
            assertEquals("", issues.getValue("13").str("url"))
            assertFailsWith<NoSuchElementException> { log.importSentry(obj("app" to 999)) }
        }
    }

    @Test fun `customer portraits are stored per customer, trimmed for the list and replaced by later imports`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val id = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            val now = System.currentTimeMillis()
            val a = "\$RCAnonymousID:aaa"; val b = "\$RCAnonymousID:bbb"
            fun person(id: String, status: String, spent: Any, rc: JsonObject? = obj("country" to "US", "attributes" to obj("\$mediaSource" to "Apple Search Ads")), posthog: JsonObject? = null) =
                obj("id" to id, "status" to status, "spent" to spent, "revenuecat" to rc, "posthog" to posthog, "sentry" to obj("issues" to listOf(obj("id" to "7812421530", "events" to 3)), "days" to listOf(listOf("2026-11-10", "7812421530", 3))))
            val activity = obj("events" to 120, "daily" to listOf(listOf("2026-11-10", 120, 3)), "top" to listOf(listOf("export_started", 9, now)), "recent" to listOf(listOf(now, "export_started", "s1", "1.11", "Export", obj())), "properties" to obj("is_pro" to "true", "asa_attributed" to "true", "\$os" to "iOS", "\$geoip_country_code" to "PL"),
                "sessionUsage" to obj("totalMs" to 180_000, "count" to 2, "longestMs" to 120_000), "sessionDurations" to obj("s1" to 120_000))
            db.setting("import_portraits_at", "1")
            assertEquals(2, log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "links" to obj("posthog" to 483956, "posthogMatched" to 1, "sentry" to 2, "sentryMatched" to 2, "secret" to 5), "all" to listOf(a, b),
                "customers" to listOf(person(a, "active", 19.99, posthog = activity), person(b, "trialing", 0), person("bad id!", "active", 1), person("\$RCAnonymousID:ccc", "teleporting", 1), person("\$RCAnonymousID:ddd", "active", -3)))))
            assertTrue(log.importTimes().long("portraits") > now - 60_000)
            val list = log.customers(id)
            assertEquals(listOf(a, b), list["customers"]!!.jsonArray.map { it.jsonObject.str("id") }, "biggest spenders first")
            assertEquals(setOf("posthog", "posthogMatched", "sentry", "sentryMatched", "project"), list["links"]!!.jsonObject.keys)
            assertEquals("f6cc2c24", list["links"]!!.jsonObject.str("project"))
            val first = list["customers"]!!.jsonArray.first().jsonObject
            // The list leaves out the event trail, person properties, top events and daily errors.
            assertEquals(setOf("events", "daily", "properties"), first["posthog"]!!.jsonObject.keys); assertEquals(setOf("issues"), first["sentry"]!!.jsonObject.keys)
            assertEquals(setOf("asa_attributed", "\$os", "\$geoip_country_code"), first["posthog"]!!.jsonObject["properties"]!!.jsonObject.keys, "only attribution properties, the OS fallback and the IP country")
            assertEquals("Apple Search Ads", first["revenuecat"]!!.jsonObject["attributes"]!!.jsonObject.str("\$mediaSource"))
            assertEquals(JsonNull, list["customers"]!!.jsonArray[1].jsonObject["posthog"])
            log.importCustomers(obj("app" to id, "project" to "projf6cc2c24", "events" to listOf(obj("key" to "txn:s:1", "kind" to "new", "at" to now - 1_000, "customer" to a, "usd" to 19.99))))
            val used = log.customerUsage(id).single()
            assertEquals(listOf(a, "2", "180000"), listOf(used.str("customer"), used.str("timed"), used.str("totalMs")), "only customers with billing events")
            assertEquals(1, log.customerUsage(null).size); assertEquals(0, log.customerUsage(id + 1).size)
            assertEquals(listOf(obj("appId" to id, "customer" to a, "source" to "Apple Search Ads", "ads" to true)), log.customerSources(id), "only customers with billing events")
            assertEquals(1, log.customerSources(null).size); assertEquals(0, log.customerSources(id + 1).size)
            val named = obj("country" to "US", "attributes" to obj("\$mediaSource" to "Apple Search Ads", "\$campaign" to "US", "\$keyword" to "captions", "\$email" to "x@example.com"))
            for ((rc, expected) in listOf(named to obj("appId" to id, "customer" to a, "source" to "Apple Search Ads", "ads" to true, "campaign" to "US", "keyword" to "captions"),
                obj("attributes" to obj("\$mediaSource" to "Organic")) to obj("appId" to id, "customer" to a, "source" to "Organic", "ads" to false), obj("attributes" to obj()) to null)) {
                log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to listOf(a, b), "customers" to listOf(person(a, "active", 19.99, rc = rc, posthog = obj("events" to 1, "properties" to obj())))))
                assertEquals(listOfNotNull(expected), log.customerSources(id))
            }
            // The app's own Apple Ads lookup counts when RevenueCat has no media source.
            log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to listOf(a, b), "customers" to listOf(person(a, "active", 19.99, rc = obj("country" to "US"), posthog = activity))))
            assertEquals("true", log.customerSources(id).single().str("ads"))
            val one = log.customer(id, a)
            assertEquals(activity, one["customer"]!!.jsonObject["posthog"])
            assertEquals(listOf("new"), one["events"]!!.jsonArray.map { it.jsonObject.str("kind") })
            val free = "free-user"
            assertEquals(1, log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to listOf(a, b, free),
                "links" to obj("discovered" to 4, "pending" to 1), "customers" to listOf(person(free, "free", 0, rc = obj("subscriptions" to emptyList<String>(), "purchases" to emptyList<String>()), posthog = activity)))))
            val freeData = log.customer(id, free)
            assertEquals("free", freeData["customer"]!!.jsonObject.str("status"))
            assertEquals(0, freeData["events"]!!.jsonArray.size)
            assertEquals(4, log.customers(id)["links"]!!.jsonObject.long("discovered"))
            assertEquals(1, log.customers(id)["links"]!!.jsonObject.long("pending"))
            assertEquals("free user, no trial or purchase", Portrait.state(freeData["customer"]!!.jsonObject))
            log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "links" to obj("pending" to 0),
                "customers" to listOf(obj("id" to a, "status" to "active", "spent" to 20))))
            val patched = log.customer(id, a)
            assertEquals(120, patched["customer"]!!.jsonObject["posthog"]!!.jsonObject.long("events"), "billing-only imports preserve activity")
            assertEquals(3, patched["customer"]!!.jsonObject["sentry"]!!.jsonObject["issues"]!!.jsonArray[0].jsonObject.long("events"))
            assertEquals(483956, patched["links"]!!.jsonObject.long("posthog"), "backfill progress preserves integration links")
            assertEquals(0, patched["links"]!!.jsonObject.long("pending"))
            // A later import without RevenueCat details keeps them, replaces activity, and drops customers no longer listed.
            log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to listOf(a), "customers" to listOf(person(a, "expired", 19.99, rc = null))))
            val after = log.customers(id)["customers"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf(a), after.map { it.str("id") }); assertEquals("expired", after.single().str("status"))
            assertEquals("US", after.single()["revenuecat"]!!.jsonObject.str("country")); assertEquals(JsonNull, after.single()["posthog"])
            assertFailsWith<NoSuchElementException> { log.customer(id, b) }
            assertFailsWith<IllegalArgumentException> { log.importPortraits(obj("app" to id, "project" to "../x")) }
            assertFailsWith<IllegalArgumentException> { log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "customers" to listOf(person(a, "active", 1, rc = obj("x" to "y".repeat(100_001)))))) }
            assertFailsWith<NoSuchElementException> { log.importPortraits(obj("app" to 999, "project" to "projf6cc2c24")) }
            assertFailsWith<IllegalArgumentException> { log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to "bad directory")) }
            assertFailsWith<IllegalArgumentException> { log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to listOf("bad id!"))) }
            // An app can have more than 5,000 customers, but not an unlimited number.
            assertFailsWith<IllegalArgumentException> { log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to List(20_001) { "c$it" })) }
            assertEquals(1, log.customers(id)["customers"]!!.jsonArray.size, "an invalid directory must not delete customers")
            log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to emptyList<String>()))
            assertTrue(log.customers(id)["customers"]!!.jsonArray.isEmpty(), "an explicitly empty directory removes its old customers")
            assertEquals(0, log.importPortraits(obj("app" to id, "project" to "projf6cc2c24", "all" to List(20_000) { "c$it" })))
        }
    }

    @Test fun `customer activity distinguishes pending enrichment from a completed unmatched check`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val app = log.apps().first().long("id")
            fun import(extra: JsonObject = obj()) = log.importPortraits(obj("app" to app, "project" to "proj1234567", "customers" to listOf(JsonObject(obj("id" to "pending", "status" to "free", "spent" to 0) + extra))))
            fun customer() = log.customer(app, "pending")["customer"]!!.jsonObject
            import()
            assertEquals(0, customer().long("posthogChecked"))
            import(obj("posthog" to null))
            val checked = customer().long("posthogChecked")
            assertTrue(checked > 0); assertEquals(JsonNull, customer()["posthog"])
            import()
            assertEquals(checked, customer().long("posthogChecked"), "billing-only updates preserve the completed check")
            import(obj("posthog" to obj("events" to 1)))
            db.execute("ALTER TABLE app_customers DROP COLUMN posthog_checked")
            val migrated = AppLog(db, seedApps = true).customer(app, "pending")["customer"]!!.jsonObject
            assertTrue(migrated.long("posthogChecked") > 0, "existing imported activity is recognized during migration")
        }
    }

    @Test fun `direct downloads from an appcast are production releases with notes`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val screenshot = log.apps().first { it.str("name") == "Screenshot Bro" }
            assertEquals("https://screenshotbro.app/appcast.xml", screenshot.str("appcast"))
            assertEquals("https://screenshotbro.app/appcast.xml", log.storeIds().first { it.str("slug") == "screenshot-bro" }.str("appcast"))
            val id = screenshot.long("id")
            assertEquals(1, log.importReleases(obj("app" to id, "releases" to listOf(obj("key" to "direct:170", "platform" to "mac", "store" to "direct", "version" to "4.28", "build" to "170", "status" to "published", "at" to 1_794_236_256_000L, "url" to "https://screenshotbro.app/changelog", "notes" to "• Experiments upload")))))
            val e = log.releaseEvents(id, 10).single()
            assertEquals(1L, e.long("dated")); assertEquals(1_794_236_256_000L, e.long("at")); assertEquals("• Experiments upload", e.str("notes"))
            assertEquals("• Experiments upload", log.releases(id).single().str("notes"))
            assertFailsWith<IllegalArgumentException> { log.update(id, JsonObject(screenshot + ("appcast" to JsonPrimitive("http://insecure.example/appcast.xml")))) }
        }
    }

    @Test fun `store releases keep their history of status changes`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val captions = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
            assertTrue(log.storeIds().any { it.str("ascId") == "6770987720" && it.str("playPackage") == "com.smashyapps.captionsbro" })
            val jpeg = "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 1, 2))
            log.setIcon(obj("app" to captions, "icon" to jpeg)); assertEquals(jpeg, log.app(captions).str("icon")); assertTrue(log.app(captions).long("iconAt") > 0)
            assertFailsWith<IllegalArgumentException> { log.setIcon(obj("app" to captions, "icon" to "data:image/png;base64,AAAAAAAAAAAAAA==")) }
            assertFailsWith<IllegalArgumentException> { log.setIcon(obj("app" to captions, "icon" to "https://example.com/icon.png")) }
            fun version(status: String) = obj("key" to "asv:abc", "platform" to "ios", "store" to "app_store", "track" to "App Store", "version" to "1.12", "status" to status, "at" to 1_700_000_000_000L)
            val play = obj("key" to "play:production:27", "platform" to "android", "store" to "play", "track" to "production", "version" to "0.1.18", "build" to "27", "status" to "completed")
            assertEquals(2, log.importReleases(obj("app" to captions, "releases" to listOf(version("PREPARE_FOR_SUBMISSION"), play, obj("key" to "x", "platform" to "vision", "store" to "app_store", "status" to "A")))))
            assertEquals(0, log.importReleases(obj("app" to captions, "releases" to listOf(version("PREPARE_FOR_SUBMISSION"), play))))
            assertEquals(1, log.importReleases(obj("app" to captions, "releases" to listOf(version("WAITING_FOR_REVIEW")))))
            val events = log.releaseEvents(captions, 10)
            assertEquals(listOf("WAITING_FOR_REVIEW", "completed", "PREPARE_FOR_SUBMISSION"), events.map { it.str("status") })
            assertEquals(1_700_000_000_000L, events.last().long("at")); assertEquals(1L, events.last().long("dated"))
            assertEquals(0L, events.first { it.str("store") == "play" }.long("dated"))
            assertEquals("WAITING_FOR_REVIEW", log.releases(captions).first { it.str("store") == "app_store" }.str("status"))
            // A live version backfilled at its creation date moves to Apple's published release date.
            val mac = obj("key" to "asv:mac111", "platform" to "mac", "store" to "app_store", "version" to "1.11", "status" to "READY_FOR_DISTRIBUTION", "at" to 1_762_700_000_000L)
            log.importReleases(obj("app" to captions, "releases" to listOf(mac)))
            log.importReleases(obj("app" to captions, "releases" to listOf(JsonObject(mac + ("releasedAt" to JsonPrimitive(1_762_978_839_000L))))))
            assertEquals(1_762_978_839_000L, log.releaseEvents(captions, 20).single { it.str("version") == "1.11" }.long("at"))
            assertEquals(1L, events.first { it.str("store") == "play" }.long("baseline"))
            log.importReleases(obj("app" to captions, "releases" to listOf(JsonObject(play + ("approxAt" to JsonPrimitive(1_762_968_822_000L))))))
            val dated = log.releaseEvents(captions, 20).first { it.str("store") == "play" && it.str("version") == "0.1.18" }
            assertEquals(1_762_968_822_000L, dated.long("at")); assertEquals(2L, dated.long("dated")); assertEquals(0L, dated.long("baseline"))
            // `live` keeps only the events that put a version in front of users: the App Store version that waits for review is not one.
            val live = log.releaseEvents(captions, 20, live = true)
            assertEquals(setOf("completed", "READY_FOR_DISTRIBUTION"), live.map { it.str("status") }.toSet())
            assertTrue(log.releaseEvents(captions, 20).any { it.str("status") == "WAITING_FOR_REVIEW" })
            // A null limit returns all events.
            assertEquals(log.releaseEvents(captions, 2000).size, log.releaseEvents(captions, null).size); assertEquals(1, log.releaseEvents(captions, 1).size)
            log.importReleases(obj("app" to captions, "releases" to listOf(obj("key" to "play:production:28", "platform" to "android", "store" to "play", "track" to "production", "version" to "0.1.19", "build" to "28", "status" to "completed"))))
            assertEquals(0L, log.releaseEvents(captions, 10).first { it.str("version") == "0.1.19" }.long("baseline"))
        }
    }
}
