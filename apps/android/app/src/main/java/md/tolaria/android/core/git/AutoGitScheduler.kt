package md.tolaria.android.core.git

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import md.tolaria.android.core.storage.SettingsStore
import md.tolaria.android.core.storage.SyncLedgerStore
import md.tolaria.android.core.storage.VaultCatalogStore
import java.util.concurrent.TimeUnit

/**
 * AutoGit foreground scheduler (30s idle delay, 2-minute foreground poll, exponential backoff
 * 30s..5m on transient transport errors) + WorkManager durable deferred background sync (V25, V26, V27).
 */
class AutoGitScheduler(
    private val scope: CoroutineScope,
    private val isEligible: () -> Boolean,
    private val runSync: suspend () -> Boolean,
) {
    private var idleJob: Job? = null
    private var pollJob: Job? = null
    private var retryJob: Job? = null
    private var consecutiveFailures: Int = 0

    fun onVaultEdited() {
        idleJob?.cancel()
        idleJob = scope.launch {
            delay(IDLE_DELAY_MS)
            attemptSync()
        }
    }

    fun startForegroundPolling() {
        if (pollJob?.isActive == true) return
        pollJob = scope.launch {
            while (true) {
                delay(FOREGROUND_POLL_MS)
                attemptSync()
            }
        }
    }

    fun stopForegroundPolling() {
        pollJob?.cancel()
        idleJob?.cancel()
        retryJob?.cancel()
    }

    fun nextBackoffMs(failureCount: Int): Long {
        if (failureCount <= 0) return INITIAL_BACKOFF_MS
        val shift = (failureCount - 1).coerceAtMost(4)
        return minOf(INITIAL_BACKOFF_MS * (1L shl shift), MAX_BACKOFF_MS)
    }

    suspend fun attemptSync() {
        if (!isEligible()) return
        val ok = runCatching { runSync() }.getOrDefault(false)
        if (ok) {
            consecutiveFailures = 0
            retryJob?.cancel()
        } else {
            consecutiveFailures += 1
            val wait = nextBackoffMs(consecutiveFailures)
            retryJob?.cancel()
            retryJob = scope.launch {
                delay(wait)
                attemptSync()
            }
        }
    }

    companion object {
        const val IDLE_DELAY_MS = 30_000L
        const val FOREGROUND_POLL_MS = 120_000L
        const val INITIAL_BACKOFF_MS = 30_000L
        const val MAX_BACKOFF_MS = 300_000L

        /**
         * Enqueues a WorkManager deferred sync strictly when AutoGit is opted in.
         * Manual Git NEVER commits silently on background departure (V27).
         */
        fun enqueueDeferredAutoSync(context: Context, autoGitEnabled: Boolean) {
            if (!autoGitEnabled) return
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = OneTimeWorkRequestBuilder<AutoGitBackgroundWorker>()
                .setConstraints(constraints)
                .setInitialDelay(5, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork("tolaria_autogit_deferred", ExistingWorkPolicy.KEEP, req)
        }
    }
}

class AutoGitBackgroundWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val root = applicationContext.filesDir
        val settings = SettingsStore(root).read()
        if (!settings.autoGit) return Result.success()

        val catalogStore = VaultCatalogStore(root)
        val active = runCatching { catalogStore.read().activeSummary() }.getOrNull() ?: return Result.success()
        if (!active.isGit) return Result.success()

        val session = GitHubSessionStore(root).load()
        val syncEngine = JGitSyncEngine()
        val ledger = SyncLedgerStore(root).also { it.load() }
        val repoDir = catalogStore.vaultDirectory(active)
        val captured = ledger.get(active.id).pendingPaths

        return runCatching {
            val outcome = syncEngine.sync(
                repoDir = repoDir,
                token = session?.accessToken,
                autoCheckpoint = true,
            )
            if (outcome.kind != GitSyncOutcomeKind.DIVERGED) {
                ledger.acknowledgeSynced(active.id, captured, outcome.commitId)
            }
            Result.success()
        }.getOrElse {
            Result.retry()
        }
    }
}
