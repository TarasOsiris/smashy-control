package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import kotlin.test.*

class CoolifyTest {
    @Test fun `coolify projection keeps secrets server side and blocks controlling itself`()=runBlocking {
        val requests=java.util.Collections.synchronizedList(mutableListOf<Pair<String,String>>())
        val http=HttpClient(MockEngine { req ->
            requests+=req.method.value to req.url.encodedPath
            assertEquals("Bearer private",req.headers[HttpHeaders.Authorization])
            val body=when(req.url.encodedPath) {
                "/api/v1/resources" -> """[{"uuid":"app","name":"Site","type":"application","status":"running:healthy","fqdn":"https://example.test","environment_id":1,"manual_webhook_secret_github":"never-expose","http_basic_auth_password":"never-expose"},{"uuid":"self","name":"Admin","type":"service","status":"running:healthy","environment_id":1}]"""
                "/api/v1/services" -> """[{"uuid":"self","applications":[{"uuid":"container","name":"admin","fqdn":"https://admin.test","status":"running:healthy"}],"databases":[],"docker_compose_raw":"never-expose"}]"""
                "/api/v1/projects" -> """[{"uuid":"project","name":"main"}]"""
                "/api/v1/projects/project/environments" -> """[{"id":1,"uuid":"env","name":"production"}]"""
                "/api/v1/deployments/applications/app" -> """{"count":1,"deployments":[{"deployment_uuid":"job","status":"finished","commit":"abc123","created_at":"today","logs":"never-expose"}]}"""
                "/api/v1/applications/app/rollback-images" -> """{"current":"current","images":[{"tag":"previous","is_current":false,"source":"never-expose"},{"tag":"current","is_current":true}]}"""
                "/api/v1/services/self/logs" -> """{"logs":"safe lines"}"""
                else -> "{}"
            }
            respond(body,HttpStatusCode.OK,headersOf(HttpHeaders.ContentType,"application/json"))
        })
        Store(":memory:").use { db ->
            val coolify=Coolify(Remote(http,"https://coolify.test/api/v1","private","Coolify"),db,"https://coolify.test","self")
            val data=coolify.projects()
            assertFalse(data.toString().contains("never-expose"))
            val app=data["resources"]!!.jsonArray.first{it.jsonObject.str("uuid")=="app"}.jsonObject
            assertEquals("main",app.str("project"));assertEquals("production",app.str("environment"))
            assertEquals("https://coolify.test/project/project/environment/env/application/app",app.str("dashboard"))
            assertFailsWith<IllegalArgumentException> { coolify.action("self","stop") }
            assertFailsWith<IllegalArgumentException> { coolify.action("app","delete") }
            assertFailsWith<IllegalArgumentException> { coolify.action("../escape","restart") }
            coolify.action("app","restart");assertContains(requests,"POST" to "/api/v1/applications/app/restart")
            val history=coolify.history("app");assertFalse(history.toString().contains("never-expose"))
            assertEquals("finished",history["history"]!!.jsonArray.single().jsonObject.str("status"))
            assertEquals("previous",history["rollbacks"]!!.jsonArray.single().jsonObject.str("commit"))
            assertFailsWith<IllegalArgumentException>{coolify.submit("app","rollback","unretained")}
            coolify.submit("app","rollback","previous");assertContains(requests,"POST" to "/api/v1/applications/app/rollback")
            assertEquals("safe lines",coolify.logs("self","container"))
        }
        http.close()
    }
}
