package com.smashy.admin

import kotlinx.serialization.json.*
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.security.SecureRandom
import java.sql.DriverManager
import java.util.Base64
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

fun obj(vararg pairs: Pair<String, Any?>): JsonObject = buildJsonObject { pairs.forEach { (k,v) -> put(k, element(v)) } }
fun element(value: Any?): JsonElement = when(value) {
    null -> JsonNull
    is JsonElement -> value
    is Boolean -> JsonPrimitive(value)
    is Number -> JsonPrimitive(value)
    is Iterable<*> -> JsonArray(value.map(::element))
    else -> JsonPrimitive(value.toString())
}
fun JsonObject.str(key: String, default: String = ""): String = (get(key) as? JsonPrimitive)?.contentOrNull ?: default
fun JsonObject.long(key: String): Long = (get(key) as? JsonPrimitive)?.longOrNull ?: 0
fun randomToken(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })
fun digest(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
fun equal(a: String, b: String): Boolean = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

object Passwords {
    private const val iterations = 310000
    private fun derive(password: String, salt: ByteArray, count: Int): ByteArray {
        val spec = PBEKeySpec(password.toCharArray(), salt, count, 256)
        return try { SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded } finally { spec.clearPassword() }
    }
    fun hash(password: String): String {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val b64 = Base64.getEncoder()
        return "$iterations:${b64.encodeToString(salt)}:${b64.encodeToString(derive(password,salt,iterations))}"
    }
    fun verify(password: String, stored: String): Boolean = try {
        val parts = stored.split(':'); val b64 = Base64.getDecoder()
        MessageDigest.isEqual(derive(password,b64.decode(parts[1]),parts[0].toInt()), b64.decode(parts[2]))
    } catch (_: Exception) { false }
}

/** How long a sign-in lasts without a visit: 400 days, the longest that browsers keep a cookie. Each visit starts it again. */
internal const val SESSION_SECONDS = 400 * 86400
class Store(path: String) : AutoCloseable {
    private val db = run {
        if (path != ":memory:") Files.createDirectories(Path.of(path).toAbsolutePath().parent)
        DriverManager.getConnection("jdbc:sqlite:$path")
    }
    init { db.createStatement().use { s ->
        s.execute("PRAGMA journal_mode=WAL"); s.execute("PRAGMA busy_timeout=5000"); s.execute("PRAGMA foreign_keys=ON")
        s.execute("CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, password TEXT NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS project_meta (uuid TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', favorite INTEGER NOT NULL DEFAULT 0)")
        s.execute("CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL, outcome TEXT NOT NULL, request_id TEXT UNIQUE)")
        s.execute("CREATE TABLE IF NOT EXISTS login_attempts (at INTEGER NOT NULL)")
        // Members: invited accounts with a limited role. The owner stays the single row in owner.
        s.execute("CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, password TEXT NOT NULL DEFAULT '', role TEXT NOT NULL, created INTEGER NOT NULL, invite_hash TEXT, invite_expires INTEGER)")
        s.executeQuery("PRAGMA table_info(sessions)").use { r -> var found=false; while (r.next()) if (r.getString("name")=="member_id") found=true; if (!found) s.execute("ALTER TABLE sessions ADD COLUMN member_id INTEGER") }
        // Claude connections (OAuth for the MCP endpoint): registered clients, consent requests waiting for a signed-in account,
        // grants (one per connection, holding its single-use code until exchanged) and their hashed access and refresh tokens.
        s.execute("CREATE TABLE IF NOT EXISTS oauth_clients (id TEXT PRIMARY KEY, secret TEXT, name TEXT NOT NULL, redirects TEXT NOT NULL, created INTEGER NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS oauth_requests (hash TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE, redirect TEXT NOT NULL, state TEXT, challenge TEXT NOT NULL, scope TEXT NOT NULL, expires INTEGER NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS oauth_grants (id INTEGER PRIMARY KEY, client TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE, member_id INTEGER REFERENCES members(id) ON DELETE CASCADE, scope TEXT NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, code TEXT UNIQUE, code_expires INTEGER NOT NULL, exchanged INTEGER NOT NULL DEFAULT 0, challenge TEXT NOT NULL, redirect TEXT NOT NULL)")
        s.execute("CREATE TABLE IF NOT EXISTS oauth_tokens (hash TEXT PRIMARY KEY, grant_id INTEGER NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE, kind TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)")
        s.execute("CREATE INDEX IF NOT EXISTS oauth_tokens_by_grant ON oauth_tokens(grant_id)")
    } }
    @Synchronized internal fun execute(sql: String, vararg args: Any?): Int = db.prepareStatement(sql).use { q ->
        args.forEachIndexed { i,v -> q.setObject(i+1,v) }; q.executeUpdate()
    }
    @Synchronized internal fun rows(sql: String, vararg args: Any?): List<JsonObject> = db.prepareStatement(sql).use { q ->
        args.forEachIndexed { i,v -> q.setObject(i+1,v) }
        q.executeQuery().use { r -> buildList { while (r.next()) add(buildJsonObject {
            (1..r.metaData.columnCount).forEach { put(r.metaData.getColumnLabel(it),element(r.getObject(it))) }
        }) } }
    }
    @Synchronized fun owner(): String? = rows("SELECT name FROM owner WHERE id=1").firstOrNull()?.str("name")
    @Synchronized fun setting(key: String): String? = rows("SELECT value FROM settings WHERE key=?",key).firstOrNull()?.str("value")
    @Synchronized fun setting(key: String, value: String) { execute("INSERT OR REPLACE INTO settings VALUES(?,?)",key,value) }
    @Synchronized fun prepareSetup(token: String, now: Long = System.currentTimeMillis(), replace: Boolean = false) {
        if (owner() == null && (replace || setting("setup_hash") == null)) { setting("setup_hash",digest(token)); setting("setup_expires",(now+86400000).toString()) }
    }
    @Synchronized fun setup(token: String, name: String, password: String, now: Long = System.currentTimeMillis()): Boolean {
        if (owner() != null || now > (setting("setup_expires")?.toLongOrNull() ?: 0) || !equal(digest(token),setting("setup_hash").orEmpty())) return false
        require(name.matches(Regex("[A-Za-z0-9._@-]{3,80}"))) { "Use a username of 3–80 letters, numbers, dots, @, underscores or dashes." }
        require(password.length in 14..256) { "Use a password of at least 14 characters." }
        execute("INSERT INTO owner VALUES(1,?,?)",name,Passwords.hash(password))
        execute("DELETE FROM settings WHERE key IN ('setup_hash','setup_expires')")
        audit(name,"account","setup","completed")
        return true
    }
    @Synchronized fun passwordMatches(name: String, password: String): Boolean {
        val row = rows("SELECT name,password FROM owner WHERE id=1").firstOrNull() ?: return false
        val valid = Passwords.verify(password,row.str("password"))
        return valid && equal(name,row.str("name"))
    }
    @Synchronized fun newSession(now: Long = System.currentTimeMillis(), member: Long? = null): String {
        execute("DELETE FROM sessions WHERE expires<=?",now)
        val token = randomToken(); execute("INSERT INTO sessions(hash,expires,member_id) VALUES(?,?,?)",digest(token),now+SESSION_SECONDS*1000L,member)
        return token
    }
    /** Keep a valid session for another full period, at most once a day. True if it was renewed: only then does the cookie need it too. */
    @Synchronized fun renewSession(token: String, now: Long = System.currentTimeMillis()): Boolean {
        val user = sessionUser(token,now) ?: return false
        val expires = now+SESSION_SECONDS*1000L
        // Read before the update: an update waits for the host's imports, even when it changes nothing.
        if (user.long("expires") > expires-DAY) return false
        return execute("UPDATE sessions SET expires=? WHERE hash=?",expires,digest(token)) == 1
    }
    /** The signed-in account: the owner (member null) or a member that still exists. */
    @Synchronized fun sessionUser(token: String, now: Long = System.currentTimeMillis()): JsonObject? =
        if (token.length != 43) null else rows("SELECT s.member_id member, s.expires, m.name, m.role FROM sessions s LEFT JOIN members m ON m.id=s.member_id WHERE s.hash=? AND s.expires>? AND (s.member_id IS NULL OR m.id IS NOT NULL)",digest(token),now).firstOrNull()
    @Synchronized fun session(token: String, now: Long = System.currentTimeMillis()): Boolean = sessionUser(token,now) != null
    /** "apps": the app log only. "admin": everything except the owner's own password, two-factor and recovery key. */
    val memberRoles = setOf("apps","admin")
    private val memberName = Regex("[A-Za-z0-9._%+@-]{3,80}")
    /** Create or re-invite a member. A re-invite resets their password and signs them out. Returns the single-use invite token. */
    @Synchronized fun inviteMember(name: String, role: String, now: Long = System.currentTimeMillis()): String {
        require(name.matches(memberName)) { "Use an email-style username of 3–80 characters." }
        require(role in memberRoles) { "Unknown role: use apps or admin." }
        require(!equal(name,owner().orEmpty())) { "That is the owner account." }
        val token = randomToken()
        atomic {
            execute("INSERT INTO members(name,role,created) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET role=excluded.role",name,role,now)
            execute("UPDATE members SET password='', invite_hash=?, invite_expires=? WHERE name=?",digest(token),now+86400000,name)
            execute("DELETE FROM sessions WHERE member_id=(SELECT id FROM members WHERE name=?)",name)
            execute("DELETE FROM oauth_grants WHERE member_id=(SELECT id FROM members WHERE name=?)",name)
        }
        audit(owner().orEmpty(),"member:$name","invite","created")
        return token
    }
    private fun validInvite(token: String, now: Long) = rows("SELECT id, name FROM members WHERE invite_hash=? AND invite_expires>?",digest(token),now).firstOrNull()
    /** The email of a valid, unused invite, so the invite page can show it as the username password managers save. */
    @Synchronized fun inviteName(token: String, now: Long = System.currentTimeMillis()): String? = validInvite(token,now)?.str("name")
    /** Accept an invite by choosing a password. Returns the member id, or null for an invalid or expired invite. */
    @Synchronized fun acceptInvite(token: String, password: String, now: Long = System.currentTimeMillis()): Long? {
        val row = validInvite(token,now) ?: return null
        require(password.length in 14..256) { "Use a password of at least 14 characters." }
        execute("UPDATE members SET password=?, invite_hash=NULL, invite_expires=NULL WHERE id=?",Passwords.hash(password),row.long("id"))
        audit(row.str("name"),"account","invite","accepted")
        return row.long("id")
    }
    @Synchronized fun memberLogin(name: String, password: String): Long? {
        val row = rows("SELECT id, name, password FROM members WHERE name=? AND password<>''",name).firstOrNull() ?: return null
        return if (Passwords.verify(password,row.str("password")) && equal(name,row.str("name"))) row.long("id") else null
    }
    @Synchronized fun removeMember(name: String): Boolean = atomic {
        execute("DELETE FROM sessions WHERE member_id=(SELECT id FROM members WHERE name=?)",name)
        (execute("DELETE FROM members WHERE name=?",name) == 1).also { if (it) audit(owner().orEmpty(),"member:$name","member","removed") }
    }
    /** Change a member's role. It applies to their next request, sessions and Claude connections included. */
    @Synchronized fun setMemberRole(name: String, role: String): Boolean {
        require(role in memberRoles) { "Unknown role: use apps or admin." }
        return (execute("UPDATE members SET role=? WHERE name=?",role,name) == 1).also { if (it) audit(owner().orEmpty(),"member:$name","role",role) }
    }
    @Synchronized fun members(): List<JsonObject> = rows("SELECT name, role, created, password<>'' active, invite_expires inviteExpires FROM members ORDER BY name")
    @Synchronized fun logout(token: String) { execute("DELETE FROM sessions WHERE hash=?",digest(token)) }
    @Synchronized fun changePassword(old: String, password: String): Boolean {
        if (!passwordMatches(owner().orEmpty(),old)) return false
        require(password.length in 14..256) { "Use a password of at least 14 characters." }
        execute("UPDATE owner SET password=? WHERE id=1",Passwords.hash(password)); execute("DELETE FROM sessions");execute("DELETE FROM oauth_grants")
        audit(owner().orEmpty(),"account","password-change","completed"); return true
    }
    /** Bound unauthenticated password work globally. Successful logins do not erase concurrent failures. */
    @Synchronized fun allowLogin(now: Long = System.currentTimeMillis()): Boolean {
        execute("DELETE FROM login_attempts WHERE at<?",now-900000)
        if (rows("SELECT COUNT(*) n FROM login_attempts").single().long("n") >= 10) return false
        execute("INSERT INTO login_attempts VALUES(?)",now); return true
    }
    @Synchronized fun loginRetryAfter(now: Long = System.currentTimeMillis()): Long {
        val attempts=rows("SELECT COUNT(*) n,MIN(at) first FROM login_attempts WHERE at>=?",now-900000).single()
        return if(attempts.long("n")<10)0 else ((attempts.long("first")+900000-now+999)/1000).coerceAtLeast(1)
    }
    @Synchronized fun meta(uuid: String): JsonObject = rows("SELECT display_name,note,favorite FROM project_meta WHERE uuid=?",uuid).firstOrNull() ?: obj("display_name" to "","note" to "","favorite" to 0)
    @Synchronized fun saveMeta(uuid: String, value: JsonObject) {
        val name = value.str("display_name").trim(); val note = value.str("note").trim()
        require(name.length <= 80 && note.length <= 2000) { "Project name or note is too long." }
        val favorite = if ((value["favorite"] as? JsonPrimitive)?.booleanOrNull == true) 1 else 0
        execute("INSERT OR REPLACE INTO project_meta VALUES(?,?,?,?)",uuid,name,note,favorite)
    }
    @Synchronized fun audit(actor: String, target: String, action: String, outcome: String) {
        execute("INSERT INTO audit(at,actor,target,action,outcome) VALUES(?,?,?,?,?)",System.currentTimeMillis(),actor,target,action,outcome)
    }
    @Synchronized fun beginAction(actor: String, target: String, action: String, requestId: String): Boolean {
        require(requestId.matches(Regex("[a-f0-9-]{36}"))) { "A valid request ID is required." }
        return execute("INSERT OR IGNORE INTO audit(at,actor,target,action,outcome,request_id) VALUES(?,?,?,?,?,?)",System.currentTimeMillis(),actor,target,action,"requested",requestId) == 1
    }
    @Synchronized fun finishAction(requestId: String, outcome: String) { execute("UPDATE audit SET outcome=? WHERE request_id=?",outcome,requestId) }
    @Synchronized fun audits(): List<JsonObject> = rows("SELECT id,at,actor,target,action,outcome FROM audit ORDER BY id DESC LIMIT 100")
    @Synchronized fun <T> atomic(block: () -> T): T {
        db.autoCommit=false
        try { val result=block();db.commit();return result } catch(e:Throwable){db.rollback();throw e} finally {db.autoCommit=true}
    }
    @Synchronized fun snapshot(target: Path) {
        require(!Files.exists(target));db.prepareStatement("VACUUM INTO ?").use {it.setString(1,target.toString());it.execute()}
    }
    @Synchronized override fun close() { db.close() }
}
