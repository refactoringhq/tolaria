package md.tolaria.android.core.telemetry

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.UpdateDiagnostics
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URI
import java.util.UUID

data class TelemetryMetadata(
    val platform: String = "android",
    val deviceFamily: String = "phone",
    val version: String = "0.2.0",
    val build: String = "1",
    val channel: String = "stable",
    val distribution: String = "play",
)

/**
 * Strict opt-in anonymous PostHog client matching apps/mobile/src/analytics/androidTelemetryOptIn.test.ts (V29).
 * Off until preferences load, ephemeral session ID, zero PII/note content/paths, immediate cutoff on revoke.
 */
class PostHogTelemetryClient(
    private val apiKey: String,
    private val host: String,
    private val metadata: TelemetryMetadata,
    private val httpClient: OkHttpClient = OkHttpClient(),
    private val sessionId: String = UUID.randomUUID().toString(),
) {
    @Volatile
    private var enabled: Boolean = false

    val isEnabled: Boolean get() = enabled

    fun setEnabled(value: Boolean) {
        enabled = value
    }

    fun buildPayload(eventName: String, extraSafeProperties: Map<String, String> = emptyMap()): String {
        val props = buildJsonObject {
            put("app_surface", "mobile")
            put("platform", metadata.platform)
            put("device_family", metadata.deviceFamily)
            put("app_version", metadata.version)
            put("app_build", metadata.build)
            put("release_channel", metadata.channel)
            put("distribution", metadata.distribution)
            put("\$process_person_profile", false)
            put("\$geoip_disable", true)
            for ((k, v) in extraSafeProperties) {
                put(k, v)
            }
        }
        return buildJsonObject {
            put("api_key", apiKey)
            put("event", eventName)
            put("distinct_id", sessionId)
            put("properties", props)
        }.toString()
    }

    fun captureSync(eventName: String, extraSafeProperties: Map<String, String> = emptyMap()): Boolean {
        if (!enabled || apiKey.isBlank() || host.isBlank()) return false
        val endpoint = "${host.trimEnd('/')}/i/v0/e/"
        val body = buildPayload(eventName, extraSafeProperties)
            .toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = Request.Builder().url(endpoint).post(body).build()
        return runCatching {
            httpClient.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    fun captureAsync(scope: CoroutineScope, eventName: String, extraSafeProperties: Map<String, String> = emptyMap()) {
        if (!enabled || apiKey.isBlank() || host.isBlank()) return
        scope.launch(Dispatchers.IO) { captureSync(eventName, extraSafeProperties) }
    }
}

/**
 * Strict opt-in breadcrumb-free sanitized Sentry crash envelope reporter (V30).
 * Always replaces exception messages with "Mobile application error", strips breadcrumbs & user data,
 * and cuts off transmission immediately on revocation.
 */
class SanitizedCrashReporter(
    private val dsn: String,
    private val metadata: TelemetryMetadata,
    private val httpClient: OkHttpClient = OkHttpClient(),
) {
    @Volatile
    private var enabled: Boolean = false

    val isEnabled: Boolean get() = enabled

    fun setEnabled(value: Boolean) {
        enabled = value
    }

    fun parseEnvelopeEndpoint(): String? {
        if (dsn.isBlank()) return null
        val uri = runCatching { URI(dsn.trim()) }.getOrNull() ?: return null
        val projectId = uri.path.trim('/')
        if (uri.host.isNullOrBlank() || projectId.isEmpty() || uri.userInfo.isNullOrBlank()) return null
        val portPart = if (uri.port > 0) ":${uri.port}" else ""
        return "${uri.scheme}://${uri.host}$portPart/api/$projectId/envelope/"
    }

    fun buildSanitizedEnvelope(throwable: Throwable, area: String): String {
        val eventId = UUID.randomUUID().toString().replace("-", "")
        val header = buildJsonObject {
            put("event_id", eventId)
            put("dsn", dsn)
        }.toString()
        val itemHeader = buildJsonObject { put("type", "event") }.toString()
        val frames = buildJsonArray {
            for (frame in throwable.stackTrace.take(30)) {
                add(
                    buildJsonObject {
                        put("module", frame.className)
                        put("function", frame.methodName)
                        put("lineno", frame.lineNumber)
                    },
                )
            }
        }
        val payload = buildJsonObject {
            put("event_id", eventId)
            put("platform", "java")
            put("environment", metadata.distribution)
            put("release", "md.tolaria.mobile@${metadata.version}+${metadata.build}")
            put(
                "tags",
                buildJsonObject {
                    put("platform", metadata.platform)
                    put("device_family", metadata.deviceFamily)
                    put("release_channel", metadata.channel)
                    put("area", area)
                },
            )
            put(
                "exception",
                buildJsonObject {
                    put(
                        "values",
                        buildJsonArray {
                            add(
                                buildJsonObject {
                                    put("type", throwable.javaClass.simpleName.ifEmpty { "Error" })
                                    // Never leak private note text or paths from exception messages (V30).
                                    put("value", "Mobile application error")
                                    put("stacktrace", buildJsonObject { put("frames", frames) })
                                },
                            )
                        },
                    )
                },
            )
        }.toString()
        return "$header\n$itemHeader\n$payload"
    }

    fun captureSync(throwable: Throwable, area: String = "workspace"): Boolean {
        if (!enabled) return false
        val endpoint = parseEnvelopeEndpoint() ?: return false
        val envelope = buildSanitizedEnvelope(throwable, area)
        val req = Request.Builder()
            .url(endpoint)
            .post(envelope.toRequestBody("application/x-sentry-envelope".toMediaType()))
            .build()
        return runCatching {
            httpClient.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }
}

/**
 * Keeps selected release channel (Stable default, Alpha opt-in) distinct from the running signed build identity (V31, V32).
 */
object UpdateDiagnosticsFactory {
    fun create(
        versionName: String,
        versionCode: Int,
        runningChannelRaw: String,
        selectedChannel: ReleaseChannel,
        distribution: String,
    ): UpdateDiagnostics {
        val running = if (runningChannelRaw.equals("alpha", ignoreCase = true)) ReleaseChannel.ALPHA else ReleaseChannel.STABLE
        val status = when {
            distribution == "development" -> "Development build · signed Play / Beta delivery unavailable"
            running != selectedChannel -> "Selected ${selectedChannel.name.lowercase()} channel · running ${running.name.lowercase()} binary"
            else -> "Running latest installed ${running.name.lowercase()} binary"
        }
        return UpdateDiagnostics(
            versionName = versionName,
            versionCode = versionCode,
            runningChannel = running,
            selectedChannel = selectedChannel,
            distribution = distribution,
            statusMessage = status,
        )
    }
}
