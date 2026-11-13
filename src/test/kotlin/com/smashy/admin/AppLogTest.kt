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
    private fun commit(sha: Char, message: String, date: String = "2026-11-13T09:30:00Z", parents: Int = 1, author: String = "TarasOsiris") =
        obj("sha" to sha.toString().repeat(40), "message" to message, "date" to date, "parents" to parents, "author" to author)

    @Test fun `apps created before icons existed gain the icon columns`() {
        val dir = Files.createTempDirectory("app-migrate"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db -> db.execute("CREATE TABLE apps(id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, platforms TEXT NOT NULL DEFAULT '', repos TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', app_store TEXT NOT NULL DEFAULT '', play_store TEXT NOT NULL DEFAULT '', asc_id TEXT NOT NULL DEFAULT '', play_package TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)") }
            Store(path).use { db -> val log = AppLog(db); assertEquals(5, log.apps().size); assertEquals("", log.apps().first().str("icon")) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `untouched imported changes take the current testing defaults once`() {
        val dir = Files.createTempDirectory("app-defaults"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db ->
                val log = AppLog(db); val id = log.apps().first().long("id")
                listOf("Add blog post: tournament results" to "", "Add blog post: second" to "checked").forEachIndexed { i, (title, note) ->
                    db.execute("INSERT INTO app_changes(app_id,at,title,source,sha,testing,note) VALUES(?,?,?,'git',?,'needs',?)", id, 1L, title, "${i}".repeat(40), note)
                }
                db.execute("DELETE FROM settings WHERE key='app_testing_defaults'")
            }
            Store(path).use { db -> assertEquals(mapOf("Add blog post: tournament results" to "none", "Add blog post: second" to "needs"), AppLog(db).changes(null, 10).associate { it.str("title") to it.str("testing") }) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `mobile apps are seeded once and stay deleted`() {
        val dir = Files.createTempDirectory("app-seed"); val path = dir.resolve("admin.db").toString()
        try {
            Store(path).use { db ->
                val log = AppLog(db)
                assertEquals(listOf("Captions Bro", "Checklist Routines", "Screenshot Bro", "Table Tennis Tracker", "Tennis Tracker"), log.apps().map { it.str("name") })
                assertContains(log.repos(), "TarasOsiris/captions-bro-android")
                log.delete(log.apps().first { it.str("name") == "Screenshot Bro" }.long("id"))
            }
            Store(path).use { db -> assertEquals(4, AppLog(db).apps().size) }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `apps and changes are validated and testing status is tracked`() {
        Store(":memory:").use { db ->
            val log = AppLog(db)
            val app = log.create(obj("name" to "Screenshot Bro", "platforms" to listOf("Windows"), "repos" to listOf("TarasOsiris/screenshot-bro-win")))
            assertEquals("screenshot-bro-2", app.str("slug"))
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "No platform", "platforms" to emptyList<String>())) }
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "Bad repo", "platforms" to listOf("Mac"), "repos" to listOf("not a repo"))) }
            assertFailsWith<IllegalArgumentException> { log.create(obj("name" to "Bad link", "platforms" to listOf("Mac"), "website" to "javascript:alert(1)")) }
            val id = app.long("id")
            assertEquals(1, log.import(obj("repo" to "TarasOsiris/screenshot-bro-win", "commits" to listOf(commit('a', "Batch export\n\nExports every frame")))))
            val change = log.changes(id, 10).single()
            assertEquals("needs", change.str("testing")); assertEquals("git", change.str("source")); assertEquals("windows", change.str("platforms"))
            assertFailsWith<IllegalArgumentException> { log.edit(change.long("id"), obj("testing" to "maybe")) }
            assertEquals("Batch export", log.edit(change.long("id"), obj("title" to "Rewritten")).str("title"))
            assertEquals(1L, log.app(id).long("needs"))
            val failed = log.edit(change.long("id"), obj("testing" to "failed", "note" to "Crashes on 4K frames"))
            assertEquals("Crashes on 4K frames", failed.str("note")); assertTrue(failed.long("testedAt") > 0)
            assertEquals(1L, log.app(id).long("failed")); assertEquals(0L, log.app(id).long("needs"))
            assertEquals(1, log.bulk(obj("ids" to listOf(change.long("id")), "testing" to "passed")))
            assertEquals("passed", log.change(change.long("id")).str("testing"))
            log.delete(id); assertFailsWith<NoSuchElementException> { log.change(change.long("id")) }
        }
    }

    @Test fun `commit import classifies, skips merges and never duplicates`() {
        Store(":memory:").use { db ->
            val log = AppLog(db)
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
            assertEquals("needs", feature.str("testing")); assertEquals("Words light up as they are spoken.", feature.str("details"))
            assertEquals("TarasOsiris", feature.str("author")); assertEquals("Someone", feature.str("coauthors"))
            db.execute("UPDATE app_changes SET author='', coauthors='' WHERE sha=?", "a".repeat(40)); log.import(batch)
            assertEquals("TarasOsiris", log.changes(captions, 100).first { it.str("sha") == "a".repeat(40) }.str("author"))
            assertEquals("https://github.com/TarasOsiris/caption-bro/commit/${"a".repeat(40)}", feature.str("url"))
            assertEquals("none", changes.getValue("docs: explain the export pipeline").str("testing"))
            assertEquals("none", changes.getValue("Website: refresh the hero").str("testing"))
            assertEquals("none", AppLog.classify("Add UI tests for onboarding")); assertEquals("needs", AppLog.classify("Fix crash when importing long videos"))
            for (t in listOf("Bump version to 1.12 (323)", "Add the update-carousel skill for Edits-style posts", "Add whisper to the en-US and Mac keyword fields", "Document Edits as the Mac design north star", "Add the shape, extract and replace screenshot scenes")) assertEquals("none", AppLog.classify(t), t)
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
            for (t in listOf("Make getting back to Projects work like a Mac app", "Revert \"Detach the outgoing player\"", "Keep the timeline smooth while scrubbing on a slow phone")) assertEquals("needs", AppLog.classify(t), t)
            log.remove(feature.long("id")); assertEquals(0, log.import(batch))
            assertFalse(log.changes(captions, 100).any { it.str("title") == "Add karaoke word highlighting" })
            assertEquals(0, log.import(obj("repo" to "TarasOsiris/unlinked", "commits" to listOf(commit('e', "Something")))))
        }
    }

    @Test fun `app log APIs require a session, origin and csrf`() = testApplication {
        val dir = Files.createTempDirectory("app-routes")
        Store(":memory:").use { db ->
            val token0 = randomToken(); db.prepareSetup(token0); check(db.setup(token0, "owner", "owner password for test only"))
            application { adminModule(db, object : ProjectControl {
                override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
                override suspend fun action(uuid: String, action: String) {}
                override suspend fun logs(uuid: String, container: String) = ""
            }, object : BotControl {
                override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj(); override suspend fun backup() = byteArrayOf(); override suspend fun operatorAlert(text: String) {}
            }, "https://admin.test") }
            assertEquals(HttpStatusCode.Unauthorized, client.get("/api/apps").status)
            assertEquals(HttpStatusCode.Unauthorized, client.get("/api/changes").status)
            val token = db.newSession(); val cookie = "admin_session=$token"
            AppLog(db).import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(commit('c', "Widget refresh"))))
            val id = AppLog(db).changes(1, 10).single().long("id")
            val body = obj("testing" to "passed", "note" to "Checked on iPhone").toString()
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
            val apps = Json.parseToJsonElement(client.get("/api/apps") { header(HttpHeaders.Cookie, cookie) }.bodyAsText()).jsonObject["apps"]!!.jsonArray
            assertEquals(0L, apps.first { it.jsonObject.long("id") == 1L }.jsonObject.long("needs"))
            assertContains(client.get("/api/changes?app=1") { header(HttpHeaders.Cookie, cookie) }.bodyAsText(), "Checked on iPhone")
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
            val log = AppLog(db)
            val captions = log.apps().first { it.str("name") == "Captions Bro" }
            assertEquals(listOf("ios", "mac", "android"), captions["platformKeys"]!!.jsonArray.map { it.jsonPrimitive.content })
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(commit('f', "Give the Mac timeline a travelling playhead").let { JsonObject(it + ("hints" to JsonArray(listOf(JsonPrimitive("apple"))))) })))
            assertEquals("mac", log.changes(captions.long("id"), 10).single().str("platforms"))
            val tagged = log.changes(captions.long("id"), 10).single().long("id")
            assertEquals("ios,mac", log.edit(tagged, obj("platforms" to listOf("mac", "ios"))).str("platforms"))
            assertFailsWith<IllegalArgumentException> { log.edit(tagged, obj("platforms" to listOf("windows"))) }
        }
    }

    @Test fun `store releases keep their history of status changes`() {
        Store(":memory:").use { db ->
            val log = AppLog(db)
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
            assertEquals(1L, events.first { it.str("store") == "play" }.long("baseline"))
            log.importReleases(obj("app" to captions, "releases" to listOf(obj("key" to "play:production:28", "platform" to "android", "store" to "play", "track" to "production", "version" to "0.1.19", "build" to "28", "status" to "completed"))))
            assertEquals(0L, log.releaseEvents(captions, 10).first { it.str("version") == "0.1.19" }.long("baseline"))
        }
    }
}
