package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import kotlin.test.*

class NotifierTest {
    @Test fun `alerts go to the configured bot and chat as plain text without link previews`() = runBlocking {
        val requests = mutableListOf<Pair<String, JsonObject>>()
        val http = HttpClient(MockEngine { req ->
            requests += req.url.encodedPath to Json.parseToJsonElement((req.body as io.ktor.http.content.TextContent).text).jsonObject
            respond("""{"ok":true}""", HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, "application/json"))
        })
        TelegramNotifier(http, "123:owner-bot", "42").send("Captions Bro: 1.12 is live")
        val (path, body) = requests.single()
        assertEquals("/bot123:owner-bot/sendMessage", path)
        assertEquals("42", body.str("chat_id")); assertEquals("Captions Bro: 1.12 is live", body.str("text"))
        assertNull(body["parse_mode"]); assertEquals(JsonPrimitive(true), body["link_preview_options"]!!.jsonObject["is_disabled"])
    }

    @Test fun `a refused send fails so the alert is kept for the next run`() = runBlocking {
        val http = HttpClient(MockEngine { respond("""{"ok":false}""", HttpStatusCode.Forbidden) })
        assertFailsWith<UpstreamFailure> { TelegramNotifier(http, "123:owner-bot", "42").send("Smashy Control: test") }
        assertFailsWith<IllegalStateException> { Notifier.Off.send("Smashy Control: test") }
        Unit
    }
}
