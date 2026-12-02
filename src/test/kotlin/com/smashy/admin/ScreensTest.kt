package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.FileTime
import javax.imageio.ImageIO
import kotlin.test.*

class ScreensTest {
    private val repo = "TarasOsiris/caption-bro"
    private val sha = "a".repeat(40)

    private fun image(w: Int, h: Int, format: String = "png", type: Int = BufferedImage.TYPE_INT_ARGB): ByteArray =
        ByteArrayOutputStream().also { out -> ImageIO.write(BufferedImage(w, h, type).apply { createGraphics().apply { color = java.awt.Color.RED; fillRect(0, 0, w / 2, h) }.dispose() }, format, out) }.toByteArray()

    private fun <T> withScreens(block: (Store, AppLog, ChangeScreens, Path) -> T): T {
        val dir = Files.createTempDirectory("screens")
        try { Store(":memory:").use { db -> val log = AppLog(db, seedApps = true); return block(db, log, ChangeScreens(db, dir.resolve("screens"), log::repos), dir.resolve("screens")) } }
        finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `screenshots are re-encoded per commit, replaced on request and shown on the change`() = withScreens { _, log, screens, dir ->
        val first = screens.attach("tarasosiris/CAPTION-BRO", sha.uppercase(), "Paywall\n after  upgrade", true, image(1290, 2796))
        assertEquals(repo, first.str("repo")); assertEquals(1L, first.long("screens")); assertEquals(JsonPrimitive(false), first["imported"])
        screens.attach(repo, sha, "", false, image(2880, 1800, "jpg", BufferedImage.TYPE_INT_RGB))
        log.import(obj("repo" to repo, "commits" to listOf(obj("sha" to sha, "message" to "Paywall", "date" to "2026-11-13T09:30:00Z", "parents" to 1))))
        val shown = screens.addTo(log.changes(null, 10)).single()["screens"]!!.jsonArray.map { it.jsonObject }
        assertEquals(listOf("Paywall after upgrade", ""), shown.map { it.str("caption") })
        assertEquals(listOf(738L to 1600L, 1600L to 1000L), shown.map { it.long("width") to it.long("height") })
        val name = shown[0].str("url").removePrefix("/api/screens/")
        val full = ImageIO.read(screens.file(name)!!.toFile()); assertEquals(738, full.width)
        val thumb = ImageIO.read(screens.file(shown[0].str("thumb").removePrefix("/api/screens/"))!!.toFile()); assertEquals(360, thumb.height)
        assertEquals("jpeg", ImageIO.getImageReaders(ImageIO.createImageInputStream(screens.file(name)!!.toFile())).next().formatName.lowercase())

        val again = screens.attach(repo, sha, "Fixed paywall", true, image(400, 800))
        assertEquals(1L, again.long("screens")); assertEquals(JsonPrimitive(true), again["imported"])
        assertNull(screens.file(name)); assertEquals(2, Files.list(dir).use { it.count() })
        assertEquals(1, screens.remove(repo, sha)); assertEquals(0, Files.list(dir).use { it.count() })
        assertNull(screens.addTo(log.changes(null, 10)).single()["screens"])
    }

    @Test fun `only linked repositories, full commits and real PNG or JPEG images are accepted`() = withScreens { _, _, screens, dir ->
        assertFailsWith<IllegalArgumentException> { screens.attach("someone/else", sha, "", true, image(100, 100)) }.also { assertContains(it.message!!, "No app links someone/else") }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, "abc1234", "", true, image(100, 100)) }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", true, image(100, 100, "gif", BufferedImage.TYPE_INT_RGB)) }.also { assertContains(it.message!!, "PNG or JPEG") }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", true, "<svg onload=alert(1)>".toByteArray()) }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", true, image(100, 100).copyOf(60)) }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", true, image(8, 8)) }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", true, ByteArray(ChangeScreens.maxBytes + 1)) }
        repeat(ChangeScreens.maxPerCommit) { screens.attach(repo, sha, "", it == 0, image(100, 100)) }
        assertFailsWith<IllegalArgumentException> { screens.attach(repo, sha, "", false, image(100, 100)) }
        // The refused image leaves no files behind.
        assertEquals(ChangeScreens.maxPerCommit * 2L, Files.list(dir).use { it.count() })
        for (bad in listOf("../admin.db", "x.jpg", "${"b".repeat(32)}.jpg", "${"b".repeat(32)}.png")) assertNull(screens.file(bad), bad)
    }

    @Test fun `old screenshots, rows without images and stray files are pruned`() = withScreens { db, _, screens, dir ->
        val now = System.currentTimeMillis()
        screens.attach(repo, "b".repeat(40), "", true, image(100, 100), now = now - (ChangeScreens.keepDays + 1) * 86_400_000)
        // Past a month a screenshot is no longer shown, even before it is pruned.
        val expired = db.rows("SELECT name FROM change_screens WHERE sha=?", "b".repeat(40)).single().str("name")
        assertTrue(Files.exists(dir.resolve("$expired.jpg"))); assertNull(screens.file("$expired.jpg"))
        assertNull(screens.addTo(listOf(obj("repo" to repo, "sha" to "b".repeat(40)))).single()["screens"])
        screens.attach(repo, "c".repeat(40), "", true, image(100, 100))
        assertFalse(Files.exists(dir.resolve("$expired.jpg")))
        screens.attach(repo, "d".repeat(40), "", true, image(100, 100))
        val missing = db.rows("SELECT name FROM change_screens WHERE sha=?", "d".repeat(40)).single().str("name")
        Files.delete(dir.resolve("$missing.jpg"))
        val stray = Files.write(dir.resolve("${"e".repeat(32)}.jpg"), byteArrayOf(1)); val fresh = Files.write(dir.resolve("${"f".repeat(32)}.jpg"), byteArrayOf(1))
        Files.setLastModifiedTime(stray, FileTime.fromMillis(now - 3_600_000))
        screens.prune(now)
        assertEquals(listOf("c".repeat(40)), db.rows("SELECT sha FROM change_screens").map { it.str("sha") })
        assertFalse(Files.exists(stray)); assertTrue(Files.exists(fresh))
        assertEquals(3, Files.list(dir).use { it.count() })
    }

    @Test fun `signed-in owners and members see screenshots, cached privately`() = testApplication {
        val dir = Files.createTempDirectory("screens-http")
        try {
            Store(":memory:").use { db ->
                val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", "owner password for test only"))
                application { adminModule(db, MembersTestProjects(), MembersTestBot(), "https://admin.test", screensDir = dir) }
                val log = AppLog(db, seedApps = true); val screens = ChangeScreens(db, dir, log::repos)
                log.import(obj("repo" to repo, "commits" to listOf(obj("sha" to sha, "message" to "Paywall", "date" to "2026-11-13T09:30:00Z", "parents" to 1))))
                screens.attach(repo, sha, "Paywall", true, image(300, 600))
                val invite = db.inviteMember("partner@example.com", "apps"); val member = db.acceptInvite(invite, "partner password for tests")!!
                for (cookie in listOf("admin_session=${db.newSession()}", "admin_session=${db.newSession(member = member)}")) {
                    val changes = Json.parseToJsonElement(client.get("/api/changes") { header(HttpHeaders.Cookie, cookie) }.bodyAsText()).jsonObject["changes"]!!.jsonArray
                    val shot = changes.single().jsonObject["screens"]!!.jsonArray.single().jsonObject
                    for (path in listOf(shot.str("url"), shot.str("thumb"))) {
                        val response = client.get(path) { header(HttpHeaders.Cookie, cookie) }
                        assertEquals(HttpStatusCode.OK, response.status, path); assertEquals(ContentType.Image.JPEG, response.contentType())
                        assertEquals(listOf("private, max-age=31536000, immutable"), response.headers.getAll(HttpHeaders.CacheControl))
                        assertEquals(0xFF.toByte(), response.readRawBytes()[0])
                    }
                    val missing = client.get("/api/screens/${"0".repeat(32)}.jpg") { header(HttpHeaders.Cookie, cookie) }
                    assertEquals(HttpStatusCode.NotFound, missing.status); assertEquals(listOf("no-store"), missing.headers.getAll(HttpHeaders.CacheControl))
                }
                val anonymous = client.get(Json.parseToJsonElement(screens.addTo(log.changes(null, 1)).single()["screens"]!!.jsonArray[0].toString()).jsonObject.str("url"))
                assertEquals(HttpStatusCode.Unauthorized, anonymous.status); assertEquals(listOf("no-store"), anonymous.headers.getAll(HttpHeaders.CacheControl))
            }
        } finally { dir.toFile().deleteRecursively() }
    }

    @Test fun `other machines attach and remove screenshots with their own token, never a session`() = testApplication {
        val dir = Files.createTempDirectory("screens-agent")
        try {
            Store(":memory:").use { db ->
                val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", "owner password for test only"))
                application { adminModule(db, MembersTestProjects(), MembersTestBot(), "https://admin.test", screensDir = dir) }
                val log = AppLog(db, seedApps = true); val tokens = ScreenTokens(db)
                log.import(obj("repo" to repo, "commits" to listOf(obj("sha" to sha, "message" to "Paywall", "date" to "2026-11-13T09:30:00Z", "parents" to 1))))
                val stale = tokens.create("macbook-air"); val token = tokens.create("macbook-air")
                assertFailsWith<IllegalArgumentException> { tokens.create("bad name; rm") }
                suspend fun attach(bearer: String?, caption: String, replace: Boolean, bytes: ByteArray = image(300, 600)) = client.post("/agent/screens") {
                    url { parameters.append("repo", repo.uppercase()); parameters.append("sha", sha); parameters.append("caption", caption); if (replace) parameters.append("replace", "1") }
                    bearer?.let { header(HttpHeaders.Authorization, "Bearer $it") }; setBody(bytes)
                }

                val check = client.get("/agent/screens/check") { header(HttpHeaders.Authorization, "Bearer $token") }
                assertEquals(HttpStatusCode.OK, check.status); val checked = Json.parseToJsonElement(check.bodyAsText()).jsonObject
                assertEquals("macbook-air", checked.str("machine")); assertTrue(checked.long("repos") >= 1)
                // No Origin header, CSRF token or cookie: the token alone admits the request.
                val first = attach(token, "Paywall – новий", true)
                assertEquals(HttpStatusCode.OK, first.status, first.bodyAsText())
                val body = Json.parseToJsonElement(first.bodyAsText()).jsonObject
                assertEquals(repo, body.str("repo")); assertEquals(1L, body.long("screens")); assertEquals(JsonPrimitive(true), body["imported"])
                assertEquals(2L, Json.parseToJsonElement(attach(token, "", false).bodyAsText()).jsonObject.long("screens"))
                assertEquals(listOf("Paywall – новий", ""), ChangeScreens(db, dir, log::repos).addTo(log.changes(null, 1)).single()["screens"]!!.jsonArray.map { it.jsonObject.str("caption") })
                assertTrue(db.audits().any { it.str("actor") == "screens:macbook-air" && it.str("action") == "screenshot" })

                val owner = "admin_session=${db.newSession()}"
                for (refused in listOf(attach(null, "", true), attach(stale, "", true), attach("sms_" + "x".repeat(43), "", true),
                        client.post("/agent/screens?repo=$repo&sha=$sha") { header(HttpHeaders.Cookie, owner); header("Origin", "https://admin.test"); setBody(image(300, 600)) }))
                    assertEquals(HttpStatusCode.Unauthorized, refused.status)
                val gif = attach(token, "", true, image(100, 100, "gif", BufferedImage.TYPE_INT_RGB))
                assertEquals(HttpStatusCode.BadRequest, gif.status); assertContains(gif.bodyAsText(), "PNG or JPEG")
                val other = client.post("/agent/screens?repo=someone/else&sha=$sha") { header(HttpHeaders.Authorization, "Bearer $token"); setBody(image(100, 100)) }
                assertEquals(HttpStatusCode.BadRequest, other.status); assertContains(other.bodyAsText(), "No app links someone/else")

                val removed = client.delete("/agent/screens?repo=$repo&sha=$sha") { header(HttpHeaders.Authorization, "Bearer $token") }
                assertEquals(2L, Json.parseToJsonElement(removed.bodyAsText()).jsonObject.long("removed"))
                assertTrue(tokens.revoke("macbook-air")); assertFalse(tokens.revoke("macbook-air"))
                assertEquals(HttpStatusCode.Unauthorized, client.get("/agent/screens/check") { header(HttpHeaders.Authorization, "Bearer $token") }.status)
            }
        } finally { dir.toFile().deleteRecursively() }
    }
}

private class MembersTestProjects : ProjectControl {
    override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
    override suspend fun action(uuid: String, action: String) {}
    override suspend fun logs(uuid: String, container: String) = ""
}
private class MembersTestBot : BotControl {
    override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj()
    override suspend fun backup() = byteArrayOf()
}
