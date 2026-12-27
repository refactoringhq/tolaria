package md.tolaria.android.core.git

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import md.tolaria.android.core.storage.VaultCatalogStore
import md.tolaria.android.model.GitHubDeviceCode
import md.tolaria.android.model.GitHubRepository
import md.tolaria.android.model.GitHubSession
import okhttp3.FormBody
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext

/**
 * GitHub App Device Authorization & installation-scoped repository browser (V14, V15, ADR 0318).
 */
class GitHubAuthClient(
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build(),
    private val authBaseUrl: String = "https://github.com/login",
    private val apiBaseUrl: String = "https://api.github.com",
) {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun beginDeviceSignIn(
        clientId: String,
        provider: String = "github-app",
    ): GitHubDeviceCode = withContext(Dispatchers.IO) {
        val cleanId = clientId.trim()
        require(cleanId.isNotEmpty()) { "githubNotConfigured" }
        val scope = if (provider == "github-app") "offline_access" else "repo"
        val body = FormBody.Builder()
            .add("client_id", cleanId)
            .add("scope", scope)
            .build()
        val req = Request.Builder()
            .url("${authBaseUrl.trimEnd('/')}/device/code")
            .header("Accept", "application/json")
            .post(body)
            .build()

        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("githubAuthorizationFailed:${resp.code}")
            val obj = json.parseToJsonElement(resp.body?.string().orEmpty()).jsonObject
            val deviceCode = obj["device_code"]?.jsonPrimitive?.content.orEmpty()
            val userCode = obj["user_code"]?.jsonPrimitive?.content.orEmpty()
            val verificationUri = obj["verification_uri"]?.jsonPrimitive?.content.orEmpty()
            val expiresIn = obj["expires_in"]?.jsonPrimitive?.intOrNull ?: 0
            val interval = obj["interval"]?.jsonPrimitive?.intOrNull ?: 5
            if (deviceCode.isEmpty() || userCode.isEmpty() || expiresIn <= 0 || interval <= 0 ||
                verificationUri != "https://github.com/login/device"
            ) {
                throw IOException("githubAuthorizationFailed")
            }
            GitHubDeviceCode(
                deviceCode = deviceCode,
                userCode = userCode,
                verificationUri = verificationUri,
                expiresIn = expiresIn,
                interval = interval,
            )
        }
    }

    suspend fun pollDeviceSignIn(
        clientId: String,
        code: GitHubDeviceCode,
        provider: String = "github-app",
        clockMs: () -> Long = { System.currentTimeMillis() },
        sleeper: suspend (Long) -> Unit = { delay(it) },
    ): GitHubSession {
        val deadline = clockMs() + code.expiresIn * 1000L
        var intervalMs = maxOf(5, code.interval) * 1000L

        while (clockMs() < deadline) {
            coroutineContext.ensureActive()
            val wait = minOf(intervalMs, (deadline - clockMs()).coerceAtLeast(0L))
            if (wait > 0L) sleeper(wait)
            coroutineContext.ensureActive()
            if (clockMs() >= deadline) break

            val tokenRes = runCatching { exchangeDeviceCode(clientId, code.deviceCode) }
            if (tokenRes.isFailure) {
                intervalMs = minOf(intervalMs * 2, 60_000L)
                continue
            }
            val tokenObj = tokenRes.getOrThrow()
            val accessToken = tokenObj["access_token"]?.jsonPrimitive?.content
            if (!accessToken.isNullOrBlank()) {
                val refreshToken = tokenObj["refresh_token"]?.jsonPrimitive?.content
                val expiresIn = tokenObj["expires_in"]?.jsonPrimitive?.longOrNull
                return identifySession(
                    accessToken = accessToken,
                    refreshToken = refreshToken,
                    expiresAt = expiresIn?.let { clockMs() + it * 1000L },
                    provider = provider,
                )
            }
            when (tokenObj["error"]?.jsonPrimitive?.content) {
                "authorization_pending" -> continue
                "slow_down" -> intervalMs += 5000L
                "expired_token" -> throw IOException("githubAuthorizationExpired")
                else -> throw IOException("githubAuthorizationFailed")
            }
        }
        throw IOException("githubAuthorizationExpired")
    }

    suspend fun refreshSessionIfNeeded(
        session: GitHubSession,
        clientId: String,
        clockMs: () -> Long = { System.currentTimeMillis() },
    ): GitHubSession {
        val exp = session.expiresAt
        if (exp == null || exp > clockMs() + 60_000L) return session
        val refresh = session.refreshToken ?: throw IOException("githubAuthorizationExpired")
        val tokenObj = withContext(Dispatchers.IO) {
            val body = FormBody.Builder()
                .add("client_id", clientId)
                .add("grant_type", "refresh_token")
                .add("refresh_token", refresh)
                .build()
            val req = Request.Builder()
                .url("${authBaseUrl.trimEnd('/')}/oauth/access_token")
                .header("Accept", "application/json")
                .post(body)
                .build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) throw IOException("githubAuthorizationExpired")
                json.parseToJsonElement(resp.body?.string().orEmpty()).jsonObject
            }
        }
        val newAccess = tokenObj["access_token"]?.jsonPrimitive?.content
            ?: throw IOException("githubAuthorizationExpired")
        val newRefresh = tokenObj["refresh_token"]?.jsonPrimitive?.content ?: refresh
        val expiresIn = tokenObj["expires_in"]?.jsonPrimitive?.longOrNull
        return identifySession(
            accessToken = newAccess,
            refreshToken = newRefresh,
            expiresAt = expiresIn?.let { clockMs() + it * 1000L },
            provider = session.provider,
        )
    }

    data class RepositoryListResult(
        val repositories: List<GitHubRepository>,
        val installationsCount: Int,
    )

    /**
     * Lists installation-authorized repositories for GitHub App sessions, or user repos for legacy OAuth (V15).
     */
    suspend fun listRepositories(session: GitHubSession, page: Int = 1): List<GitHubRepository> {
        val result = listRepositoriesDetailed(session, page)
        return result.repositories
    }

    suspend fun listRepositoriesDetailed(session: GitHubSession, page: Int = 1): RepositoryListResult = withContext(Dispatchers.IO) {
        if (session.provider == "github-app") {
            val installations = fetchInstallations(session.accessToken)
            val all = LinkedHashMap<Long, GitHubRepository>()
            var lastError: Throwable? = null
            var succeededAny = installations.isEmpty()
            for (installId in installations) {
                val res = runCatching {
                    var p = 1
                    var fetched = 0
                    while (p <= 20) {
                        val url = "${apiBaseUrl.trimEnd('/')}/user/installations/$installId/repositories?per_page=100&page=$p"
                        val obj = apiGet(url, session.accessToken).jsonObject
                        val rawArr = obj["repositories"]?.jsonArray.orEmpty()
                        val totalCount = obj["total_count"]?.jsonPrimitive?.intOrNull ?: rawArr.size
                        rawArr.mapNotNull(::parseRepo).forEach { repo -> all[repo.id] = repo }
                        fetched += rawArr.size
                        if (rawArr.isEmpty() || rawArr.size < 100 || fetched >= totalCount) break
                        p++
                    }
                }
                if (res.isSuccess) {
                    succeededAny = true
                } else {
                    val err = res.exceptionOrNull()
                    if (err?.message == "githubAuthorizationExpired") throw err
                    lastError = err
                }
            }
            if (!succeededAny && lastError != null) throw lastError
            val unique = all.values.toList()
            val sliced = if (page <= 1) {
                unique
            } else {
                val startIdx = (page - 1) * 100
                if (startIdx >= unique.size) emptyList() else unique.subList(startIdx, minOf(startIdx + 100, unique.size))
            }
            RepositoryListResult(repositories = sliced, installationsCount = installations.size)
        } else {
            val url = "${apiBaseUrl.trimEnd('/')}/user/repos?sort=updated&per_page=100&page=$page"
            val repos = apiGet(url, session.accessToken).jsonArray.mapNotNull(::parseRepo).distinctBy { it.id }
            RepositoryListResult(repositories = repos, installationsCount = 1)
        }
    }

    private fun fetchInstallations(token: String): List<Long> {
        val ids = LinkedHashSet<Long>()
        var p = 1
        var fetched = 0
        while (p <= 10) {
            val url = "${apiBaseUrl.trimEnd('/')}/user/installations?per_page=100&page=$p"
            val obj = apiGet(url, token).jsonObject
            val arr = obj["installations"]?.jsonArray.orEmpty()
            val totalCount = obj["total_count"]?.jsonPrimitive?.intOrNull ?: arr.size
            arr.forEach { el -> el.jsonObject["id"]?.jsonPrimitive?.longOrNull?.let(ids::add) }
            fetched += arr.size
            if (arr.isEmpty() || arr.size < 100 || fetched >= totalCount) break
            p++
        }
        return ids.toList()
    }

    private fun parseRepo(el: kotlinx.serialization.json.JsonElement): GitHubRepository? {
        val obj = el.jsonObject
        val id = obj["id"]?.jsonPrimitive?.longOrNull ?: return null
        val fullName = obj["full_name"]?.jsonPrimitive?.content ?: return null
        val cloneUrl = obj["clone_url"]?.jsonPrimitive?.content ?: return null
        if (!VaultCatalogStore.isValidGitHubRepositoryUrl(cloneUrl)) return null
        val isPrivate = obj["private"]?.jsonPrimitive?.booleanOrNull ?: false
        return GitHubRepository(id = id, fullName = fullName, cloneUrl = cloneUrl, isPrivate = isPrivate)
    }

    private suspend fun exchangeDeviceCode(clientId: String, deviceCode: String) = withContext(Dispatchers.IO) {
        val body = FormBody.Builder()
            .add("client_id", clientId)
            .add("device_code", deviceCode)
            .add("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
            .build()
        val req = Request.Builder()
            .url("${authBaseUrl.trimEnd('/')}/oauth/access_token")
            .header("Accept", "application/json")
            .post(body)
            .build()
        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("githubNetworkFailed:${resp.code}")
            json.parseToJsonElement(resp.body?.string().orEmpty()).jsonObject
        }
    }

    private suspend fun identifySession(
        accessToken: String,
        refreshToken: String?,
        expiresAt: Long?,
        provider: String,
    ): GitHubSession = withContext(Dispatchers.IO) {
        val user = apiGet("${apiBaseUrl.trimEnd('/')}/user", accessToken).jsonObject
        val login = user["login"]?.jsonPrimitive?.content.orEmpty()
        val userId = user["id"]?.jsonPrimitive?.longOrNull ?: 0L
        if (login.isEmpty() || userId <= 0L) throw IOException("githubAuthorizationFailed")
        GitHubSession(
            accessToken = accessToken,
            refreshToken = refreshToken,
            expiresAt = expiresAt,
            login = login,
            userId = userId,
            provider = provider,
        )
    }

    private fun apiGet(url: String, token: String): kotlinx.serialization.json.JsonElement {
        val req = Request.Builder()
            .url(url)
            .header("Accept", "application/vnd.github+json")
            .header("Authorization", "Bearer $token")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            if (resp.code == 401) throw IOException("githubAuthorizationExpired")
            if (!resp.isSuccessful) throw IOException("githubApiFailed:${resp.code}")
            return json.parseToJsonElement(resp.body?.string().orEmpty())
        }
    }
}
