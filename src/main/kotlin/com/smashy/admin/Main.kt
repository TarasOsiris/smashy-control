package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import io.ktor.server.plugins.compression.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.util.AttributeKey
import io.ktor.utils.io.readRemaining
import kotlinx.io.readByteArray
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions

private val sessionKey = AttributeKey<String>("owner-session")
/** Set when the request comes from a member account rather than the owner. */
val memberKey = AttributeKey<Long>("member")
/** The member's role: "admin" (everything but the owner's own account) or "apps" (the app log). */
val roleKey = AttributeKey<String>("role")
/** Who is asking, for the audit trail: `member:<email>` for members. */
val actorKey = AttributeKey<String>("actor")
fun ApplicationCall.actor(store: Store) = attributes.getOrNull(actorKey) ?: store.owner().orEmpty()
/** A member limited to the app log ("apps" role). */
fun ApplicationCall.appsOnly() = attributes.contains(memberKey) && attributes.getOrNull(roleKey) != "admin"
/** The owner's own account: password, two-factor, recovery codes and the backup recovery key. Not even an admin member may use these. */
private val ownerAccount = Regex("/api/(password|security(/.*)?)")
/** What a member ("apps" role) may call: the app log, and marking changes. Everything else is owner-only. */
private val memberAllowed = listOf(
    HttpMethod.Get to Regex("/api/(apps|changes|releases|purchases|analytics|reviews|website|aso)"),
    HttpMethod.Get to Regex("/api/screens/[a-f0-9]{32}(-t)?\\.jpg"),
    HttpMethod.Post to Regex("/api/changes/\\d+"),
    HttpMethod.Post to Regex("/api/logout"),
    // Members may connect Claude to the app log for themselves.
    HttpMethod.Get to Regex("/api/oauth/request"),
    HttpMethod.Post to Regex("/api/oauth/(approve|deny)"),
)
/** Reached before signing in: the session probe and the sign-in, setup, recovery and invite forms. */
private val publicApiPaths = setOf("/api/session","/api/login","/api/setup","/api/recover","/api/invite","/api/invite/check")
/** Called by Claude's servers and command-line clients, not the panel's pages: they carry a bearer token or OAuth client credentials, never the session cookie. */
private val machinePaths = setOf("/mcp", "/oauth/token", "/oauth/register", "/oauth/revoke")
class ApiError(val status: HttpStatusCode, override val message: String) : RuntimeException(message)

fun ApplicationCall.verificationAttempt(store:Store) = synchronized(store) {
    if(!store.allowLogin()) {
        val seconds=store.loginRetryAfter()
        response.header(HttpHeaders.RetryAfter,seconds.toString())
        val minutes=(seconds+59)/60
        throw ApiError(HttpStatusCode.TooManyRequests,"Too many verification attempts. Try again in $minutes minute${if(minutes==1L) "" else "s"}.")
    }
}

suspend fun ApplicationCall.json(value: JsonElement, status: HttpStatusCode = HttpStatusCode.OK) = respondText(value.toString(),ContentType.Application.Json,status)
suspend fun ApplicationCall.input(): JsonObject {
    val bytes = receiveChannel().readRemaining(16385).readByteArray()
    if (bytes.size > 16384) throw ApiError(HttpStatusCode.PayloadTooLarge,"Request is too large.")
    return try { Json.parseToJsonElement(bytes.decodeToString()).jsonObject } catch (_: Exception) { throw IllegalArgumentException("Expected a JSON object.") }
}

internal fun ApplicationCall.sessionCookie(token: String, secure: Boolean, maxAge: Int = SESSION_SECONDS) =
    response.cookies.append(Cookie("admin_session",token,path="/",maxAge=maxAge,httpOnly=true,secure=secure,extensions=mapOf("SameSite" to "Strict")))

fun Application.adminModule(store: Store, projects: ProjectControl, bot: BotControl, origin: String, secureCookies: Boolean = true, secrets: List<String> = emptyList(),features:Features?=null,account:AccountSecurity=AccountSecurity(store,Vault(ByteArray(32).also{java.security.SecureRandom().nextBytes(it)})),vault:Vault?=null,screensDir:Path?=null,coolifyUrl:String?=null,manualImports:Boolean=false) {
    install(Compression) { gzip { minimumSize(1000) } }
    intercept(ApplicationCallPipeline.Plugins) {
        val path = call.request.path()
        // Screenshot files never change under their random names; their route sets its own caching once one is found.
        val screen = path.startsWith("/api/screens/")
        call.response.header("X-Content-Type-Options","nosniff")
        call.response.header("X-Frame-Options","DENY")
        call.response.header("Referrer-Policy","no-referrer")
        call.response.header("Permissions-Policy","camera=(), microphone=(), geolocation=()")
        call.response.header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        if (!screen) call.response.header("Cache-Control","no-store")
        if (secureCookies) call.response.header("Strict-Transport-Security","max-age=31536000")
        try {
            if (call.request.httpMethod !in listOf(HttpMethod.Get,HttpMethod.Head) && path !in machinePaths && path !in hostPaths && path !in screenUploadPaths) {
                if (call.request.headers["Origin"] != origin || call.request.headers["X-Admin-Request"] != "1")
                    throw ApiError(HttpStatusCode.Forbidden,"Request origin is not allowed.")
            }
            if (path.startsWith("/api/") && path !in publicApiPaths) {
                val token = call.request.cookies["admin_session"].orEmpty()
                val user = store.sessionUser(token) ?: throw ApiError(HttpStatusCode.Unauthorized,"Please sign in.")
                call.attributes.put(sessionKey,token)
                (user["member"] as? JsonPrimitive)?.longOrNull?.let { member ->
                    val role=user.str("role")
                    if (role == "admin") { if (ownerAccount.matches(path)) throw ApiError(HttpStatusCode.Forbidden,"Only the owner can change the owner account.") }
                    else if (memberAllowed.none { (method,pattern) -> call.request.httpMethod == method && pattern.matches(path) }) throw ApiError(HttpStatusCode.Forbidden,"This account can only use the app log.")
                    call.attributes.put(memberKey,member); call.attributes.put(roleKey,role); call.attributes.put(actorKey,"member:${user.str("name")}")
                }
                if (call.request.httpMethod !in listOf(HttpMethod.Get,HttpMethod.Head) && !equal(call.request.headers["X-CSRF-Token"].orEmpty(),digest("csrf:$token")))
                    throw ApiError(HttpStatusCode.Forbidden,"Session check failed. Reload and try again.")
            }
            proceed()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            val (status,message) = when(e) {
                is ApiError -> e.status to e.message
                is IllegalArgumentException -> HttpStatusCode.BadRequest to (e.message ?: "Invalid request.")
                is NoSuchElementException -> HttpStatusCode.NotFound to (e.message ?: "Not found.")
                is UpstreamFailure -> HttpStatusCode.BadGateway to e.message.orEmpty()
                else -> { call.application.log.warn("Request failed ({})",e.javaClass.simpleName); HttpStatusCode.BadGateway to "Unable to complete the request. Refresh to check its result before retrying." }
            }
            if (screen && !call.response.isCommitted) call.response.header("Cache-Control","no-store")
            if (!call.response.isCommitted) call.json(obj("error" to message),status)
            finish()
        }
    }
    fun ApplicationCall.setSession(token: String) = sessionCookie(token,secureCookies)
    suspend fun ApplicationCall.operation(target: String, action: String, block: suspend () -> Unit) {
        val requestId=request.headers["X-Request-ID"].orEmpty()
        if (!store.beginAction(actor(store),target,action,requestId)) throw ApiError(HttpStatusCode.Conflict,"This action was already submitted. Refresh to see its result.")
        try { block(); store.finishAction(requestId,"accepted") }
        catch(e: Exception) { store.finishAction(requestId,"failed-or-uncertain"); throw e }
    }
    val appLog=AppLog(store)
    val screens=screensDir?.let { ChangeScreens(store,it,appLog::repos) }
    // Screenshots are kept for a month: prune at start and every hour.
    if (screens != null) launch(Dispatchers.IO) {
        while (isActive) { try { screens.prune() } catch (e: Exception) { log.warn("Screenshot cleanup failed ({})",e.javaClass.simpleName) }; delay(3_600_000) }
    }
    val insights=features?.insights?:Insights(store)
    val oauth=OAuth(store,origin)
    val mcp=Mcp(appLog,store,projects,bot,features,secrets,screens,insights)
    val analyses=mcp.analyses
    routing {
        if(features!=null && vault!=null)featureRoutes(features,account,vault,secureCookies)
        appLogRoutes(appLog,store,screens)
        screenUploadRoutes(screens,ScreenTokens(store),store,appLog::repos)
        insightRoutes(insights)
        asoRoutes(Aso(store))
        oauthRoutes(oauth,store)
        mcpRoutes(mcp,oauth)
        analysisRoutes(analyses,appLog,store,insights)
        attentionRoutes(Snoozes(store),store)
        post("/api/recover") {
            call.verificationAttempt(store)
            val b=call.input()
            if(!account.recover(b.str("username"),b.str("code"),b.str("password")))throw ApiError(HttpStatusCode.Forbidden,"Invalid account recovery details.")
            call.setSession(store.newSession());call.json(obj("ok" to true))
        }
        get("/healthz") { call.respondText("ok") }
        get("/api/session") {
            val token=call.request.cookies["admin_session"].orEmpty()
            val user=store.sessionUser(token); val authenticated=user!=null
            // The panel calls this each time it opens, so visits renew the sign-in. If the database is busy, the next visit does it.
            try { if(authenticated && store.renewSession(token)) call.setSession(token) }
            catch(e: java.sql.SQLException) { call.application.log.warn("Session renewal failed ({})",e.javaClass.simpleName) }
            val member=user?.let { (it["member"] as? JsonPrimitive)?.longOrNull != null } == true
            call.json(obj("authenticated" to authenticated,"setupRequired" to (store.owner() == null),"owner" to if(!authenticated) null else if(member) user!!.str("name") else store.owner(),
                "role" to if(!authenticated) null else if(member) user!!.str("role") else "owner","csrf" to if(authenticated) digest("csrf:$token") else null,
                "coolifyUrl" to coolifyUrl?.takeIf { authenticated && (!member || user?.str("role") == "admin") }, "manualImports" to manualImports))
        }
        post("/api/invite/check") {
            // Invite tokens are 256-bit secrets, so this needs no throttle and reveals nothing without one.
            val name=store.inviteName(call.input().str("token")) ?: throw ApiError(HttpStatusCode.Forbidden,"This invite link is invalid, expired, or already used.")
            call.json(obj("email" to name))
        }
        post("/api/invite") {
            call.verificationAttempt(store)
            val b=call.input()
            val member=store.acceptInvite(b.str("token"),b.str("password")) ?: throw ApiError(HttpStatusCode.Forbidden,"This invite link is invalid, expired, or already used.")
            call.setSession(store.newSession(member=member)); call.json(obj("ok" to true))
        }
        post("/api/setup") {
            call.verificationAttempt(store)
            val body=call.input()
            if (!store.setup(body.str("token"),body.str("username"),body.str("password"))) throw ApiError(HttpStatusCode.Forbidden,"This setup link is invalid, expired, or already used.")
            val token=store.newSession(); call.setSession(token); call.json(obj("ok" to true,"codes" to account.rotateCodes()))
        }
        post("/api/login") {
            call.verificationAttempt(store)
            val body=call.input()
            require(body.str("password").length <= 256 && body.str("username").length <= 80)
            if (!store.passwordMatches(body.str("username"),body.str("password"))) {
                val member=store.memberLogin(body.str("username"),body.str("password"))
                if (member == null) { store.audit("anonymous","account","login","denied"); throw ApiError(HttpStatusCode.Unauthorized,"Incorrect username or password.") }
                call.setSession(store.newSession(member=member)); store.audit("member:${body.str("username")}","account","login","completed"); call.json(obj("ok" to true)); return@post
            }
            if(account.enabled() && !account.verify(body.str("code"))){
                call.json(obj("error" to "Enter a fresh authenticator code or unused recovery code.","twoFactorRequired" to true),HttpStatusCode.Unauthorized);return@post
            }
            val token=store.newSession(); call.setSession(token); store.audit(store.owner().orEmpty(),"account","login","completed"); call.json(obj("ok" to true))
        }
        post("/api/logout") {
            store.logout(call.attributes[sessionKey]); call.sessionCookie("",secureCookies,maxAge=0)
            store.audit(call.actor(store),"account","logout","completed"); call.json(obj("ok" to true))
        }
        post("/api/password") {
            val body=call.input()
            call.verificationAttempt(store)
            if(account.enabled()) {account.requirePassword(body.str("current"));require(account.verify(body.str("code"))){"Enter a fresh authenticator or recovery code."}}
            if (!store.changePassword(body.str("current"),body.str("password"))) throw ApiError(HttpStatusCode.Forbidden,"Current password is incorrect.")
            call.setSession(store.newSession()); call.json(obj("ok" to true))
        }
        get("/api/projects") { call.json(projects.projects(call.request.queryParameters["refresh"] == "1")) }
        post("/api/projects/{uuid}/metadata") {
            val uuid=call.parameters["uuid"].orEmpty()
            if (projects.projects().getValue("resources").jsonArray.none { it.jsonObject.str("uuid") == uuid }) throw NoSuchElementException("Project not found.")
            store.saveMeta(uuid,call.input()); store.audit(call.actor(store),uuid,"project-details","saved"); call.json(obj("ok" to true))
        }
        post("/api/projects/{uuid}/actions/{action}") {
            val uuid=call.parameters["uuid"].orEmpty(); val action=call.parameters["action"].orEmpty()
            call.operation(uuid,action) { if(features==null)projects.action(uuid,action) else features.submit(call.request.headers["X-Request-ID"].orEmpty(),uuid,action) }; call.json(obj("message" to "Action accepted by Coolify. Status may take a moment to update."),HttpStatusCode.Accepted)
        }
        get("/api/projects/{uuid}/logs") {
            val logs=redactLogs(projects.logs(call.parameters["uuid"].orEmpty(),call.request.queryParameters["container"].orEmpty()),secrets)
            store.audit(call.actor(store),call.parameters["uuid"].orEmpty(),"logs","read")
            call.json(obj("logs" to logs))
        }
        get("/api/bot") { call.json(bot.overview()) }
        get("/api/bot/website") { call.json(insights.siteWebsite("tennis-bot")) }
        get("/api/bot/logs") {
            val resources = runCatching { projects.projects().getValue("resources").jsonArray.map { it.jsonObject } }.getOrDefault(emptyList())
            val botResource = resources.firstOrNull { it["bot"] == JsonPrimitive(true) }
            val botUuid = botResource?.str("uuid").orEmpty().ifEmpty { System.getenv("BOT_RESOURCE_UUID").orEmpty() }
            val lines = call.request.queryParameters["lines"]?.toIntOrNull()?.coerceIn(50, 500) ?: 400
            val logs = if (botUuid.isBlank()) "" else runCatching { redactLogs(projects.logs(botUuid, "", lines), secrets) }.getOrElse { "" }
            if (logs.isNotEmpty()) store.audit(call.actor(store), botUuid, "logs", "read")
            val mon = features?.monitoring()
            val health = mon?.get("health")?.jsonArray?.map { it.jsonObject }?.firstOrNull { it.str("uuid") == botUuid }
            val uptime = insights.uptime().firstOrNull { it.str("uuid") == botUuid }
            val errors24h = mon?.get("errors")?.jsonArray?.map { it.jsonObject }?.firstOrNull { it.str("uuid") == botUuid }?.long("count") ?: 0L
            val incidents = mon?.get("incidents")?.jsonArray?.map { it.jsonObject }?.filter {
                val u = it.str("uuid"); u == botUuid || u == "url:$botUuid" || u == "cert:$botUuid"
            }?.take(20).orEmpty()
            val operations = features?.operations(botUuid)?.take(20).orEmpty()
            val audits = store.audits().filter {
                val t = it.str("target")
                t == botUuid || t == "table-tennis-bot" || t.startsWith("claim:") || t.startsWith("feedback:") || t.startsWith("profile:")
            }.take(30)
            call.json(obj("uuid" to botUuid, "status" to botResource?.str("status").orEmpty(), "logs" to logs, "uptime" to uptime, "health" to health, "errors24h" to errors24h, "incidents" to incidents, "operations" to operations, "audits" to audits))
        }
        post("/api/bot/claims/{id}/{decision}") {
            val id=call.parameters["id"]?.toLongOrNull() ?: throw IllegalArgumentException("Invalid claim.")
            val decision=call.parameters["decision"].orEmpty()
            var result: JsonElement = obj()
            call.operation("claim:$id",decision) { result=bot.decide(id,decision) }; call.json(result)
        }
        post("/api/bot/backup") {
            var bytes=byteArrayOf()
            call.operation("table-tennis-bot","backup") { bytes=bot.backup() }
            call.response.header(HttpHeaders.ContentDisposition,"attachment; filename=\"table-tennis-${java.time.LocalDate.now()}.db\"")
            call.respondBytes(bytes,ContentType.Application.OctetStream)
        }
        // Password managers' "Change password" buttons (1Password, Safari, Chrome) open the password form directly.
        get("/.well-known/change-password") { call.respondRedirect("/#settings?section=password") }
        get("/") { call.respondText(javaClass.getResource("/web/index.html")!!.readText(),ContentType.Text.Html) }
        get("/assets/{file}") {
            // The Vite build in /web/assets: fixed names, served only for safe names and known types.
            val name=call.parameters["file"].orEmpty()
            val type=when(name.substringAfterLast('.',"")) { "js" -> ContentType.Application.JavaScript; "css" -> ContentType.Text.CSS; "woff2" -> ContentType("font","woff2"); "svg" -> ContentType.Image.SVG; "png" -> ContentType.Image.PNG; "txt" -> ContentType.Text.Plain; else -> null }
            val bytes=if(type!=null && name.matches(Regex("[A-Za-z0-9._-]{1,120}")) && !name.startsWith(".")) javaClass.getResourceAsStream("/web/assets/$name")?.use { it.readBytes() } else null
            if(bytes==null) call.respondText("Not found",status=HttpStatusCode.NotFound) else call.respondBytes(bytes,type!!)
        }
    }
}

fun main(args: Array<String>) {
    val env=System.getenv()
    val origin=env["PUBLIC_URL"]?.trimEnd('/') ?: "http://localhost:8080"
    val publicUri = java.net.URI(origin)
    require(publicUri.scheme in setOf("http", "https") && !publicUri.host.isNullOrBlank() &&
        publicUri.userInfo == null && publicUri.rawPath.orEmpty().isEmpty() && publicUri.query == null && publicUri.fragment == null) {
        "PUBLIC_URL must be an HTTP or HTTPS origin without a path, query, or fragment."
    }
    val path=env["DATABASE_PATH"] ?: "data/admin.db"
    val vault=Vault.load(Path.of(path).toAbsolutePath().parent.resolve("vault.key"))
    // Commit screenshots live beside the database but outside it, so backups leave them out.
    val screensDir=Path.of(path).toAbsolutePath().parent.resolve("screens")
    if(args.firstOrNull()=="--restore") {require(args.size==2);Backups.restore(Path.of(args[1]),Path.of(path).toAbsolutePath(),vault);Store(path).use{it.execute("DELETE FROM sessions");it.execute("DELETE FROM oauth_grants");it.execute("DELETE FROM settings WHERE key LIKE 'totp_pending%'")};return}
    val store=Store(path)
    val backups=Backups(store,vault,Path.of(path).toAbsolutePath().parent.resolve("backups"))
    if(args.firstOrNull()=="--verify-file") {
        val temp=java.nio.file.Files.createTempDirectory("restore-check-")
        try{val target=temp.resolve("check.db");vault.decryptFile(Path.of(args[1]),target);Backups.validate(target)}finally{temp.toFile().deleteRecursively()}
        store.close();return
    }
    if(args.firstOrNull()=="--backup-list"){println(obj("backups" to backups.list(),"keep" to (store.setting("backup_keep")?:"30")));store.close();return}
    if(args.firstOrNull()=="--release-result"){
        val b=Json.parseToJsonElement(readln()).jsonObject
        require(b.str("status") in setOf("succeeded","failed"));require(b.str("commit").matches(Regex("[a-f0-9]{40}")))
        store.execute("INSERT INTO operations(id,uuid,action,at,updated,status,detail) VALUES(?,?,?,?,?,?,?)",java.util.UUID.randomUUID().toString(),env["SELF_RESOURCE_UUID"].orEmpty(),"auto-deploy",System.currentTimeMillis(),System.currentTimeMillis(),b.str("status"),"${b.str("commit").take(12)}: ${b.str("detail").take(400)}");store.close();return
    }
    if(args.firstOrNull()=="--invite-member"){
        require(args.size in 2..3){"Usage: --invite-member EMAIL [apps|admin]"}
        val token=store.inviteMember(args[1],args.getOrElse(2){"apps"})
        val file=Path.of(path).toAbsolutePath().parent.resolve("member-invite.url")
        val temp=Files.createTempFile(file.parent,".invite-",".url",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
        Files.writeString(temp,"$origin/#invite=$token\n");Files.move(temp,file,java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        println("Invite link for ${args[1]} is in ${file.fileName}. It expires in 24 hours and can be used once.");store.close();return
    }
    if(args.firstOrNull()=="--remove-member"){require(args.size==2);println(if(store.removeMember(args[1]))"Removed ${args[1]}." else "No member ${args[1]}.");store.close();return}
    if(args.firstOrNull()=="--host-token"){println(store.setting("host_token").orEmpty());store.close();return}
    if(args.firstOrNull()=="--member-role"){require(args.size==3){"Usage: --member-role EMAIL apps|admin"};println(if(store.setMemberRole(args[1],args[2]))"${args[1]} is now ${args[2]}." else "No member ${args[1]}.");store.close();return}
    if(args.firstOrNull()=="--members"){println(obj("members" to store.members()));store.close();return}
    if(args.firstOrNull()=="--app-repos"){println(obj("repos" to AppLog(store).repos()));store.close();return}
    if(args.firstOrNull()=="--app-icon"){AppLog(store).setIcon(Json.parseToJsonElement(readln()).jsonObject);store.close();return}
    if(args.firstOrNull()=="--purchases-import"){println(obj("days" to AppLog(store).importPurchases(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--sentry-import"){println(obj("rows" to AppLog(store).importSentry(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--analytics-import"){println(obj("rows" to AppLog(store).importAnalytics(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--audience-import"){println(obj("rows" to AppLog(store).importAudience(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--subscription-payments"){println(obj("apps" to AppLog(store).subscriptionPayments()));store.close();return}
    if(args.firstOrNull()=="--portraits-import"){println(obj("customers" to AppLog(store).importPortraits(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--customers-import"){println(obj("events" to AppLog(store).importCustomers(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--reviews-import"){AppLog(store);println(obj("rows" to Insights(store).importReviews(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--uptime-import"){println(obj("rows" to Insights(store).importUptime(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--ads-import"){AppLog(store);println(obj("rows" to Insights(store).importAds(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--website-import"){AppLog(store);println(obj("rows" to Insights(store).importWebsite(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--aso-runs"){println(Aso(store).runs());store.close();return}
    if(args.firstOrNull()=="--aso-import"){AppLog(store);println(obj("rows" to Aso(store).importAso(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--site-website-import"){println(obj("rows" to Insights(store).importSiteWebsite(Json.parseToJsonElement(readln()).jsonObject)));store.close();return}
    if(args.firstOrNull()=="--app-stores"){println(obj("apps" to AppLog(store).storeIds()));store.close();return}
    if(args.firstOrNull()=="--releases-import"){val events=AppLog(store).importReleases(Json.parseToJsonElement(readln()).jsonObject);println(obj("events" to events));store.close();return}
    if(args.firstOrNull()=="--changes-import"){val added=AppLog(store).import(Json.parseToJsonElement(readln()).jsonObject);println(obj("added" to added));store.close();return}
    if(args.firstOrNull()=="--change-screen" || args.firstOrNull()=="--change-screens-remove"){
        // Run by scripts/attach-screenshots.py: the JSON argument names the commit, the image arrives on standard input.
        require(args.size==2){"Usage: ${args[0]} '{\"repo\":\"owner/name\",\"sha\":\"…\"}'"}
        val b=Json.parseToJsonElement(args[1]).jsonObject
        val log=AppLog(store); val screens=ChangeScreens(store,screensDir,log::repos)
        try {
            println(if(args[0]=="--change-screens-remove") obj("removed" to screens.remove(b.str("repo"),b.str("sha")))
                else screens.attach(b.str("repo"),b.str("sha"),b.str("caption"),(b["replace"] as? JsonPrimitive)?.booleanOrNull==true,System.`in`.readNBytes(ChangeScreens.maxBytes+1)))
        } catch (e: IllegalArgumentException) { System.err.println(e.message); store.close(); kotlin.system.exitProcess(2) }
        store.close();return
    }
    if(args.firstOrNull()=="--screens-token"){require(args.size==2){"Usage: --screens-token MACHINE"};println(ScreenTokens(store).create(args[1]));store.close();return}
    if(args.firstOrNull()=="--screens-token-revoke"){require(args.size==2){"Usage: --screens-token-revoke MACHINE"};println(if(ScreenTokens(store).revoke(args[1]))"Revoked ${args[1]}." else "No token for ${args[1]}.");store.close();return}
    if(args.firstOrNull()=="--screens-tokens"){println(obj("tokens" to ScreenTokens(store).list()));store.close();return}
    if(args.firstOrNull()=="--backup") {println(backups.create());store.close();return}
    if(args.firstOrNull()=="--backup-uploaded") {backups.uploaded(args.getOrNull(1)?:error("Backup name required"));store.close();return}
    if(args.firstOrNull()=="--metric") {
        val b=Json.parseToJsonElement(readln()).jsonObject
        store.execute("CREATE TABLE IF NOT EXISTS host_metrics(at INTEGER PRIMARY KEY,cpu REAL NOT NULL,memory REAL NOT NULL,disk REAL NOT NULL)")
        val n=listOf("cpu","memory","disk").map{b[it]!!.jsonPrimitive.double};require(n.all{it.isFinite()&&it in 0.0..100.0})
        store.execute("INSERT OR REPLACE INTO host_metrics VALUES(?,?,?,?)",System.currentTimeMillis(),n[0],n[1],n[2]);store.close();return
    }
    val renew = args.contentEquals(arrayOf("--renew-setup"))
    require(args.isEmpty() || renew) { "Unknown command" }
    if (renew) require(store.owner() == null) { "An owner already exists. Setup cannot be reopened." }
    if (renew || store.owner() == null && store.setting("setup_hash") == null) {
        val token=randomToken(); store.prepareSetup(token,replace=renew)
        val file=Path.of(path).toAbsolutePath().parent.resolve("owner-setup.url")
        val temp=Files.createTempFile(file.parent,".owner-",".url",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
        Files.writeString(temp,"$origin/#setup=$token\n")
        Files.move(temp,file,java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        println("Owner setup link is in ${file.fileName}. It expires in 24 hours and can be used once.")
    }
    if (renew) { store.close(); return }
    val http=HttpClient(CIO) {
        followRedirects=false
        install(HttpTimeout) { requestTimeoutMillis=30000; connectTimeoutMillis=5000; socketTimeoutMillis=25000 }
    }
    val coolifyToken=env["COOLIFY_API_TOKEN"].orEmpty()
    val botToken=env["BOT_ADMIN_TOKEN"].orEmpty()
    val coolifyUrl=safeLink(env["COOLIFY_DASHBOARD_URL"].orEmpty())
    val coolifyRemote=Remote(http,env["COOLIFY_API_URL"].orEmpty(),coolifyToken,"Coolify")
    val coolify=Coolify(coolifyRemote,store,coolifyUrl.orEmpty(),env["SELF_RESOURCE_UUID"].orEmpty(),env["BOT_RESOURCE_UUID"].orEmpty())
    val bot=TennisBot(Remote(http,env["BOT_ADMIN_URL"].orEmpty(),botToken,"Table tennis bot"))
    val alertToken=env["ALERT_TELEGRAM_BOT_TOKEN"]?.trim().orEmpty();val alertChat=env["ALERT_TELEGRAM_CHAT_ID"]?.trim().orEmpty()
    val notifier=if(alertToken.isNotEmpty()&&alertChat.isNotEmpty())TelegramNotifier(http,alertToken,alertChat)
        else Notifier.Off.also{org.slf4j.LoggerFactory.getLogger("Alerts").warn("ALERT_TELEGRAM_BOT_TOKEN or ALERT_TELEGRAM_CHAT_ID is missing; Telegram alerts are off")}
    val features=Features(store,coolify,bot,backups,notifier=notifier,monitoringUrl="$origin/#monitoring")
    val account=AccountSecurity(store,vault)
    val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    scope.launch {while(isActive){try{features.reconcile()}catch(_:Exception){};delay(10000)}}
    scope.launch {while(isActive){try{features.sample()}catch(e:Exception){org.slf4j.LoggerFactory.getLogger("Maintenance").warn("Background maintenance failed ({})",e.javaClass.simpleName)};delay(60000)}}
    val manualImports=env["APP_IMPORT_MODE"] == "manual"
    val alerts=Alerts(store,AppLog(store),notifier,origin,manualImports=manualImports)
    scope.launch {while(isActive){try{alerts.run()}catch(e:Exception){org.slf4j.LoggerFactory.getLogger("Alerts").warn("App alerts failed ({})",e.javaClass.simpleName)};delay(600000)}}
    scope.launch {while(isActive){try{if(backups.due())backups.create()}catch(e:Exception){org.slf4j.LoggerFactory.getLogger("Backups").warn("Scheduled backup failed ({})",e.javaClass.simpleName)};delay(60000)}}
    val server=embeddedServer(Netty,host="0.0.0.0",port=env["PORT"]?.toInt() ?: 8080) {
        adminModule(store,coolify,bot,origin,origin.startsWith("https://"),listOf(coolifyToken,botToken),features,account,vault,screensDir,coolifyUrl?.takeIf { coolifyRemote.configured },manualImports)
    }
    Runtime.getRuntime().addShutdownHook(Thread { scope.cancel();server.stop(1000,5000); http.close(); store.close() })
    server.start(wait=true)
}
