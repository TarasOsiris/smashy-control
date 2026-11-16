package com.smashy.admin

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.routing.*
import io.ktor.utils.io.readRemaining
import kotlinx.io.readByteArray
import kotlinx.serialization.json.*
import java.awt.Color
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import javax.imageio.IIOImage
import javax.imageio.ImageIO
import javax.imageio.ImageWriteParam
import kotlin.math.roundToInt

/**
 * Screenshots attached to commits in the app log, showing what a change looks like. Agents attach them with
 * `smashy-screenshots`: on the host through the panel CLI, elsewhere through `/agent/screens` with a screenshot token
 * ([ScreenTokens]). They are keyed by repository and commit, so they may arrive before the commit
 * is imported. Each image is re-encoded as a JPEG plus a thumbnail into files beside the database: they are left out
 * of the encrypted backups and deleted after [keepDays] days (the server prunes hourly; older ones are never shown).
 */
class ChangeScreens(private val db: Store, private val dir: Path, private val repos: () -> List<String>) {
    companion object {
        const val maxBytes = 16 * 1024 * 1024
        const val maxPerCommit = 8
        const val keepDays = 30L
        private const val maxPixels = 50_000_000L
        private const val fullEdge = 1600
        private const val thumbEdge = 360
        private val fileName = Regex("([a-f0-9]{32})(-t)?\\.jpg")
        private val sha = Regex("[a-f0-9]{40}")
    }

    init {
        System.setProperty("java.awt.headless", "true")
        db.execute("CREATE TABLE IF NOT EXISTS change_screens(id INTEGER PRIMARY KEY, repo TEXT NOT NULL, sha TEXT NOT NULL, n INTEGER NOT NULL, name TEXT NOT NULL UNIQUE, caption TEXT NOT NULL DEFAULT '', width INTEGER NOT NULL, height INTEGER NOT NULL, at INTEGER NOT NULL)")
        db.execute("CREATE INDEX IF NOT EXISTS change_screens_by_commit ON change_screens(sha)")
    }

    private fun full(name: String) = dir.resolve("$name.jpg")
    private fun thumb(name: String) = dir.resolve("$name-t.jpg")
    private fun deleteFiles(name: String) { Files.deleteIfExists(full(name)); Files.deleteIfExists(thumb(name)) }
    private fun cutoff(now: Long = System.currentTimeMillis()) = now - keepDays * 86_400_000

    /** The repository as an app links it, so screenshots match imported commits whatever the remote URL's case. */
    private fun linked(repo: String): String = repos().firstOrNull { it.equals(repo.trim(), ignoreCase = true) }
        ?: throw IllegalArgumentException("No app links ${repo.trim().ifEmpty { "this repository" }}. Add it to the app in Smashy Control first.")
    private fun commit(value: String): String = value.trim().lowercase().also { require(sha.matches(it)) { "Give the full 40-character commit SHA." } }

    /**
     * Attach one PNG or JPEG to a commit. With [replace], the commit's earlier screenshots are removed first, so
     * attaching again after a fix leaves only the new set. Returns the commit's screenshots and whether it is in the log yet.
     */
    fun attach(repoName: String, commitSha: String, caption: String, replace: Boolean, bytes: ByteArray, now: Long = System.currentTimeMillis()): JsonObject {
        val repo = linked(repoName); val commit = commit(commitSha)
        require(bytes.size <= maxBytes) { "Screenshots must be at most ${maxBytes / 1024 / 1024} MB." }
        val text = caption.trim().replace(Regex("\\s+"), " ").take(200)
        val large = scale(decode(bytes), fullEdge)
        val name = randomHex()
        Files.createDirectories(dir)
        val old = try {
            write(large, full(name), 0.85f); write(scale(large, thumbEdge), thumb(name), 0.8f)
            db.atomic {
                val previous = if (replace) db.rows("SELECT name FROM change_screens WHERE repo=? AND sha=?", repo, commit).map { it.str("name") } else emptyList()
                if (replace) db.execute("DELETE FROM change_screens WHERE repo=? AND sha=?", repo, commit)
                val count = db.rows("SELECT COUNT(*) n, COALESCE(MAX(n),0) last FROM change_screens WHERE repo=? AND sha=?", repo, commit).single()
                require(count.long("n") < maxPerCommit) { "A commit can have at most $maxPerCommit screenshots." }
                db.execute("INSERT INTO change_screens(repo,sha,n,name,caption,width,height,at) VALUES(?,?,?,?,?,?,?,?)", repo, commit, count.long("last") + 1, name, text, large.width, large.height, now)
                previous
            }
        } catch (e: Exception) { deleteFiles(name); throw e }
        old.forEach(::deleteFiles)
        prune(now)
        val imported = db.rows("SELECT 1 FROM app_changes WHERE repo=? AND sha=? LIMIT 1", repo, commit).isNotEmpty()
        return obj("repo" to repo, "sha" to commit, "screens" to list(repo, commit).size, "imported" to imported)
    }

    /** Remove every screenshot of a commit. */
    fun remove(repoName: String, commitSha: String): Int {
        val repo = linked(repoName); val commit = commit(commitSha)
        val names = db.rows("SELECT name FROM change_screens WHERE repo=? AND sha=?", repo, commit).map { it.str("name") }
        db.execute("DELETE FROM change_screens WHERE repo=? AND sha=?", repo, commit)
        names.forEach(::deleteFiles)
        return names.size
    }

    private fun shape(row: JsonObject) = obj("url" to "/api/screens/${row.str("name")}.jpg", "thumb" to "/api/screens/${row.str("name")}-t.jpg",
        "caption" to row.str("caption"), "width" to row.long("width"), "height" to row.long("height"))
    private fun list(repo: String, commit: String) = db.rows("SELECT name, caption, width, height FROM change_screens WHERE repo=? AND sha=? AND at>=? ORDER BY n", repo, commit, cutoff()).map(::shape)

    /** The changes with their commits' screenshots added as `screens`, for changes that have any. */
    fun addTo(changes: List<JsonObject>): List<JsonObject> {
        val shas = changes.map { it.str("sha") }.filter { sha.matches(it) }.distinct()
        if (shas.isEmpty()) return changes
        val found = shas.chunked(500).flatMap { chunk -> db.rows("SELECT repo, sha, name, caption, width, height FROM change_screens WHERE at>=? AND sha IN (${chunk.joinToString(",") { "?" }}) ORDER BY n", cutoff(), *chunk.toTypedArray()) }
            .groupBy({ "${it.str("repo").lowercase()}@${it.str("sha")}" }, ::shape)
        if (found.isEmpty()) return changes
        return changes.map { c -> found["${c.str("repo").lowercase()}@${c.str("sha")}"]?.let { JsonObject(c + ("screens" to JsonArray(it))) } ?: c }
    }

    /** A stored image by its published file name, or null when there is none. */
    fun file(name: String): Path? {
        val match = fileName.matchEntire(name) ?: return null
        if (db.rows("SELECT 1 FROM change_screens WHERE name=? AND at>=?", match.groupValues[1], cutoff()).isEmpty()) return null
        return dir.resolve(name).takeIf { Files.isRegularFile(it) }
    }

    /**
     * Drop screenshots older than [keepDays], rows whose image is gone (after a database restore) and files no row
     * names. Files younger than ten minutes are spared: an attach writes its files just before its row.
     */
    fun prune(now: Long = System.currentTimeMillis()) {
        val rows = db.rows("SELECT id, name, at FROM change_screens")
        val (gone, kept) = rows.partition { it.long("at") < cutoff(now) || !Files.isRegularFile(full(it.str("name"))) }
        gone.forEach { db.execute("DELETE FROM change_screens WHERE id=?", it.long("id")); deleteFiles(it.str("name")) }
        if (!Files.isDirectory(dir)) return
        val names = kept.map { it.str("name") }.toSet()
        Files.list(dir).use { it.toList() }.forEach { f ->
            val base = f.fileName.toString().removeSuffix(".jpg").removeSuffix("-t")
            if (base !in names && Files.getLastModifiedTime(f).toMillis() < now - 600_000) Files.deleteIfExists(f)
        }
    }

    private fun randomHex() = ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }

    private fun decode(bytes: ByteArray): BufferedImage {
        val input = ImageIO.createImageInputStream(ByteArrayInputStream(bytes)) ?: throw IllegalArgumentException("Could not read this image.")
        input.use {
            val reader = ImageIO.getImageReaders(input).asSequence().firstOrNull { it.formatName.lowercase() in setOf("png", "jpeg") }
                ?: throw IllegalArgumentException("Screenshots must be PNG or JPEG images.")
            try {
                reader.setInput(input, true, true)
                val w = reader.getWidth(0); val h = reader.getHeight(0)
                require(w >= 16 && h >= 16 && w.toLong() * h <= maxPixels) { "A ${w}×$h screenshot is not supported." }
                return reader.read(0)
            } catch (e: IllegalArgumentException) { throw e }
            catch (_: Exception) { throw IllegalArgumentException("Could not read this image.") }
            finally { reader.dispose() }
        }
    }

    /** Fit within [edge] pixels (never enlarging) on white, halving first so large reductions stay smooth. */
    private fun scale(source: BufferedImage, edge: Int): BufferedImage {
        val ratio = minOf(1.0, edge.toDouble() / maxOf(source.width, source.height))
        val w = maxOf(1, (source.width * ratio).roundToInt()); val h = maxOf(1, (source.height * ratio).roundToInt())
        var image = source
        while (image.width / 2 >= w && image.height / 2 >= h) image = draw(image, image.width / 2, image.height / 2)
        return draw(image, w, h)
    }

    private fun draw(source: BufferedImage, w: Int, h: Int): BufferedImage {
        val out = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB)
        val g = out.createGraphics()
        try {
            g.color = Color.WHITE; g.fillRect(0, 0, w, h)
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY)
            g.drawImage(source, 0, 0, w, h, null)
        } finally { g.dispose() }
        return out
    }

    private fun write(image: BufferedImage, target: Path, quality: Float) {
        val writer = ImageIO.getImageWritersByFormatName("jpeg").next()
        val temp = Files.createTempFile(dir, ".screen-", ".jpg")
        try {
            ImageIO.createImageOutputStream(temp.toFile()).use { out ->
                writer.output = out
                val param = writer.defaultWriteParam.apply { compressionMode = ImageWriteParam.MODE_EXPLICIT; compressionQuality = quality }
                writer.write(null, IIOImage(image, null, null), param)
            }
            Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE)
        } finally { writer.dispose(); Files.deleteIfExists(temp) }
    }
}

/**
 * One token per machine that attaches screenshots from outside the host, created and revoked with the panel CLI
 * (`--screens-token NAME`, `--screens-token-revoke NAME`). A token can only attach and remove commit screenshots;
 * it is stored as a hash, and creating one again for the same machine replaces the old one.
 */
class ScreenTokens(private val db: Store) {
    private val name = Regex("[A-Za-z0-9._-]{1,64}")

    init { db.execute("CREATE TABLE IF NOT EXISTS screen_tokens(name TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, used INTEGER)") }

    private fun hash(token: String) = digest("screens:$token")

    fun create(machine: String, now: Long = System.currentTimeMillis()): String {
        require(name.matches(machine)) { "Name the machine with letters, digits, dots, dashes or underscores." }
        val token = "sms_" + randomToken()
        db.execute("INSERT OR REPLACE INTO screen_tokens(name,hash,created,used) VALUES(?,?,?,NULL)", machine, hash(token), now)
        return token
    }

    fun revoke(machine: String): Boolean = db.execute("DELETE FROM screen_tokens WHERE name=?", machine) > 0

    fun list(): List<JsonObject> = db.rows("SELECT name, created, used FROM screen_tokens ORDER BY name")

    /** The machine a token belongs to, or null. */
    fun verify(token: String, now: Long = System.currentTimeMillis()): String? {
        if (!token.startsWith("sms_")) return null
        val machine = db.rows("SELECT name FROM screen_tokens WHERE hash=?", hash(token)).firstOrNull()?.str("name") ?: return null
        db.execute("UPDATE screen_tokens SET used=? WHERE name=?", now, machine)
        return machine
    }
}

/** Called by `smashy-screenshots` on other machines with a screenshot token, never the session cookie. */
internal val screenUploadPaths = setOf("/agent/screens", "/agent/screens/check")

/**
 * `GET /agent/screens/check` confirms a token; `POST /agent/screens?repo&sha&caption&replace=1` attaches the image in
 * the body; `DELETE /agent/screens?repo&sha` removes a commit's screenshots. Answers match the panel CLI's.
 */
fun Route.screenUploadRoutes(screens: ChangeScreens?, tokens: ScreenTokens, db: Store, repos: () -> List<String>) {
    fun ApplicationCall.machine(): String {
        val token = request.headers[HttpHeaders.Authorization]?.takeIf { it.startsWith("Bearer ", ignoreCase = true) }?.substring(7)?.trim().orEmpty()
        return tokens.verify(token) ?: throw ApiError(HttpStatusCode.Unauthorized, "The screenshot token was not accepted. Create a new one on the panel host.")
    }
    fun uploads() = screens ?: throw ApiError(HttpStatusCode.ServiceUnavailable, "This server does not store screenshots.")
    get("/agent/screens/check") { call.json(obj("machine" to call.machine(), "repos" to repos().size)) }
    post("/agent/screens") {
        val machine = call.machine(); val q = call.request.queryParameters
        val bytes = call.receiveChannel().readRemaining(ChangeScreens.maxBytes + 1L).readByteArray()
        val result = uploads().attach(q["repo"].orEmpty(), q["sha"].orEmpty(), q["caption"].orEmpty(), q["replace"] == "1", bytes)
        db.audit("screens:$machine", "${result.str("repo")}@${result.str("sha").take(7)}", "screenshot", "attached")
        call.json(result)
    }
    delete("/agent/screens") {
        val machine = call.machine(); val q = call.request.queryParameters
        val removed = uploads().remove(q["repo"].orEmpty(), q["sha"].orEmpty())
        db.audit("screens:$machine", "${q["repo"].orEmpty()}@${q["sha"].orEmpty().take(7)}", "screenshots", "removed")
        call.json(obj("removed" to removed))
    }
}
