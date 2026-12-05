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
/** Below this earlier figure (USD) a revenue change is given as a difference only: a percentage of a small figure misleads. */
internal const val MIN_CHANGE_BASE_USD = 100.0

internal fun iso(ms: Long): String? = if (ms <= 0) null else Instant.ofEpochMilli(ms).truncatedTo(ChronoUnit.SECONDS).toString()
/**
 * A customer's first-seen time, or 0 when it is missing or RevenueCat's placeholder: it gives some customers Aug 1, 2013,
 * years before any of the apps existed (seen on customers granted access in its dashboard). Dates before 2018 are not real.
 */
internal fun seenAt(ms: Long?): Long = ms?.takeIf { it >= 1_514_764_800_000L } ?: 0L
internal fun utcDay(ms: Long) = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate().toString()
internal fun today() = LocalDate.now(ZoneOffset.UTC)
internal fun money(x: Double) = (x * 100).roundToLong() / 100.0
internal fun round1(x: Double) = (x * 10).roundToLong() / 10.0
internal fun pct(rate: Double?) = rate?.let { (it * 10000).roundToLong() / 100.0 }
internal fun split(v: String) = v.split(',').map { it.trim() }.filter { it.isNotEmpty() }
internal fun JsonObject.num(key: String): Double = (this[key] as? JsonPrimitive)?.doubleOrNull ?: 0.0
/** Fails with "App not found." (HTTP 404) unless the app exists. */
internal fun Store.requireApp(id: Long) { if (rows("SELECT id FROM apps WHERE id=?", id).isEmpty()) throw NoSuchElementException("App not found.") }
internal fun JsonObject.child(key: String) = this[key] as? JsonObject
internal fun JsonObject.list(key: String) = (this[key] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
internal fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }
internal fun JsonObject.int(key: String, default: Int, range: IntRange): Int {
    val p = this[key] as? JsonPrimitive
    return (p?.intOrNull ?: p?.doubleOrNull?.toInt() ?: p?.contentOrNull?.toIntOrNull() ?: default).coerceIn(range)
}
/** A whole number in `range`, or null when absent; anything else is refused rather than clamped. */
internal fun JsonObject.wholeOrNull(key: String, range: LongRange): Long? = text(key)?.let {
    it.toDoubleOrNull()?.takeIf { d -> d % 1.0 == 0.0 }?.toLong()?.takeIf { n -> n in range } ?: throw IllegalArgumentException("$key is a whole number from ${range.first} to ${range.last}.")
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


/** ISO three-letter country codes to two-letter ones: App Store Connect reviews say UKR for Ukraine (never UK). */
private val alpha3 = java.util.Locale.getISOCountries().mapNotNull { c -> runCatching { java.util.Locale.of("", c).isO3Country }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { it to c } }.toMap() + ("XKS" to "XK")
/** A two-letter country code from UKR, ua or UA; empty when unknown. */
internal fun countryCode(code: String): String = code.trim().uppercase().let { if (it.length == 3) alpha3[it].orEmpty() else if (it.matches(Regex("[A-Z]{2}"))) it else "" }
/** "Ukraine" for UKR, ua or UA; the code itself when unknown. */
internal fun countryName(code: String): String = countryCode(code).let { c -> if (c.isEmpty()) code else java.util.Locale.of("", c).getDisplayCountry(java.util.Locale.ENGLISH).ifEmpty { c } }
/** "🇺🇦 Ukraine": a country with its flag, for messages. */
internal fun countryLabel(code: String): String = countryCode(code).let { c -> if (c.isEmpty()) code else String(c.flatMap { Character.toChars(0x1F1A5 + it.code).toList() }.toCharArray()) + " " + countryName(c) }
/** "Ukrainian" for uk: Google Play reviews give the reviewer's language, not a country. */
internal fun languageName(code: String): String = code.trim().replace('_', '-').let { if (it.isEmpty()) "" else java.util.Locale.forLanguageTag(it).getDisplayName(java.util.Locale.ENGLISH).ifEmpty { it } }
