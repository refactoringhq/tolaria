package md.tolaria.android.core

import kotlinx.coroutines.test.runTest
import md.tolaria.android.core.git.AutoGitScheduler
import md.tolaria.android.core.git.GitAuthor
import md.tolaria.android.core.git.GitHubAuthClient
import md.tolaria.android.core.git.GitHubSessionStore
import md.tolaria.android.core.git.GitSyncOutcomeKind
import md.tolaria.android.core.git.JGitSyncEngine
import md.tolaria.android.core.git.SessionCipher
import md.tolaria.android.core.telemetry.PostHogTelemetryClient
import md.tolaria.android.core.telemetry.SanitizedCrashReporter
import md.tolaria.android.core.telemetry.TelemetryMetadata
import md.tolaria.android.core.telemetry.UpdateDiagnosticsFactory
import md.tolaria.android.model.ConflictChoice
import md.tolaria.android.model.GitHubSession
import md.tolaria.android.model.ReleaseChannel
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.eclipse.jgit.api.Git
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/**
 * Tests real Git clone/commit/sync/merge/conflict-resolution with local bare repositories (V16–V23),
 * GitHub App Device OAuth & installation repos via MockWebServer (V14–V15), AutoGit backoff (V25–V26),
 * and strict opt-in PostHog + sanitized Sentry envelopes (V29–V31).
 */
class GitSyncAndTelemetryTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun jgitCloneManualCommitFastForwardMergeAndConflictResolution() = runTest {
        val bareDir = tempFolder.newFolder("remote.git")
        Git.init().setBare(true).setDirectory(bareDir).setInitialBranch("main").call().close()

        // Seed remote from a helper checkout
        val seedDir = tempFolder.newFolder("seed")
        Git.cloneRepository().setURI(bareDir.toURI().toString()).setDirectory(seedDir).call().use { git ->
            File(seedDir, "shared.md").writeText("---\ntype: Note\n---\n# Shared\nLine 1\n")
            File(seedDir, "a.md").writeText("# A\n")
            git.add().addFilepattern(".").call()
            git.commit().setMessage("Initial commit").call()
            git.push().setRemote("origin").call()
        }

        val engine = JGitSyncEngine()
        val deviceA = File(tempFolder.root, "deviceA")
        val deviceB = File(tempFolder.root, "deviceB")

        // Shallow clone (V16)
        engine.cloneShallow(bareDir.toURI().toString(), deviceA, allowLocalFileUri = true)
        engine.cloneShallow(bareDir.toURI().toString(), deviceB, allowLocalFileUri = true)
        assertTrue(File(deviceA, "shared.md").exists())

        // Manual Git refuses dirty working tree before contacting remote (V17)
        File(deviceA, "a.md").writeText("# A edited locally\n")
        assertTrue(runCatching { engine.sync(deviceA, autoCheckpoint = false) }.isFailure)

        // Manual local commit & sync push (V17, V19)
        val commitId = engine.commitLocal(deviceA, "Edit A locally", GitAuthor("Luca", "luca@tolaria.md"))
        assertEquals(40, commitId.length)
        val pushOutcome = engine.sync(deviceA, autoCheckpoint = false)
        assertEquals(GitSyncOutcomeKind.SYNCED, pushOutcome.kind)

        // Independent edit on Device B merges cleanly with BOTH parents (V19)
        File(deviceB, "b.md").writeText("# B from second device\n")
        engine.commitLocal(deviceB, "Add B")
        val mergeOutcome = engine.sync(deviceB, autoCheckpoint = false)
        assertEquals(GitSyncOutcomeKind.SYNCED, mergeOutcome.kind)
        assertTrue(File(deviceB, "a.md").readText().contains("A edited locally"))
        assertTrue(File(deviceB, "b.md").exists())

        // Sync Device A fast-forwards to get b.md
        val ffOutcome = engine.sync(deviceA, autoCheckpoint = false)
        assertEquals(GitSyncOutcomeKind.SYNCED, ffOutcome.kind)
        assertTrue(File(deviceA, "b.md").exists())

        // Divergent conflicting edits on shared.md -> DIVERGED with review -> resolve with BOTH (V23)
        File(deviceA, "shared.md").writeText("---\ntype: Note\n---\n# Shared\nDevice A edit\n")
        engine.commitLocal(deviceA, "Device A change")
        engine.sync(deviceA, autoCheckpoint = false)

        File(deviceB, "shared.md").writeText("---\ntype: Note\n---\n# Shared\nDevice B edit\n")
        engine.commitLocal(deviceB, "Device B change")
        val conflictOutcome = engine.sync(deviceB, autoCheckpoint = false)
        assertEquals(GitSyncOutcomeKind.DIVERGED, conflictOutcome.kind)
        val review = conflictOutcome.conflictReview!!
        assertEquals(listOf("shared.md"), review.files.map { it.path })

        val resolvedCommit = engine.resolveConflicts(deviceB, review, mapOf("shared.md" to ConflictChoice.BOTH))
        assertEquals(40, resolvedCommit.length)
        assertTrue(File(deviceB, "shared.md").readText().contains("Device B edit"))
        assertTrue(File(deviceB, "shared (remote copy).md").readText().contains("Device A edit"))

        // Stale conflict review must be rejected (V23)
        assertTrue(runCatching { engine.resolveConflicts(deviceB, review, mapOf("shared.md" to ConflictChoice.LOCAL)) }.isFailure)
    }

    @Test
    fun githubDeviceAuthInstallationReposAndEncryptedSessionWork() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val base = server.url("").toString().trimEnd('/')
            val client = GitHubAuthClient(authBaseUrl = "$base/login", apiBaseUrl = "$base/api")

            // 1. Begin device code
            server.enqueue(
                MockResponse().setBody(
                    """{"device_code":"dev123","user_code":"ABCD-1234","verification_uri":"https://github.com/login/device","expires_in":900,"interval":5}""",
                ),
            )
            val code = client.beginDeviceSignIn("Iv23lik8DTFcmSSOl6Jn")
            assertEquals("ABCD-1234", code.userCode)

            // 2. Poll: pending -> token -> /user
            server.enqueue(MockResponse().setBody("""{"error":"authorization_pending"}"""))
            server.enqueue(MockResponse().setBody("""{"access_token":"ghu_test","refresh_token":"ghr_test","expires_in":28800}"""))
            server.enqueue(MockResponse().setBody("""{"id":42,"login":"luca"}"""))

            val session = client.pollDeviceSignIn("Iv23lik8DTFcmSSOl6Jn", code, sleeper = {})
            assertEquals("luca", session.login)
            assertEquals("github-app", session.provider)

            // 3. Installation-scoped repository list (V15)
            server.enqueue(MockResponse().setBody("""{"total_count":1,"installations":[{"id":77}]}"""))
            server.enqueue(
                MockResponse().setBody(
                    """{"total_count":1,"repositories":[{"id":9,"full_name":"luca/vault","clone_url":"https://github.com/luca/vault.git","private":true}]}""",
                ),
            )
            val repos = client.listRepositories(session)
            assertEquals(1, repos.size)
            assertEquals("luca/vault", repos.first().fullName)
            assertTrue(repos.first().isPrivate)

            // 4. Encrypted session store roundtrip outside vault (V14)
            val storeRoot = tempFolder.newFolder("creds")
            val xorCipher = object : SessionCipher {
                override fun encrypt(plain: ByteArray) = plain.map { (it.toInt() xor 0x5A).toByte() }.toByteArray()
                override fun decrypt(encrypted: ByteArray) = encrypt(encrypted)
            }
            val sessionStore = GitHubSessionStore(storeRoot, xorCipher)
            sessionStore.save(session)
            assertEquals(session, sessionStore.load())
            sessionStore.clear()
            assertEquals(null, sessionStore.load())

            // 5. Partial installation failure resilience + deduplication + zero installations count
            server.enqueue(MockResponse().setBody("""{"total_count":2,"installations":[{"id":77},{"id":88}]}"""))
            server.enqueue(MockResponse().setResponseCode(403).setBody("""{"message":"Forbidden"}"""))
            server.enqueue(
                MockResponse().setBody(
                    """{"total_count":2,"repositories":[{"id":9,"full_name":"luca/vault","clone_url":"https://github.com/luca/vault.git","private":true},{"id":9,"full_name":"luca/vault","clone_url":"https://github.com/luca/vault.git","private":true}]}""",
                ),
            )
            val detailed = client.listRepositoriesDetailed(session)
            assertEquals(2, detailed.installationsCount)
            assertEquals(1, detailed.repositories.size)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun githubRepositoryUrlNormalizationAcceptsHttpShorthandAndRejectsUnsafeUrls() {
        assertEquals(
            "https://github.com/refactoringhq/refactoring-vault.git",
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("http://github.com/refactoringhq/refactoring-vault"),
        )
        assertEquals(
            "https://github.com/refactoringhq/refactoring-vault.git",
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("https://github.com/refactoringhq/refactoring-vault/"),
        )
        assertEquals(
            "https://github.com/refactoringhq/refactoring-vault.git",
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("github.com/refactoringhq/refactoring-vault"),
        )
        assertEquals(
            "https://github.com/refactoringhq/refactoring-vault.git",
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("refactoringhq/refactoring-vault"),
        )
        assertEquals(
            null,
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("https://secret@github.com/owner/repo"),
        )
        assertEquals(
            null,
            md.tolaria.android.core.storage.VaultCatalogStore.normalizeGitHubRepositoryUrl("https://gitlab.com/owner/repo"),
        )
    }

    @Test
    fun telemetryOptInPrivacyAndAutoGitBackoffMatchSpec() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val base = server.url("").toString().trimEnd('/')
            val meta = TelemetryMetadata(platform = "android", deviceFamily = "phone", version = "0.2.0", build = "7", channel = "stable", distribution = "play")
            val posthog = PostHogTelemetryClient("phc_test", base, meta, sessionId = "ephemeral-1")

            // Off by default (V29)
            assertFalse(posthog.captureSync("note_created"))
            assertEquals(0, server.requestCount)

            // Opt-in sends attributed event without PII
            server.enqueue(MockResponse().setResponseCode(200))
            posthog.setEnabled(true)
            assertTrue(posthog.captureSync("note_created"))
            val req = server.takeRequest()
            assertEquals("/i/v0/e/", req.path)
            val body = req.body.readUtf8()
            assertTrue(body.contains("\"platform\":\"android\""))
            assertTrue(body.contains("\"\$geoip_disable\":true"))
            assertTrue(body.contains("\"\$process_person_profile\":false"))

            // Revoke cuts off immediately
            posthog.setEnabled(false)
            assertFalse(posthog.captureSync("note_created"))
            assertEquals(1, server.requestCount)

            // Crash reporting strips private message & sends breadcrumb-free envelope (V30)
            val dsn = "http://pub@${server.hostName}:${server.port}/1"
            val crash = SanitizedCrashReporter(dsn, meta)
            assertFalse(crash.captureSync(IllegalStateException("Private note secret content")))
            server.enqueue(MockResponse().setResponseCode(200))
            crash.setEnabled(true)
            assertTrue(crash.captureSync(IllegalStateException("Private note secret content"), "workspace"))
            val crashReq = server.takeRequest()
            val crashBody = crashReq.body.readUtf8()
            assertTrue(crashBody.contains("Mobile application error"))
            assertFalse(crashBody.contains("Private note secret content"))
            assertFalse(crashBody.contains("breadcrumbs"))

            // AutoGit exponential backoff 30s -> 60s -> 120s -> 240s -> 300s cap (V26)
            val scheduler = AutoGitScheduler(this, { false }, { false })
            assertEquals(30_000L, scheduler.nextBackoffMs(1))
            assertEquals(60_000L, scheduler.nextBackoffMs(2))
            assertEquals(120_000L, scheduler.nextBackoffMs(3))
            assertEquals(240_000L, scheduler.nextBackoffMs(4))
            assertEquals(300_000L, scheduler.nextBackoffMs(5))

            // Channel preference remains distinct from installed build identity (V31)
            val diag = UpdateDiagnosticsFactory.create("0.2.0", 7, "stable", ReleaseChannel.ALPHA, "play")
            assertEquals(ReleaseChannel.STABLE, diag.runningChannel)
            assertEquals(ReleaseChannel.ALPHA, diag.selectedChannel)
            assertNotNull(diag.statusMessage)
        } finally {
            server.shutdown()
        }
    }
}
