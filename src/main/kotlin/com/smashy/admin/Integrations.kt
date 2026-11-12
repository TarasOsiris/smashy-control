package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*

class UpstreamFailure(val service: String, val status: Int = 502) : RuntimeException("$service is unavailable (HTTP $status).")

class Remote(private val http: HttpClient, val base: String, private val token: String, private val label: String) {
    suspend fun response(path: String, method: HttpMethod = HttpMethod.Get, body: JsonObject? = null): HttpResponse {
        val response = http.request(base.trimEnd('/') + path) {
            this.method = method
            bearerAuth(token); accept(ContentType.Application.Json)
            if (body != null) { contentType(ContentType.Application.Json); setBody(body.toString()) }
        }
        if (response.status.value !in 200..299) throw UpstreamFailure(label,response.status.value)
        return response
    }
    suspend fun json(path: String, method: HttpMethod = HttpMethod.Get, body: JsonObject? = null): JsonElement {
        val text = response(path,method,body).bodyAsText()
        return if (text.isBlank()) obj() else Json.parseToJsonElement(text)
    }
}

interface ProjectControl {
    suspend fun projects(force: Boolean = false): JsonObject
    suspend fun action(uuid: String, action: String)
    suspend fun logs(uuid: String, container: String): String
}

class Coolify(private val remote: Remote, private val store: Store, private val dashboard: String, private val selfUuid: String) : ProjectControl {
    private val mutex = Mutex()
    private var cached: JsonObject? = null
    private var cachedAt = 0L
    override suspend fun projects(force: Boolean): JsonObject = mutex.withLock {
        if (!force && cached != null && System.currentTimeMillis()-cachedAt < 10000) return@withLock decorate(cached!!)
        val snapshot = coroutineScope {
            val resources = async { remote.json("/resources").jsonArray }
            val services = async { remote.json("/services").jsonArray.map { it.jsonObject }.associateBy { it.str("uuid") } }
            val groups = remote.json("/projects").jsonArray.map { it.jsonObject }
            val environments = groups.map { group -> async {
                remote.json("/projects/${group.str("uuid")}/environments").jsonArray.map {
                    it.jsonObject.long("id") to obj("project" to group.str("name"),"projectUuid" to group.str("uuid"),"environment" to it.jsonObject.str("name"),"environmentUuid" to it.jsonObject.str("uuid"))
                }
            } }.awaitAll().flatten().toMap()
            val serviceMap = services.await()
            val items = resources.await().map { it.jsonObject }.map { r ->
                val uuid = r.str("uuid")
                val type = when (r.str("type")) { "application" -> "application"; "service" -> "service"; else -> "database" }
                val service = serviceMap[uuid]
                val env = environments[r.long("environment_id")] ?: obj()
                val containers = (service?.get("applications") as? JsonArray).orEmpty() + (service?.get("databases") as? JsonArray).orEmpty()
                val domain = safeLink(r.str("fqdn")) ?: containers.firstNotNullOfOrNull { safeLink(it.jsonObject.str("fqdn")) }
                val dashboardPath = "/project/${env.str("projectUuid")}/environment/${env.str("environmentUuid")}/$type/$uuid"
                obj("uuid" to uuid,"name" to r.str("name"),"type" to type,"status" to r.str("status","unknown"),
                    "url" to domain,"description" to r.str("description"),"project" to env.str("project","Ungrouped"),
                    "environment" to env.str("environment","unknown"),"dashboard" to dashboard.trimEnd('/')+dashboardPath,
                    "canControl" to (uuid != selfUuid),"bot" to (uuid == "jhm1k4lidqg7uwd1jue1twzb"),
                    "containers" to containers.map { val c=it.jsonObject; obj("uuid" to c.str("uuid"),"name" to c.str("name"),"status" to c.str("status")) })
            }.sortedWith(compareByDescending<JsonObject> { it["bot"] == JsonPrimitive(true) }.thenBy { it.str("name").lowercase() })
            obj("resources" to items,"groups" to groups.map { obj("uuid" to it.str("uuid"),"name" to it.str("name")) },"updatedAt" to System.currentTimeMillis())
        }
        cached = snapshot; cachedAt = System.currentTimeMillis(); decorate(snapshot)
    }
    private fun decorate(snapshot: JsonObject): JsonObject = JsonObject(snapshot + ("resources" to JsonArray(snapshot.getValue("resources").jsonArray.map {
        val r=it.jsonObject; JsonObject(r + ("meta" to store.meta(r.str("uuid"))))
    })))
    private suspend fun find(uuid: String): JsonObject {
        require(uuid.matches(Regex("[a-zA-Z0-9]{1,64}"))) { "Invalid project identifier." }
        return projects().getValue("resources").jsonArray.firstOrNull { it.jsonObject.str("uuid") == uuid }?.jsonObject ?: throw NoSuchElementException("Project not found.")
    }
    override suspend fun action(uuid: String, action: String) {
        require(action in setOf("start","stop","restart","deploy")) { "Unknown action." }
        val r=find(uuid)
        require(r["canControl"] == JsonPrimitive(true)) { "Manage the admin panel itself directly in Coolify." }
        if (action == "deploy") {
            require(r.str("type") == "application") { "Redeploy is available for applications." }
            remote.json("/deploy?uuid=$uuid",HttpMethod.Post)
        } else {
            val type = when(r.str("type")) { "application" -> "applications"; "service" -> "services"; else -> "databases" }
            remote.json("/$type/$uuid/$action",HttpMethod.Post)
        }
        cachedAt = 0
    }
    override suspend fun logs(uuid: String, container: String): String {
        val r=find(uuid)
        val path = when(r.str("type")) {
            "application" -> "/applications/$uuid/logs?lines=150&show_timestamps=true"
            "service" -> {
                val containers = r.getValue("containers").jsonArray
                val c = (if (container.isBlank()) containers.firstOrNull() else containers.firstOrNull { it.jsonObject.str("uuid") == container })?.jsonObject
                    ?: throw IllegalArgumentException("Select a container to view its logs.")
                "/services/$uuid/logs?sub_service_name=${c.str("name").encodeURLParameter()}&lines=150&show_timestamps=true"
            }
            else -> "/databases/$uuid/logs?lines=150&show_timestamps=true"
        }
        val result = remote.json(path)
        return if (result is JsonObject) result.str("logs", "No logs returned.").takeLast(150000) else "No logs returned."
    }
}

fun safeLink(value: String): String? = value.split(',').firstNotNullOfOrNull { raw ->
    try { java.net.URI(raw.trim()).takeIf { it.scheme in setOf("http","https") && !it.host.isNullOrBlank() && it.userInfo == null }?.toString() } catch (_: Exception) { null }
}

interface BotControl {
    suspend fun overview(): JsonElement
    suspend fun decide(id: Long, decision: String): JsonElement
    suspend fun backup(): ByteArray
}
class TennisBot(private val remote: Remote) : BotControl {
    override suspend fun overview() = remote.json("/internal/admin/overview")
    override suspend fun decide(id: Long, decision: String): JsonElement {
        require(id > 0 && decision in setOf("approve","reject")) { "Invalid claim decision." }
        return remote.json("/internal/admin/claims/$id/$decision",HttpMethod.Post)
    }
    override suspend fun backup(): ByteArray = remote.response("/internal/admin/backup",HttpMethod.Post).readRawBytes()
}
