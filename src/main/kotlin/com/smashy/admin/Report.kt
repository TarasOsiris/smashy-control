package com.smashy.admin

import kotlinx.serialization.json.*
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import kotlin.math.roundToLong

// Shared by the MCP tools, alerts and digests: compact, model- and message-friendly figures.
internal const val DAY = 86_400_000L
internal val failure = Regex("(_failed|_timed_out)$|^\\\$exception$")
/** Fewer people than this behind a rate and it says little; the panel uses the same bar. */
internal const val MIN_PEOPLE = 20

internal fun iso(ms: Long): String? = if (ms <= 0) null else Instant.ofEpochMilli(ms).truncatedTo(ChronoUnit.SECONDS).toString()
internal fun utcDay(ms: Long) = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate().toString()
internal fun today() = LocalDate.now(ZoneOffset.UTC)
internal fun money(x: Double) = (x * 100).roundToLong() / 100.0
internal fun round1(x: Double) = (x * 10).roundToLong() / 10.0
internal fun pct(rate: Double?) = rate?.let { (it * 10000).roundToLong() / 100.0 }
internal fun split(v: String) = v.split(',').map { it.trim() }.filter { it.isNotEmpty() }
internal fun JsonObject.num(key: String): Double = (this[key] as? JsonPrimitive)?.doubleOrNull ?: 0.0
internal fun JsonObject.child(key: String) = this[key] as? JsonObject
internal fun JsonObject.list(key: String) = (this[key] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
internal fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }
internal fun JsonObject.int(key: String, default: Int, range: IntRange): Int {
    val p = this[key] as? JsonPrimitive
    return (p?.intOrNull ?: p?.doubleOrNull?.toInt() ?: p?.contentOrNull?.toIntOrNull() ?: default).coerceIn(range)
}
internal fun JsonObject.flag(key: String, default: Boolean) = (this[key] as? JsonPrimitive)?.let { it.booleanOrNull ?: it.contentOrNull?.toBooleanStrictOrNull() } ?: default
internal fun JsonObject.texts(key: String): List<String> = when (val v = this[key]) {
    is JsonArray -> v.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
    is JsonPrimitive -> v.contentOrNull?.split(',').orEmpty()
    else -> emptyList()
}.map { it.trim() }.filter { it.isNotEmpty() }
/** An object without its null and empty values: tool results go to a model, every key costs tokens. */
internal fun o(vararg pairs: Pair<String, Any?>): JsonObject = obj(*pairs.filter { (_, v) -> v != null && v != "" && !(v is Collection<*> && v.isEmpty()) && !(v is Map<*, *> && v.isEmpty()) && v !is JsonNull }
    .map { (k, v) -> k to if (v is Map<*, *>) JsonObject(v.entries.associate { (mk, mv) -> mk.toString() to element(mv) }) else v }.toTypedArray())

