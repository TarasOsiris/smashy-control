package com.smashy.admin

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*
import java.security.MessageDigest
import java.util.Base64

/** An OAuth error answered in the RFC 6749 shape: `{"error": ..., "error_description": ...}`. */
class OAuthError(val status: HttpStatusCode, val error: String, val description: String) : RuntimeException(description)

/** One approved Claude connection: whose account it acts as (owner when `member` is null) and what it may reach. */
data class Grant(val id: Long, val member: Long?, val scopes: Set<String>, val client: String)

/**
 * The OAuth 2.1 authorization server behind the MCP endpoint, so Claude (claude.ai, Desktop, mobile and Claude Code) can
 * connect as the owner or a member. Clients register themselves (RFC 7591) but may only receive codes at Claude's hosted
 * callback or a loopback address; every connection needs PKCE (S256) and the approval of someone signed in to the panel.
 * Codes and tokens are random and stored hashed. Refresh tokens rotate without an inactivity deadline.
 * Replaying a tracked token or an exchanged code ends the connection.
 */
class OAuth(private val db: Store, val origin: String) {
    companion object {
        /** What a connection may reach. Members only ever get `apps`, the app log they see in the panel. */
        val scopes = linkedMapOf(
            "apps" to "App log: changes, releases, revenue, customer events, usage, release health and crashes",
            "customers" to "Customer portraits: RevenueCat, PostHog and Sentry details and saved AI analyses",
            "infra" to "Coolify projects and logs, operations, monitoring and the table tennis bot",
            "actions" to "Act for you: request customer AI analyses, manage projects, reply to bot feedback and decide profile claims",
        )
        const val accessTtl = 3_600_000L
        private const val noExpiry = Long.MAX_VALUE
        private const val refreshReplayTtl = 30L * 86_400_000
        private const val codeTtl = 300_000L
        private const val requestTtl = 600_000L
        private const val maxClients = 200
        private val hosted = setOf("https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback")
        private val loopback = Regex("http://(localhost|127\\.0\\.0\\.1|\\[::1\\])(:[0-9]{1,5})?(/[A-Za-z0-9._~%/-]*)?")
        /** Codes go only to Claude's hosted apps or to this computer (Claude Code and other local clients), so approving a stranger's request leaks nothing. */
        fun redirectAllowed(uri: String) = uri in hosted || loopback.matches(uri)
        fun isLoopback(uri: String) = loopback.matches(uri)
        private fun withoutPort(uri: String) = uri.replaceFirst(Regex("^(http://(?:\\[::1\\]|[^/:\\[]+)):[0-9]{1,5}"), "$1")
        /** Exact match, except that loopback redirects match on any port (RFC 8252 7.3): Claude Code picks a new port each time. */
        fun sameRedirect(registered: String, presented: String) = registered == presented || (isLoopback(registered) && isLoopback(presented) && withoutPort(registered) == withoutPort(presented))
        fun challenge(verifier: String): String = Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        private val verifier = Regex("[A-Za-z0-9._~-]{43,128}")
        private fun encode(value: String) = value.encodeURLParameter()
    }

    init {
        // Preserve existing approvals that were still valid at startup.
        db.execute("UPDATE oauth_tokens SET expires=? WHERE kind='refresh' AND used=0 AND expires>? AND expires<?",
            noExpiry, System.currentTimeMillis(), noExpiry)
    }

    /** The MCP endpoint, the resource every token is issued for. */
    val resource = "$origin/mcp"

    fun resourceMetadata() = obj("resource" to resource, "authorization_servers" to listOf(origin), "scopes_supported" to scopes.keys.toList(),
        "bearer_methods_supported" to listOf("header"), "resource_name" to "Smashy Control")

    fun metadata() = obj(
        "issuer" to origin, "authorization_endpoint" to "$origin/oauth/authorize", "token_endpoint" to "$origin/oauth/token",
        "registration_endpoint" to "$origin/oauth/register", "revocation_endpoint" to "$origin/oauth/revoke",
        "response_types_supported" to listOf("code"), "grant_types_supported" to listOf("authorization_code", "refresh_token"),
        "code_challenge_methods_supported" to listOf("S256"), "token_endpoint_auth_methods_supported" to listOf("none", "client_secret_post", "client_secret_basic"),
        "revocation_endpoint_auth_methods_supported" to listOf("none", "client_secret_post", "client_secret_basic"),
        "scopes_supported" to scopes.keys.toList() + "offline_access", "authorization_response_iss_parameter_supported" to true,
    )

    private fun resourceMatches(value: String) = value.trimEnd('/').lowercase() in setOf(resource.lowercase(), origin.lowercase())
    private fun requested(scope: String?): List<String> = scope.orEmpty().split(' ').filter { it in scopes }.distinct().ifEmpty { scopes.keys.toList() }

    private fun cleanup(now: Long) {
        db.execute("DELETE FROM oauth_requests WHERE expires<?", now)
        db.execute("DELETE FROM oauth_tokens WHERE expires<?", now)
        db.execute("DELETE FROM oauth_grants WHERE exchanged=0 AND code_expires<?", now)
        db.execute("DELETE FROM oauth_grants WHERE exchanged=1 AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id=oauth_grants.id)")
        // Claude registers a client for every new connection; ones that never connected go after a day.
        db.execute("DELETE FROM oauth_clients WHERE created<? AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client=oauth_clients.id) AND NOT EXISTS (SELECT 1 FROM oauth_requests r WHERE r.client=oauth_clients.id)", now - 86_400_000)
    }

    /** Dynamic client registration (RFC 7591). */
    fun register(body: JsonObject, now: Long = System.currentTimeMillis()): JsonObject = db.atomic {
        cleanup(now)
        val redirects = (body["redirect_uris"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull } ?: emptyList()
        if (redirects.isEmpty() || redirects.size > 5) throw OAuthError(HttpStatusCode.BadRequest, "invalid_redirect_uri", "Register one to five redirect URIs.")
        redirects.firstOrNull { !redirectAllowed(it) }?.let { throw OAuthError(HttpStatusCode.BadRequest, "invalid_redirect_uri", "Only Claude's callback and loopback addresses are accepted, not $it.") }
        val grantTypes = (body["grant_types"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
        if (grantTypes != null && "authorization_code" !in grantTypes) throw OAuthError(HttpStatusCode.BadRequest, "invalid_client_metadata", "Only the authorization_code grant is supported.")
        val method = body.str("token_endpoint_auth_method", "client_secret_basic")
        if (method !in setOf("none", "client_secret_post", "client_secret_basic")) throw OAuthError(HttpStatusCode.BadRequest, "invalid_client_metadata", "Unsupported token_endpoint_auth_method.")
        if (db.rows("SELECT COUNT(*) n FROM oauth_clients").single().long("n") >= maxClients || db.rows("SELECT COUNT(*) n FROM oauth_clients WHERE created>?", now - 3_600_000).single().long("n") >= 30)
            throw OAuthError(HttpStatusCode.TooManyRequests, "temporarily_unavailable", "Too many client registrations. Try again later.")
        val name = body.str("client_name").replace(Regex("[\\p{Cntrl}]"), "").trim().take(80).ifEmpty { "MCP client" }
        val id = "mcp_" + randomToken()
        val secret = if (method == "none") null else "mcs_" + randomToken()
        db.execute("INSERT INTO oauth_clients(id,secret,name,redirects,created) VALUES(?,?,?,?,?)", id, secret?.let(::digest), name, JsonArray(redirects.map(::JsonPrimitive)).toString(), now)
        val registered = obj("client_id" to id, "client_id_issued_at" to now / 1000, "client_name" to name, "redirect_uris" to redirects, "grant_types" to listOf("authorization_code", "refresh_token"),
            "response_types" to listOf("code"), "token_endpoint_auth_method" to method)
        // Absent rather than null for public clients: client libraries validate these as optional strings.
        if (secret == null) registered else JsonObject(registered + mapOf("client_secret" to JsonPrimitive(secret), "client_secret_expires_at" to JsonPrimitive(0)))
    }

    private fun client(id: String): JsonObject? = if (id.length > 100) null else db.rows("SELECT id, secret, name, redirects FROM oauth_clients WHERE id=?", id).firstOrNull()
    private fun redirects(client: JsonObject) = Json.parseToJsonElement(client.str("redirects")).jsonArray.map { it.jsonPrimitive.content }

    private fun withParams(redirect: String, vararg params: Pair<String, String?>) =
        redirect + (if ('?' in redirect) "&" else "?") + params.filter { it.second != null }.joinToString("&") { (k, v) -> "$k=${encode(v!!)}" }

    /**
     * The authorization request. Returns where to send the browser: the consent screen in the panel, or back to the client
     * with an error once the client and redirect are known. An unknown client or redirect is answered here, never redirected.
     */
    fun authorize(p: Parameters, now: Long = System.currentTimeMillis()): String = db.atomic {
        cleanup(now)
        val client = client(p["client_id"].orEmpty()) ?: throw OAuthError(HttpStatusCode.BadRequest, "invalid_client", "This connection request comes from an unknown client. Start connecting again from Claude.")
        val registered = redirects(client)
        val redirect = p["redirect_uri"] ?: registered.singleOrNull() ?: throw OAuthError(HttpStatusCode.BadRequest, "invalid_request", "The connection request has no redirect address.")
        if (registered.none { sameRedirect(it, redirect) }) throw OAuthError(HttpStatusCode.BadRequest, "invalid_request", "The connection request's redirect address is not registered for this client.")
        val state = p["state"]
        fun fail(error: String, description: String) = withParams(redirect, "error" to error, "error_description" to description, "state" to state, "iss" to origin)
        if (p["response_type"] != "code") return@atomic fail("unsupported_response_type", "Only response_type=code is supported.")
        if (p["code_challenge"].orEmpty().length !in 43..128 || p["code_challenge_method"] != "S256") return@atomic fail("invalid_request", "PKCE with code_challenge_method=S256 is required.")
        if (state != null && state.length > 1000) return@atomic fail("invalid_request", "The state is too long.")
        p["resource"]?.let { if (!resourceMatches(it)) return@atomic fail("invalid_target", "Tokens here are only issued for $resource.") }
        val id = randomToken()
        db.execute("INSERT INTO oauth_requests(hash,client,redirect,state,challenge,scope,expires) VALUES(?,?,?,?,?,?,?)",
            digest(id), client.str("id"), redirect, state, p["code_challenge"]!!, requested(p["scope"]).joinToString(" "), now + requestTtl)
        "/#authorize=$id"
    }

    private fun request(id: String, now: Long): JsonObject =
        db.rows("SELECT r.hash, r.client, r.redirect, r.state, r.challenge, r.scope, r.expires, c.name FROM oauth_requests r JOIN oauth_clients c ON c.id=r.client WHERE r.hash=? AND r.expires>?", digest(id), now).firstOrNull()
            ?: throw NoSuchElementException("This connection request has expired or was already answered. Start connecting again from Claude.")
    /** The owner and admin members may grant every scope; app-log members only "apps". */
    private fun fullAccess(member: Long?) = member == null || db.rows("SELECT role FROM members WHERE id=?", member).firstOrNull()?.str("role") == "admin"
    private fun allowedFor(member: Long?, scope: String) = fullAccess(member).let { full -> scope.split(' ').filter { it in scopes && (full || it == "apps") } }

    /** What the consent screen shows: who asks, where the code goes, and what the signed-in account can grant. */
    fun pending(id: String, member: Long?, now: Long = System.currentTimeMillis()): JsonObject {
        val r = request(id, now); val redirect = r.str("redirect")
        val host = runCatching { java.net.URI(redirect).host }.getOrNull().orEmpty()
        return obj("client" to r.str("name"), "redirect" to redirect, "host" to host, "loopback" to isLoopback(redirect), "expires" to r.long("expires"),
            "scopes" to allowedFor(member, r.str("scope")).map { obj("id" to it, "description" to scopes[it]) })
    }

    /** Approve as the signed-in account: returns the client's redirect carrying a single-use code. */
    fun approve(id: String, member: Long?, chosen: List<String>, now: Long = System.currentTimeMillis()): String = db.atomic {
        val r = request(id, now)
        val scope = allowedFor(member, r.str("scope")).filter { it in chosen }
        require(scope.isNotEmpty()) { "Choose at least one thing Claude may read." }
        db.execute("DELETE FROM oauth_requests WHERE hash=?", r.str("hash"))
        val code = randomToken()
        db.execute("INSERT INTO oauth_grants(client,member_id,scope,created,code,code_expires,challenge,redirect) VALUES(?,?,?,?,?,?,?,?)",
            r.str("client"), member, scope.joinToString(" "), now, digest(code), now + codeTtl, r.str("challenge"), r.str("redirect"))
        withParams(r.str("redirect"), "code" to code, "state" to r.str("state").ifEmpty { null }, "iss" to origin)
    }

    fun deny(id: String, now: Long = System.currentTimeMillis()): String = db.atomic {
        val r = request(id, now)
        db.execute("DELETE FROM oauth_requests WHERE hash=?", r.str("hash"))
        withParams(r.str("redirect"), "error" to "access_denied", "error_description" to "The connection was declined.", "state" to r.str("state").ifEmpty { null }, "iss" to origin)
    }

    /** Client authentication at the token and revocation endpoints: public clients send only their ID; others their secret too. */
    private fun authenticate(p: Parameters, basic: Pair<String, String>?): JsonObject {
        val id = basic?.first ?: p["client_id"].orEmpty()
        val client = client(id) ?: throw OAuthError(HttpStatusCode.Unauthorized, "invalid_client", "Unknown client.")
        val stored = client.str("secret")
        if (stored.isNotEmpty() && !equal(digest(basic?.second ?: p["client_secret"].orEmpty()), stored)) throw OAuthError(HttpStatusCode.Unauthorized, "invalid_client", "Client authentication failed.")
        return client
    }

    private fun issue(grant: Long, scope: String, now: Long): JsonObject {
        val access = "sca_" + randomToken(); val refresh = "scr_" + randomToken()
        db.execute("INSERT INTO oauth_tokens(hash,grant_id,kind,expires) VALUES(?,?,?,?)", digest(access), grant, "access", now + accessTtl)
        db.execute("INSERT INTO oauth_tokens(hash,grant_id,kind,expires) VALUES(?,?,?,?)", digest(refresh), grant, "refresh", noExpiry)
        db.execute("UPDATE oauth_grants SET used=? WHERE id=?", now, grant)
        return obj("access_token" to access, "token_type" to "Bearer", "expires_in" to accessTtl / 1000, "refresh_token" to refresh, "scope" to scope)
    }

    /** The token endpoint: exchanges a code (with its PKCE verifier) or rotates a refresh token. */
    fun token(p: Parameters, basic: Pair<String, String>?, now: Long = System.currentTimeMillis()): JsonObject {
        // Ending a connection must survive the error that reports it, so it commits before the error is thrown.
        var ended: OAuthError? = null
        val issued = db.atomic { tokenIn(p, basic, now) { ended = it } }
        ended?.let { throw it }
        return issued!!
    }

    private fun tokenIn(p: Parameters, basic: Pair<String, String>?, now: Long, end: (OAuthError) -> Unit): JsonObject? {
        cleanup(now)
        val client = authenticate(p, basic)
        p["resource"]?.let { if (!resourceMatches(it)) throw OAuthError(HttpStatusCode.BadRequest, "invalid_target", "Tokens here are only issued for $resource.") }
        val invalid = { why: String -> OAuthError(HttpStatusCode.BadRequest, "invalid_grant", why) }
        return when (p["grant_type"]) {
            "authorization_code" -> {
                val g = db.rows("SELECT id, client, scope, code_expires, exchanged, challenge, redirect FROM oauth_grants WHERE code=?", digest(p["code"].orEmpty())).firstOrNull() ?: throw invalid("Unknown or expired code.")
                if (g.long("exchanged") == 1L) { db.execute("DELETE FROM oauth_grants WHERE id=?", g.long("id")); end(invalid("This code was already used; the connection was ended.")); return null }
                if (g.str("client") != client.str("id")) throw invalid("This code was issued to another client.")
                if (g.long("code_expires") < now) throw invalid("The code expired.")
                if (p["redirect_uri"] != null && p["redirect_uri"] != g.str("redirect")) throw invalid("The redirect URI does not match the authorization request.")
                val v = p["code_verifier"].orEmpty()
                if (!verifier.matches(v) || !equal(challenge(v), g.str("challenge"))) throw invalid("The PKCE code verifier does not match.")
                db.execute("UPDATE oauth_grants SET exchanged=1 WHERE id=?", g.long("id"))
                issue(g.long("id"), g.str("scope"), now)
            }
            "refresh_token" -> {
                val t = db.rows("SELECT t.hash, t.used, g.id, g.client, g.scope FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id WHERE t.hash=? AND t.kind='refresh'", digest(p["refresh_token"].orEmpty())).firstOrNull()
                    ?: throw invalid("Unknown or expired refresh token.")
                if (t.str("client") != client.str("id")) throw invalid("This refresh token was issued to another client.")
                // A rotated refresh token coming back means it leaked or a client is confused: end the connection.
                if (t.long("used") == 1L) { db.execute("DELETE FROM oauth_grants WHERE id=?", t.long("id")); end(invalid("This refresh token was already used; the connection was ended.")); return null }
                db.execute("UPDATE oauth_tokens SET used=1, expires=? WHERE hash=?", now + refreshReplayTtl, t.str("hash"))
                issue(t.long("id"), t.str("scope"), now)
            }
            else -> throw OAuthError(HttpStatusCode.BadRequest, "unsupported_grant_type", "Use authorization_code or refresh_token.")
        }
    }

    /** Token revocation (RFC 7009): either token of a connection ends it. Unknown tokens are not an error. */
    fun revoke(p: Parameters, basic: Pair<String, String>?) = db.atomic {
        val client = authenticate(p, basic)
        db.execute("DELETE FROM oauth_grants WHERE client=? AND id IN (SELECT grant_id FROM oauth_tokens WHERE hash=?)", client.str("id"), digest(p["token"].orEmpty()))
    }

    /** The connection behind a bearer token, while the token and the account it acts as are valid. */
    fun bearer(token: String, now: Long = System.currentTimeMillis()): Grant? {
        if (token.length != 47 || !token.startsWith("sca_")) return null
        val row = db.rows("SELECT g.id, g.member_id member, g.scope, g.client, g.used FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id LEFT JOIN members m ON m.id=g.member_id " +
            "WHERE t.hash=? AND t.kind='access' AND t.expires>? AND (g.member_id IS NULL OR m.id IS NOT NULL)", digest(token), now).firstOrNull() ?: return null
        if (now - row.long("used") > 60_000) db.execute("UPDATE oauth_grants SET used=? WHERE id=?", now, row.long("id"))
        val member = (row["member"] as? JsonPrimitive)?.longOrNull
        return Grant(row.long("id"), member, allowedFor(member, row.str("scope")).toSet(), row.str("client"))
    }

    /** Live connections for Settings. */
    fun grants(now: Long = System.currentTimeMillis()): List<JsonObject> = db.rows(
        "SELECT g.id, c.name client, g.scope, g.created, g.used, m.name member, (SELECT MAX(t.expires) FROM oauth_tokens t WHERE t.grant_id=g.id AND t.kind='refresh' AND t.used=0) expires " +
            "FROM oauth_grants g JOIN oauth_clients c ON c.id=g.client LEFT JOIN members m ON m.id=g.member_id WHERE g.exchanged=1 ORDER BY g.used DESC"
    ).filter { it.long("expires") > now }.map {
        JsonObject(it + mapOf(
            "expires" to if (it.long("expires") == noExpiry) JsonNull else it.getValue("expires"),
            "scopes" to JsonArray(it.str("scope").split(' ').map(::JsonPrimitive)),
        ))
    }

    fun revokeGrant(id: Long): Boolean = db.execute("DELETE FROM oauth_grants WHERE id=?", id) == 1
}

/** Discovery, registration, authorization and token endpoints, and the signed-in consent and connection management APIs. */
fun Route.oauthRoutes(oauth: OAuth, store: Store) {
    suspend fun ApplicationCall.oauthError(e: OAuthError) = respondText(obj("error" to e.error, "error_description" to e.description).toString(), ContentType.Application.Json, e.status)
    fun ApplicationCall.basic(): Pair<String, String>? {
        val header = request.headers[HttpHeaders.Authorization] ?: return null
        if (!header.startsWith("Basic ", ignoreCase = true)) return null
        val decoded = runCatching { Base64.getDecoder().decode(header.substring(6).trim()).decodeToString() }.getOrNull() ?: return null
        val (id, secret) = decoded.split(':', limit = 2).takeIf { it.size == 2 } ?: return null
        return id.decodeURLQueryComponent() to secret.decodeURLQueryComponent()
    }
    suspend fun ApplicationCall.form(): Parameters {
        if (request.contentType().withoutParameters() != ContentType.Application.FormUrlEncoded) throw OAuthError(HttpStatusCode.BadRequest, "invalid_request", "Send application/x-www-form-urlencoded.")
        return receiveParameters()
    }
    fun ApplicationCall.account() = attributes.getOrNull(memberKey)
    fun ApplicationCall.actor() = account()?.let { id -> "member:" + (store.rows("SELECT name FROM members WHERE id=?", id).firstOrNull()?.str("name") ?: id) } ?: store.owner().orEmpty()

    get("/.well-known/oauth-protected-resource") { call.json(oauth.resourceMetadata()) }
    get("/.well-known/oauth-protected-resource/mcp") { call.json(oauth.resourceMetadata()) }
    get("/.well-known/oauth-authorization-server") { call.json(oauth.metadata()) }
    get("/oauth/authorize") {
        try { call.respondRedirect(oauth.authorize(call.request.queryParameters)) }
        catch (e: OAuthError) { call.respondText("${e.description}\n", ContentType.Text.Plain, e.status) }
    }
    post("/oauth/register") {
        try {
            val body = try { call.input() } catch (_: IllegalArgumentException) { throw OAuthError(HttpStatusCode.BadRequest, "invalid_client_metadata", "Expected a JSON object.") }
            call.json(oauth.register(body), HttpStatusCode.Created)
        } catch (e: OAuthError) { call.oauthError(e) }
    }
    post("/oauth/token") {
        try { call.json(oauth.token(call.form(), call.basic())) } catch (e: OAuthError) { call.oauthError(e) }
    }
    post("/oauth/revoke") {
        try { oauth.revoke(call.form(), call.basic()); call.respondText("", status = HttpStatusCode.OK) } catch (e: OAuthError) { call.oauthError(e) }
    }

    // Consent: the panel's own session (owner or member) answers a pending request.
    get("/api/oauth/request") { call.json(oauth.pending(call.request.queryParameters["id"].orEmpty(), call.account())) }
    post("/api/oauth/approve") {
        val b = call.input()
        val scopes = (b["scopes"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull } ?: emptyList()
        val redirect = oauth.approve(b.str("id"), call.account(), scopes)
        store.audit(call.actor(), "claude", "connection", "approved:${scopes.sorted().joinToString(",")}")
        call.json(obj("redirect" to redirect))
    }
    post("/api/oauth/deny") { call.json(obj("redirect" to oauth.deny(call.input().str("id")))) }
    // Owner only (members are not allowed these routes).
    get("/api/oauth/grants") { call.json(obj("connections" to oauth.grants(), "mcp" to oauth.resource)) }
    post("/api/oauth/grants/{id}/revoke") {
        val id = call.parameters["id"]?.toLongOrNull() ?: throw IllegalArgumentException("Invalid connection.")
        if (!oauth.revokeGrant(id)) throw NoSuchElementException("Connection not found.")
        store.audit(call.actor(), "claude:$id", "connection", "revoked"); call.json(obj("ok" to true))
    }
}
