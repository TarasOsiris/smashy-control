package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.test.*

class AlertsTest {
    /** Records what would go to Telegram; nothing leaves the test. */
    /** The owner's Telegram: what the panel sent, and whether Telegram takes it. */
    private class Bot : BotControl, Notifier {
        val sent = mutableListOf<String>(); var down = false
        override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj(); override suspend fun backup() = byteArrayOf()
        override suspend fun send(text: String) { check(!down) { "Telegram unavailable" }; sent += text }
    }
    private class Fixture(val db: Store) {
        val log = AppLog(db, seedApps = true); val bot = Bot(); var now = System.currentTimeMillis()
        val alerts = Alerts(db, log, bot, "https://admin.test/", clock = { now })
        val app = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
        fun run() = runBlocking { alerts.run() }
        fun issue(id: String, firstSeen: Long, users: Int, title: String = "Crash $id", level: String = "error", unhandled: Boolean = true, substatus: String = "new") =
            log.importSentry(obj("app" to app, "issues" to listOf(obj("id" to id, "shortId" to "CB-$id", "platform" to "ios", "title" to title, "level" to level, "unhandled" to unhandled, "status" to "unresolved", "substatus" to substatus,
                "firstSeen" to firstSeen, "lastSeen" to now, "events" to users * 3, "users" to users, "version" to "1.12", "url" to "https://nineva-studios.sentry.io/issues/$id/"))))
        fun releases(vararg items: JsonObject) = log.importReleases(obj("app" to app, "releases" to items.toList()))
        fun refund(key: String, product: String) = log.importCustomers(obj("app" to app, "project" to "projf6cc2c24", "events" to listOf(
            obj("key" to key, "kind" to "refund", "customer" to "c-$key", "at" to now - 40 * DAY, "product" to product, "usd" to 24.99, "amount" to 24.99, "currency" to "USD", "country" to "US"))))
        /** 14 quiet days of export failures for 100 active people, and [today] people failing today. */
        fun usage(today: Int) {
            val day = LocalDate.parse(utcDay(now))
            log.importAnalytics(obj("app" to app, "project" to 1, "days" to (0..14).flatMap { back -> listOf(
                obj("day" to day.minusDays(back.toLong()).toString(), "platform" to "ios", "version" to "", "event" to "\$active", "count" to 100, "users" to 100),
                obj("day" to day.minusDays(back.toLong()).toString(), "platform" to "ios", "version" to "1.12", "event" to "export_failed", "count" to if (back == 0) today * 2 else 2, "users" to if (back == 0) today else 1)) }))
        }
    }
    private fun release(key: String, store: String, status: String, version: String, build: String = "", track: String = "", platform: String = "ios", at: Long = 0) =
        obj("key" to key, "platform" to platform, "store" to store, "track" to track, "version" to version, "build" to build, "status" to status, "at" to at, "url" to "https://appstoreconnect.apple.com/apps/1/distribution")

    @Test fun `a late import names the app when the others still arrive, and one that is not set up never alerts`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); db.setting("weekly_digest", "off"); f.run()
            db.setting("import_portraits_at", f.now.toString()); db.setting("import_portraits_at_${f.app}", (f.now - 4 * 3_600_000L).toString())
            db.setting("import_website_at", (f.now - 4 * 3_600_000L).toString())
            // ASO reports come once a week, so two days without one is normal.
            db.setting("import_aso_at", (f.now - 2 * 86_400_000L).toString())
            f.run()
            assertEquals(listOf("Smashy Control: Customer portraits for Captions Bro stopped arriving.", "Smashy Control: Website analytics stopped arriving."), f.bot.sent.filter { "Customer portraits" in it || "Website" in it || "Apple Ads" in it || "ASO" in it }.map { it.substringBefore(" The last import") })
        }
    }

    @Test fun `each late app alerts on its own, hides no other stop, and is back only when it arrives`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); db.setting("weekly_digest", "off"); f.run()
            val hour = 3_600_000L; val other = f.log.apps().first { it.long("id") != f.app }
            fun sent() = f.bot.sent.filter { "Customer portraits" in it }.map { it.substringBefore(" The last import").substringAfter("Smashy Control: ") }
            fun arrived(app: Long, ago: Long) = db.setting("import_portraits_at_$app", (f.now - ago).toString())
            db.setting("import_portraits_at", f.now.toString()); arrived(f.app, 5 * hour); arrived(other.long("id"), 4 * hour); f.run(); f.run()
            val late = listOf("Captions Bro", other.str("name")).map { "Customer portraits for $it stopped arriving." }
            assertEquals(late.toSet(), sent().toSet()); assertEquals(2, sent().size)
            // The whole import stops while one app is late already.
            db.setting("import_portraits_at", (f.now - 4 * hour).toString()); f.run()
            assertEquals("Customer portraits stopped arriving.", sent().last()); assertEquals(3, sent().size)
            // It arrives again for the other app only. The first app is dropped after two weeks: that is not a recovery.
            db.setting("import_portraits_at", f.now.toString()); arrived(other.long("id"), 0); arrived(f.app, 15 * DAY); f.run()
            assertEquals(5, sent().size); assertTrue(sent().none { "Captions Bro are arriving" in it })
        }
    }

    @Test fun `the first run only records, then each detector alerts once`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); val hour = 3_600_000L
            db.setting("weekly_digest", "off")
            // Already there when alerts start: none of these may ever alert.
            f.issue("100", f.now - hour, 12); f.refund("buy:old", "Old lifetime"); f.usage(1)
            f.releases(release("asv:1", "app_store", "WAITING_FOR_REVIEW", "1.12", at = f.now - DAY), release("build:1", "testflight", "VALID", "1.12", "170", "TestFlight", at = f.now - DAY),
                release("play:production:27", "play", "completed", "0.1.18", "27", "production", "android"))
            db.setting("import_commits_at", (f.now - 31 * 60_000).toString())
            f.run(); assertEquals(emptyList(), f.bot.sent); assertNotNull(db.setting("app_alerts_started"))
            f.run(); assertEquals(emptyList(), f.bot.sent)

            f.issue("200", f.now - hour, 9, "SIGSEGV: Segfault", level = "fatal"); f.issue("201", f.now - 20 * DAY, 3, "Export timed out", substatus = "regressed")
            f.issue("202", f.now - hour, 3); f.issue("203", f.now - hour, 8, "Slow frame", level = "warning", unhandled = false)
            f.releases(release("asv:1", "app_store", "READY_FOR_SALE", "1.12"), release("build:2", "testflight", "VALID", "1.12", "171", "TestFlight", at = f.now - hour),
                release("build:3", "testflight", "PROCESSING", "1.13", "172", "TestFlight", at = f.now - hour), release("asv:2", "app_store", "REJECTED", "1.13", at = f.now - 2 * hour),
                release("play:production:28", "play", "completed", "0.1.19", "28", "production", "android"), release("play:beta:29", "play", "completed", "0.1.20", "29", "beta", "android"))
            f.usage(30); f.refund("buy:new", "Lifetime")
            db.setting("import_releases_at", (f.now - 46 * 60_000).toString())
            f.run()
            val expected = listOf("New crash in Captions Bro: SIGSEGV: Segfault\niOS, first in 1.12 · 9 people, 27 events\nhttps://nineva-studios.sentry.io/issues/200/",
                "Captions Bro: Sentry issue came back (regressed): Export timed out", "Captions Bro: unusual day for export_failed. It hit 30 people, usually 1 (30.0% of active people, usually 1.0%); mostly iOS 1.12 (30).",
                "Captions Bro iOS 1.12 is live on the App Store.", "Captions Bro iOS 1.12 (171) is ready to test in TestFlight.", "Captions Bro iOS 1.13 was rejected by App Review.",
                "Captions Bro Android 0.1.19 (28) is live on Google Play, rollout complete.", "Smashy Control: Store releases stopped arriving. The last import was 46 minutes ago",
                "Captions Bro: refund of Lifetime, \$24.99, US.\nhttps://admin.test/#apps?app=captions-bro")
            assertEquals(expected.size, f.bot.sent.size, f.bot.sent.joinToString("\n---\n"))
            for (text in expected) assertEquals(1, f.bot.sent.count { it.startsWith(text) }, text)
            assertTrue(f.bot.sent.none { "Crash 100" in it || "Old lifetime" in it || "Slow frame" in it || "Crash 202" in it || "commits" in it })
            f.run(); f.run(); assertEquals(expected.size, f.bot.sent.size)

            // Recovery: only an import whose stop was sent says it is back, once.
            db.setting("import_releases_at", f.now.toString()); db.setting("import_commits_at", f.now.toString())
            f.run(); f.run()
            assertEquals(expected.size + 1, f.bot.sent.size); assertEquals("Smashy Control: Store releases are arriving again, after 46 minutes.", f.bot.sent.last())
            // An issue that calms down and regresses again alerts again.
            f.issue("201", f.now - 20 * DAY, 3, "Export timed out", substatus = "ongoing"); f.run()
            f.issue("201", f.now - 20 * DAY, 3, "Export timed out", substatus = "regressed"); f.run(); f.run()
            assertEquals(expected.size + 2, f.bot.sent.size); assertTrue(f.bot.sent.last().startsWith("Captions Bro: Sentry issue came back (regressed)"))
        }
    }

    @Test fun `one- and two-star reviews alert once, happy ones never`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); db.setting("weekly_digest", "off"); val insights = Insights(db)
            fun review(id: String, rating: Int, vararg extra: Pair<String, Any?>) = insights.importReviews(obj("app" to f.app, "reviews" to listOf(obj("store" to "app_store", "id" to id, "at" to f.now - 3_600_000, "rating" to rating, *extra))))
            review("old-1", 1, "body" to "Was already here")
            f.run(); assertEquals(emptyList(), f.bot.sent)
            review("new-1", 1, "title" to "Export broke", "body" to "Crashes when I export a video", "territory" to "UKR"); review("new-5", 5, "body" to "Love it")
            f.run(); f.run()
            assertEquals(1, f.bot.sent.size, f.bot.sent.toString())
            assertContains(f.bot.sent[0], "Captions Bro: ★☆☆☆☆ review (App Store, 🇺🇦 Ukraine)\nExport broke\nCrashes when I export a video")
            assertContains(f.bot.sent[0], "#apps?app=captions-bro&tab=reviews")
        }
    }

    @Test fun `alerts the bot could not take wait for the next run`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); db.setting("weekly_digest", "off"); f.run()
            f.refund("buy:1", "Lifetime"); f.bot.down = true; f.run(); assertEquals(emptyList(), f.bot.sent)
            f.bot.down = false; f.run(); f.run(); assertEquals(1, f.bot.sent.size)
        }
    }

    @Test fun `switched off sends nothing and switching on does not replay`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); f.run()
            db.setting("app_alerts", "off"); db.setting("weekly_digest", "off")
            f.issue("300", f.now - 3_600_000, 9); f.refund("buy:1", "Lifetime"); db.setting("import_commits_at", (f.now - 31 * 60_000).toString())
            f.run(); assertEquals(emptyList(), f.bot.sent)
            // Recorded while off: turning alerts on sends only what happens next, and no "back" for a stop never sent.
            db.setting("app_alerts", "on"); db.setting("import_commits_at", f.now.toString()); f.run(); assertEquals(emptyList(), f.bot.sent)
            f.refund("buy:2", "Yearly"); f.run(); assertEquals(1, f.bot.sent.size); assertContains(f.bot.sent.single(), "refund of Yearly")
            // The digest stays off for the week it was off on Monday, even when turned on later that week.
            db.setting("app_alerts", "off")
            f.now = monday(2026, 11, 16, 9); f.run(); db.setting("weekly_digest", "on"); f.now += DAY; f.run(); assertEquals(1, f.bot.sent.size)
            f.now = monday(2026, 11, 23, 9); f.run(); assertTrue(f.bot.sent.size > 1)
        }
    }

    @Test fun `the weekly digest goes out once a week, per app, within Telegram's limit`() {
        Store(":memory:").use { db ->
            val f = Fixture(db); db.setting("app_alerts_started", "1"); db.setting("app_alerts", "off")
            fun ms(day: String, hour: Int = 12) = LocalDate.parse(day).atTime(hour, 0).toInstant(ZoneOffset.UTC).toEpochMilli()
            for (d in 9..15) db.execute("INSERT INTO app_purchases(app_id,day,currency,revenue,transactions,subscriptions,trials,refunds,incomplete,updated) VALUES(?,?,?,?,?,?,?,?,0,0)", f.app, "2026-11-%02d".format(d), "USD", 10.5, 3, 2, 5, if (d == 12) 1 else 0)
            for (d in 2..8) db.execute("INSERT INTO app_purchases(app_id,day,currency,revenue,transactions,subscriptions,trials,refunds,incomplete,updated) VALUES(?,?,?,?,?,?,?,?,0,0)", f.app, "2026-11-%02d".format(d), "USD", 8.0, 2, 1, 4, 0)
            for ((day, title) in listOf("2026-11-10" to "Fix export crash", "2026-11-11" to "Fix crash on rotate", "2026-11-12" to "Fix subtitles", "2026-11-13" to "Add karaoke captions", "2026-11-14" to "Add font picker", "2026-11-05" to "Add presets"))
                db.execute("INSERT INTO app_changes(app_id,day,at,title,source,testing) VALUES(?,?,?,?,'git','none')", f.app, day, ms(day), title)
            for (n in 1..12) db.execute("INSERT INTO app_issues(app_id,issue,platform,title,level,unhandled,first_seen,last_seen,events,users,version,url,updated) VALUES(?,?,?,?,?,1,?,?,?,?,?,?,0)",
                f.app, "${900 + n}", "ios", "Crash $n " + "x".repeat(290), "fatal", ms("2026-11-1${n % 6}"), ms("2026-11-15"), 50, 9 + n, "1.12", "https://nineva-studios.sentry.io/issues/${900 + n}/?project=4508&query=" + "q".repeat(60))
            fun event(key: String, store: String, status: String, version: String, at: Long, baseline: Int) {
                db.execute("INSERT INTO app_releases(app_id,key,platform,store,track,version,build,status,url,created,updated) VALUES(?,?,'ios',?,'',?,'',?,'',0,0)", f.app, key, store, version, status)
                db.execute("INSERT INTO app_release_events(release_id,at,status,first,dated,baseline) VALUES((SELECT id FROM app_releases WHERE key=?),?,?,1,1,?)", key, at, status, baseline)
            }
            event("asv:9", "app_store", "READY_FOR_SALE", "1.12", ms("2026-11-10"), 0); event("build:9", "testflight", "VALID", "1.13", ms("2026-11-14"), 0)
            event("asv:8", "app_store", "READY_FOR_SALE", "1.11", ms("2026-11-11"), 1)

            f.now = monday(2026, 11, 16, 7); f.run(); assertEquals(emptyList(), f.bot.sent)
            f.now = monday(2026, 11, 16, 9); f.run()
            val digest = f.bot.sent.toList()
            assertTrue(digest.size >= 2, "a digest over the limit is split"); assertTrue(digest.all { it.length <= Alerts.MAX_MESSAGE })
            assertTrue(digest.all { it.startsWith("Captions Bro") }, "apps with nothing to report send nothing")
            val text = digest.joinToString("\n")
            for (part in listOf("Captions Bro · week of 9–15 Nov (the week before in brackets)", "Revenue \$73.50 (\$56.00)\nNew paid", "New paid subscriptions 14 (7) · trials 35 (28) · refunds 1 (0)",
                "Changes 5 (1): Fix 3 · Feature 2", "Store releases 1 · TestFlight builds 1:", "• iOS 1.12 on the App Store, Tue 10 Nov", "New crashes and errors 12 (0):", "• and 2 more",
                "https://admin.test/#apps?app=captions-bro", "Captions Bro digest, continued")) assertContains(text, part)
            assertFalse("1.11" in text, "baseline releases are history")
            for (later in listOf(monday(2026, 11, 16, 10), monday(2026, 11, 17, 9), monday(2026, 11, 22, 23))) { f.now = later; f.run() }
            assertEquals(digest.size, f.bot.sent.size)
            f.now = monday(2026, 11, 23, 8); f.run()
            assertTrue(f.bot.sent.size > digest.size); assertTrue(f.bot.sent[digest.size].startsWith("Captions Bro · week of 16–22 Nov"))
            assertContains(f.bot.sent[digest.size], "Revenue \$0.00 (\$73.50)\n")
            assertEquals(listOf("Weekly digest · 6–12 Jan: no revenue, changes, releases or crashes in any app.\nhttps://admin.test/#apps"), f.alerts.weekly(LocalDate.of(2020, 1, 13)))
        }
    }

    @Test fun `long text splits at line breaks within the limit`() {
        val text = (1..300).joinToString("\n") { "line $it " + "y".repeat(40) }
        val parts = Alerts.chunks(text)
        assertTrue(parts.size > 1); assertTrue(parts.all { it.length <= Alerts.MAX_MESSAGE }); assertEquals(text, parts.joinToString("\n"))
        assertEquals(listOf("a".repeat(10), "a".repeat(5)), Alerts.chunks("a".repeat(15), 10))
    }

    @Test fun `monitoring settings save the alert switches separately`() = testApplication {
        val dir = Files.createTempDirectory("alert-settings")
        Store(":memory:").use { db ->
            val token0 = randomToken(); db.prepareSetup(token0); check(db.setup(token0, "owner", "owner password for test only"))
            val projects = object : ProjectControl {
                override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
                override suspend fun action(uuid: String, action: String) {}
                override suspend fun logs(uuid: String, container: String) = ""
            }
            val vault = Vault(ByteArray(32) { 5 }); val bot = Bot(); val f = Features(db, projects, bot, Backups(db, vault, dir), notifier = bot)
            application { adminModule(db, projects, bot, "https://admin.test", features = f, account = AccountSecurity(db, vault), vault = vault) }
            val token = db.newSession()
            suspend fun save(body: JsonObject) = client.post("/api/monitoring/settings") {
                header(HttpHeaders.Cookie, "admin_session=$token"); header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); header("X-CSRF-Token", digest("csrf:$token"))
                contentType(ContentType.Application.Json); setBody(body.toString())
            }
            suspend fun read() = Json.parseToJsonElement(client.get("/api/monitoring") { header(HttpHeaders.Cookie, "admin_session=$token") }.bodyAsText()).jsonObject
            assertEquals(listOf(true, true, true), listOf("alerts", "appAlerts", "weeklyDigest").map { read()[it]!!.jsonPrimitive.boolean })
            assertEquals(HttpStatusCode.OK, save(obj("appAlerts" to "off")).status)
            assertEquals(HttpStatusCode.OK, save(obj("weeklyDigest" to "off", "alerts" to "off")).status)
            assertEquals("off", db.setting("app_alerts")); assertEquals("off", db.setting("weekly_digest")); assertEquals("off", db.setting("monitor_alerts"))
            assertEquals(listOf(false, false, false), listOf("alerts", "appAlerts", "weeklyDigest").map { read()[it]!!.jsonPrimitive.boolean })
            assertEquals(HttpStatusCode.OK, save(obj("appAlerts" to "on")).status); assertEquals("on", db.setting("app_alerts")); assertEquals("off", db.setting("monitor_alerts"))
            assertEquals(HttpStatusCode.BadRequest, save(obj("appAlerts" to "maybe")).status)
            assertEquals(HttpStatusCode.BadRequest, save(obj("other" to "on")).status)
            assertEquals("on", db.setting("app_alerts"))
        }
        dir.toFile().deleteRecursively()
    }

    private fun monday(year: Int, month: Int, day: Int, hour: Int) = LocalDate.of(year, month, day).atTime(hour, 0).toInstant(ZoneOffset.UTC).toEpochMilli()
}
