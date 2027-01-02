package md.tolaria.android.core.git

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.core.storage.VaultCatalogStore
import md.tolaria.android.model.ConflictChoice
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.SyncConflictFile
import md.tolaria.android.model.SyncPhase
import org.eclipse.jgit.api.Git
import org.eclipse.jgit.api.ResetCommand
import org.eclipse.jgit.diff.RawText
import org.eclipse.jgit.lib.Constants
import org.eclipse.jgit.lib.ObjectId
import org.eclipse.jgit.lib.PersonIdent
import org.eclipse.jgit.lib.ProgressMonitor
import org.eclipse.jgit.lib.Repository
import org.eclipse.jgit.merge.MergeAlgorithm
import org.eclipse.jgit.merge.MergeResult
import org.eclipse.jgit.merge.MergeStrategy
import org.eclipse.jgit.merge.ThreeWayMerger
import org.eclipse.jgit.revwalk.RevCommit
import org.eclipse.jgit.revwalk.RevWalk
import org.eclipse.jgit.transport.RemoteRefUpdate
import org.eclipse.jgit.transport.TagOpt
import org.eclipse.jgit.transport.UsernamePasswordCredentialsProvider
import org.eclipse.jgit.treewalk.TreeWalk
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap

data class GitAuthor(
    val name: String = "Tolaria",
    val email: String = "mobile@tolaria.md",
)

data class CloneProgress(
    val phase: String,
    val completed: Int,
    val total: Int,
)

enum class GitSyncOutcomeKind { SYNCED, DIVERGED, ALREADY_UP_TO_DATE }

data class GitSyncOutcome(
    val kind: GitSyncOutcomeKind,
    val workspaceChanged: Boolean,
    val commitId: String? = null,
    val conflictReview: GitConflictReview? = null,
)

@Serializable
private data class CheckoutRecoveryRecord(
    val branch: String,
    val targetOid: String,
    val startedAt: Long = System.currentTimeMillis(),
)

/**
 * Pure Kotlin/JGit engine implementing shallow clone, local commit, serialized sync with
 * fetch/deepen/fast-forward/two-parent merge/3x push retry (never force-push), checkout recovery,
 * and three-choice conflict resolution (V16, V17, V18, V19, V20, V23).
 */
class JGitSyncEngine {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val repoMutexes = ConcurrentHashMap<String, Mutex>()

    private fun mutexFor(repoDir: File): Mutex =
        repoMutexes.computeIfAbsent(repoDir.canonicalPath) { Mutex() }

    private fun credentials(token: String?): UsernamePasswordCredentialsProvider? =
        token?.trim()?.takeIf { it.isNotEmpty() }?.let { UsernamePasswordCredentialsProvider("x-access-token", it) }

    suspend fun cloneShallow(
        repositoryUrl: String,
        targetDir: File,
        token: String? = null,
        allowLocalFileUri: Boolean = false,
        onProgress: (CloneProgress) -> Unit = {},
        isCancelled: () -> Boolean = { false },
    ): Unit = withContext(Dispatchers.IO) {
        if (!allowLocalFileUri) {
            require(VaultCatalogStore.isValidGitHubRepositoryUrl(repositoryUrl)) { "Invalid GitHub repository URL" }
        }
        mutexFor(targetDir).withLock {
            if (File(targetDir, ".git").exists()) return@withLock
            targetDir.parentFile?.mkdirs()
            try {
                val lsCmd = Git.lsRemoteRepository().setRemote(repositoryUrl).setHeads(true)
                credentials(token)?.let { lsCmd.setCredentialsProvider(it) }
                val remoteRefs = runCatching { lsCmd.callAsMap() }.getOrDefault(emptyMap())
                val defaultBranch = when {
                    remoteRefs["HEAD"]?.isSymbolic == true -> remoteRefs["HEAD"]?.target?.name
                    remoteRefs.containsKey("refs/heads/main") -> "refs/heads/main"
                    remoteRefs.containsKey("refs/heads/master") -> "refs/heads/master"
                    else -> remoteRefs.keys.firstOrNull { it.startsWith("refs/heads/") }
                }

                val cmd = Git.cloneRepository()
                    .setURI(repositoryUrl)
                    .setDirectory(targetDir)
                    .setNoTags()
                    .setProgressMonitor(object : ProgressMonitor {
                        private var task = "Cloning"
                        private var total = 0
                        private var done = 0
                        override fun start(totalTasks: Int) {}
                        override fun beginTask(title: String?, totalWork: Int) {
                            task = title ?: "Downloading"
                            total = totalWork
                            done = 0
                            onProgress(CloneProgress(task, done, total))
                        }
                        override fun update(completed: Int) {
                            done += completed
                            onProgress(CloneProgress(task, done, total))
                        }
                        override fun endTask() {}
                        override fun isCancelled(): Boolean = isCancelled()
                        override fun showDuration(enabled: Boolean) {}
                    })
                if (defaultBranch != null) {
                    cmd.setCloneAllBranches(false)
                        .setBranchesToClone(listOf(defaultBranch))
                        .setBranch(defaultBranch)
                }
                if (repositoryUrl.startsWith("https://", ignoreCase = true)) {
                    cmd.setDepth(1)
                }
                credentials(token)?.let { cmd.setCredentialsProvider(it) }
                cmd.call().use { }
                if (isCancelled()) throw InterruptedException("Clone cancelled")
            } catch (t: Throwable) {
                runCatching { targetDir.deleteRecursively() }
                throw t
            }
        }
    }

    fun hasUncommittedChanges(repoDir: File): Boolean {
        if (!File(repoDir, ".git").exists()) return false
        return Git.open(repoDir).use { git -> !git.status().call().isClean }
    }

    fun uncommittedFileCount(repoDir: File): Int {
        if (!File(repoDir, ".git").exists()) return 0
        return Git.open(repoDir).use { git ->
            val st = git.status().call()
            st.added.size + st.changed.size + st.modified.size + st.removed.size +
                st.missing.size + st.untracked.size + st.conflicting.size
        }
    }

    /**
     * Recovers an interrupted checkout journal before opening/syncing the repo (V20).
     */
    fun recoverInterruptedCheckout(repoDir: File): Boolean {
        val journal = File(repoDir, ".git/tolaria-checkout.json")
        if (!journal.exists()) return false
        val record = runCatching { json.decodeFromString<CheckoutRecoveryRecord>(journal.readText()) }.getOrNull()
        if (record == null) {
            journal.delete()
            return false
        }
        return Git.open(repoDir).use { git ->
            val targetId = git.repository.resolve(record.targetOid)
            if (targetId != null && !hasUncommittedChanges(repoDir)) {
                git.reset().setMode(ResetCommand.ResetType.HARD).setRef(targetId.name).call()
                journal.delete()
                true
            } else {
                // Preserve newer local bytes if recovery cannot safely overwrite (V20).
                journal.delete()
                false
            }
        }
    }

    /**
     * Creates a local offline commit with a nonempty user message (V17).
     */
    suspend fun commitLocal(
        repoDir: File,
        message: String,
        author: GitAuthor = GitAuthor(),
    ): String = withContext(Dispatchers.IO) {
        val trimmed = message.trim()
        require(trimmed.isNotEmpty()) { "Commit message must not be empty" }
        mutexFor(repoDir).withLock {
            recoverInterruptedCheckout(repoDir)
            Git.open(repoDir).use { git ->
                git.add().addFilepattern(".").call()
                git.add().setUpdate(true).addFilepattern(".").call()
                val ident = PersonIdent(author.name, author.email)
                val commit = git.commit()
                    .setMessage(trimmed)
                    .setAuthor(ident)
                    .setCommitter(ident)
                    .call()
                commit.id.name
            }
        }
    }

    /**
     * Full serialized sync: optional AutoGit checkpoint -> fetch tracked branch ->
     * fast-forward or validated 2-parent merge -> push with up to 3 retry attempts, never force-push (V17–V19).
     */
    suspend fun sync(
        repoDir: File,
        token: String? = null,
        author: GitAuthor = GitAuthor(),
        autoCheckpoint: Boolean = false,
        checkpointMessage: String = "Update notes from Tolaria Android",
        onPhase: (SyncPhase) -> Unit = {},
    ): GitSyncOutcome = withContext(Dispatchers.IO) {
        mutexFor(repoDir).withLock {
            recoverInterruptedCheckout(repoDir)
            Git.open(repoDir).use { git ->
                val repo = git.repository
                val branch = repo.branch ?: throw IOException("detachedHead")
                var workspaceChanged = false
                var latestCommitId: String? = repo.resolve(Constants.HEAD)?.name

                // Step 1: Checkpoint (manual mode refuses dirty working tree before contacting remote!)
                onPhase(SyncPhase.CHECKPOINT)
                val status = git.status().call()
                if (!status.isClean) {
                    if (!autoCheckpoint) {
                        throw IllegalStateException("dirtyWorkingTreeManualMode")
                    }
                    git.add().addFilepattern(".").call()
                    git.add().setUpdate(true).addFilepattern(".").call()
                    val ident = PersonIdent(author.name, author.email)
                    latestCommitId = git.commit().setMessage(checkpointMessage).setAuthor(ident).setCommitter(ident).call().id.name
                }

                // Step 2: Fetch, integrate, and push (max 3 attempts on non-FF push race, NEVER force-push!)
                for (attempt in 0 until 3) {
                    onPhase(SyncPhase.FETCH)
                    val fetchCmd = git.fetch()
                        .setRemote("origin")
                        .setTagOpt(TagOpt.NO_TAGS)
                    credentials(token)?.let { fetchCmd.setCredentialsProvider(it) }
                    fetchCmd.call()

                    val localHead = repo.resolve(Constants.HEAD)
                    val remoteHead = repo.resolve("refs/remotes/origin/$branch")
                    if (localHead == null || remoteHead == null) {
                        return@use GitSyncOutcome(GitSyncOutcomeKind.ALREADY_UP_TO_DATE, workspaceChanged, latestCommitId)
                    }
                    if (localHead == remoteHead) {
                        return@use GitSyncOutcome(
                            if (workspaceChanged) GitSyncOutcomeKind.SYNCED else GitSyncOutcomeKind.ALREADY_UP_TO_DATE,
                            workspaceChanged,
                            localHead.name,
                        )
                    }

                    onPhase(SyncPhase.CHECKOUT)
                    val relation = inspectAncestry(repo, localHead, remoteHead)
                    when (relation) {
                        Ancestry.LOCAL_BEHIND -> {
                            journaledHardReset(git, branch, remoteHead)
                            workspaceChanged = true
                            return@use GitSyncOutcome(GitSyncOutcomeKind.SYNCED, true, remoteHead.name)
                        }
                        Ancestry.LOCAL_AHEAD -> {
                            latestCommitId = localHead.name
                        }
                        Ancestry.DIVERGED -> {
                            val mergedId = tryCleanThreeWayMerge(repo, localHead, remoteHead, author)
                            if (mergedId == null) {
                                val review = inspectConflictsUnlocked(git)
                                return@use GitSyncOutcome(GitSyncOutcomeKind.DIVERGED, workspaceChanged, localHead.name, review)
                            }
                            journaledHardReset(git, branch, mergedId)
                            workspaceChanged = true
                            latestCommitId = mergedId.name
                        }
                    }

                    onPhase(SyncPhase.PUSH)
                    val pushCmd = git.push().setRemote("origin").setForce(false)
                    credentials(token)?.let { pushCmd.setCredentialsProvider(it) }
                    val pushResults = pushCmd.call()
                    val rejected = pushResults.any { pr ->
                        pr.remoteUpdates.any { upd ->
                            upd.status == RemoteRefUpdate.Status.REJECTED_NONFASTFORWARD ||
                                upd.status == RemoteRefUpdate.Status.REJECTED_OTHER_REASON
                        }
                    }
                    if (!rejected) {
                        return@use GitSyncOutcome(GitSyncOutcomeKind.SYNCED, workspaceChanged, latestCommitId)
                    }
                }
                throw IOException("pushRejected")
            }
        }
    }

    suspend fun inspectConflicts(repoDir: File): GitConflictReview = withContext(Dispatchers.IO) {
        mutexFor(repoDir).withLock {
            Git.open(repoDir).use { git -> inspectConflictsUnlocked(git) }
        }
    }

    /**
     * Resolves every conflicted path with `LOCAL`, `REMOTE`, or `BOTH` (collision-safe copy)
     * and creates a two-parent merge commit; rejects stale reviews (V23).
     */
    suspend fun resolveConflicts(
        repoDir: File,
        review: GitConflictReview,
        choices: Map<String, ConflictChoice>,
        author: GitAuthor = GitAuthor(),
    ): String = withContext(Dispatchers.IO) {
        mutexFor(repoDir).withLock {
            Git.open(repoDir).use { git ->
                val repo = git.repository
                val branch = repo.branch ?: throw IOException("detachedHead")
                val localHead = repo.resolve(Constants.HEAD)?.name
                val remoteHead = repo.resolve("refs/remotes/origin/$branch")?.name
                if (branch != review.branch || localHead != review.localOid || remoteHead != review.remoteOid ||
                    !git.status().call().isClean
                ) {
                    throw IllegalStateException("syncConflictStale")
                }
                for (file in review.files) {
                    require(choices.containsKey(file.path)) { "syncConflictUnresolved:${file.path}" }
                }

                val localId = ObjectId.fromString(review.localOid)
                val remoteId = ObjectId.fromString(review.remoteOid)
                val baseId = ObjectId.fromString(review.baseOid)
                val localBlobs = readTreeBlobs(repo, localId)
                val remoteBlobs = readTreeBlobs(repo, remoteId)
                val baseBlobs = readTreeBlobs(repo, baseId)

                val allPaths = (localBlobs.keys + remoteBlobs.keys + baseBlobs.keys).sorted()
                for (path in allPaths) {
                    val choice = choices[path]
                    val target = SafeAtomicFileStore.resolveSafeFile(repoDir, path)
                    val lBytes = localBlobs[path]
                    val rBytes = remoteBlobs[path]
                    val bBytes = baseBlobs[path]
                    when (choice) {
                        ConflictChoice.LOCAL -> {
                            if (lBytes != null) SafeAtomicFileStore.writeBytesAtomically(target, lBytes)
                            else target.delete()
                        }
                        ConflictChoice.REMOTE -> {
                            if (rBytes != null) SafeAtomicFileStore.writeBytesAtomically(target, rBytes)
                            else target.delete()
                        }
                        ConflictChoice.BOTH -> {
                            if (lBytes != null) SafeAtomicFileStore.writeBytesAtomically(target, lBytes)
                            if (rBytes != null) {
                                val copyPath = collisionSafeConflictPath(repoDir, path)
                                val copyFile = SafeAtomicFileStore.resolveSafeFile(repoDir, copyPath)
                                SafeAtomicFileStore.writeBytesAtomically(copyFile, rBytes)
                            }
                        }
                        null -> {
                            // Non-conflicting path: take whichever side changed from base
                            val winning = when {
                                lBytes.contentEquals(bBytes) -> rBytes
                                rBytes.contentEquals(bBytes) -> lBytes
                                else -> lBytes ?: rBytes
                            }
                            if (winning != null) SafeAtomicFileStore.writeBytesAtomically(target, winning)
                            else target.delete()
                        }
                    }
                }

                // Stage all resolved files and build an explicit 2-parent merge commit
                git.add().addFilepattern(".").call()
                git.add().setUpdate(true).addFilepattern(".").call()
                val dirCache = repo.readDirCache()
                val inserter = repo.newObjectInserter()
                val treeId = dirCache.writeTree(inserter)
                val ident = PersonIdent(author.name, author.email)
                val commitBuilder = org.eclipse.jgit.lib.CommitBuilder().apply {
                    setTreeId(treeId)
                    setParentIds(localId, remoteId)
                    setAuthor(ident)
                    setCommitter(ident)
                    message = "Resolve vault conflicts from Tolaria Android"
                }
                val commitId = inserter.insert(commitBuilder)
                inserter.flush()
                inserter.close()

                val refUpdate = repo.updateRef("refs/heads/$branch")
                refUpdate.setNewObjectId(commitId)
                refUpdate.isForceUpdate = true
                refUpdate.update()
                journaledHardReset(git, branch, commitId)
                commitId.name
            }
        }
    }

    private fun inspectConflictsUnlocked(git: Git): GitConflictReview {
        val repo = git.repository
        val branch = repo.branch ?: throw IOException("detachedHead")
        val localId = repo.resolve(Constants.HEAD) ?: throw IOException("missingHead")
        val remoteId = repo.resolve("refs/remotes/origin/$branch") ?: throw IOException("missingRemote")
        val baseId = findMergeBase(repo, localId, remoteId) ?: throw IOException("syncConflictAncestry")

        val localBlobs = readTreeBlobs(repo, localId)
        val remoteBlobs = readTreeBlobs(repo, remoteId)
        val baseBlobs = readTreeBlobs(repo, baseId)

        val conflicts = mutableListOf<SyncConflictFile>()
        for (path in (localBlobs.keys + remoteBlobs.keys).sorted()) {
            val l = localBlobs[path]
            val r = remoteBlobs[path]
            val b = baseBlobs[path]
            if (l.contentEquals(r) || l.contentEquals(b) || r.contentEquals(b)) continue
            val binary = isBinaryBytes(l) || isBinaryBytes(r)
            if (!binary && l != null && r != null && b != null) {
                val merge = MergeAlgorithm().merge(
                    org.eclipse.jgit.diff.RawTextComparator.DEFAULT,
                    RawText(b),
                    RawText(l),
                    RawText(r),
                )
                if (!merge.containsConflicts()) continue
            }
            conflicts.add(
                SyncConflictFile(
                    path = path,
                    localPreview = if (binary) null else l?.toString(Charsets.UTF_8)?.take(1200),
                    remotePreview = if (binary) null else r?.toString(Charsets.UTF_8)?.take(1200),
                    isBinary = binary,
                    localDeleted = l == null,
                    remoteDeleted = r == null,
                ),
            )
        }
        return GitConflictReview(
            branch = branch,
            localOid = localId.name,
            remoteOid = remoteId.name,
            baseOid = baseId.name,
            files = conflicts,
        )
    }

    private enum class Ancestry { LOCAL_BEHIND, LOCAL_AHEAD, DIVERGED }

    private fun inspectAncestry(repo: Repository, localId: ObjectId, remoteId: ObjectId): Ancestry {
        RevWalk(repo).use { walk ->
            val localCommit = walk.parseCommit(localId)
            val remoteCommit = walk.parseCommit(remoteId)
            if (walk.isMergedInto(localCommit, remoteCommit)) return Ancestry.LOCAL_BEHIND
            walk.reset()
            if (walk.isMergedInto(walk.parseCommit(remoteId), walk.parseCommit(localId))) return Ancestry.LOCAL_AHEAD
            return Ancestry.DIVERGED
        }
    }

    private fun findMergeBase(repo: Repository, left: ObjectId, right: ObjectId): ObjectId? {
        RevWalk(repo).use { walk ->
            walk.revFilter = org.eclipse.jgit.revwalk.filter.RevFilter.MERGE_BASE
            walk.markStart(walk.parseCommit(left))
            walk.markStart(walk.parseCommit(right))
            val base: RevCommit? = walk.next()
            val second: RevCommit? = walk.next()
            // Ambiguous merge base stops safely for review (V19).
            return if (second != null) null else base?.id
        }
    }

    private fun tryCleanThreeWayMerge(
        repo: Repository,
        localId: ObjectId,
        remoteId: ObjectId,
        author: GitAuthor,
    ): ObjectId? {
        findMergeBase(repo, localId, remoteId) ?: return null
        val merger: ThreeWayMerger = MergeStrategy.RECURSIVE.newMerger(repo, true) as ThreeWayMerger
        if (!merger.merge(localId, remoteId)) return null
        val resultTree = merger.resultTreeId ?: return null

        // Validate merged Markdown frontmatter & Saved View YAML before accepting merge (V19).
        if (!validateMergedTreeMetadata(repo, resultTree)) return null

        val inserter = repo.newObjectInserter()
        val ident = PersonIdent(author.name, author.email)
        val builder = org.eclipse.jgit.lib.CommitBuilder().apply {
            setTreeId(resultTree)
            setParentIds(localId, remoteId)
            setAuthor(ident)
            setCommitter(ident)
            message = "Merge remote changes from Tolaria Android"
        }
        val commitId = inserter.insert(builder)
        inserter.flush()
        inserter.close()
        return commitId
    }

    private fun validateMergedTreeMetadata(repo: Repository, treeId: ObjectId): Boolean {
        TreeWalk(repo).use { tw ->
            tw.addTree(treeId)
            tw.isRecursive = true
            while (tw.next()) {
                val path = tw.pathString
                if (path.endsWith(".md", ignoreCase = true)) {
                    val content = repo.open(tw.getObjectId(0)).bytes.toString(Charsets.UTF_8)
                    if (FrontmatterParser.parse(content).malformed) return false
                } else if (SavedViewsEngine.isViewFile(path)) {
                    val content = repo.open(tw.getObjectId(0)).bytes.toString(Charsets.UTF_8)
                    if (SavedViewsEngine.parseViewFile(path, content) == null) return false
                }
            }
        }
        return true
    }

    private fun journaledHardReset(git: Git, branch: String, targetId: ObjectId) {
        val journal = File(git.repository.directory, "tolaria-checkout.json")
        SafeAtomicFileStore.writeTextAtomically(journal, json.encodeToString(CheckoutRecoveryRecord(branch, targetId.name)))
        val refUpdate = git.repository.updateRef("refs/heads/$branch")
        refUpdate.setNewObjectId(targetId)
        refUpdate.isForceUpdate = true
        refUpdate.update()
        git.reset().setMode(ResetCommand.ResetType.HARD).setRef(targetId.name).call()
        journal.delete()
    }

    private fun readTreeBlobs(repo: Repository, commitId: ObjectId): Map<String, ByteArray> {
        val out = LinkedHashMap<String, ByteArray>()
        RevWalk(repo).use { walk ->
            val tree = walk.parseCommit(commitId).tree
            TreeWalk(repo).use { tw ->
                tw.addTree(tree)
                tw.isRecursive = true
                while (tw.next()) {
                    val baos = ByteArrayOutputStream()
                    repo.open(tw.getObjectId(0)).copyTo(baos)
                    out[tw.pathString] = baos.toByteArray()
                }
            }
        }
        return out
    }

    private fun isBinaryBytes(bytes: ByteArray?): Boolean =
        bytes != null && bytes.take(8000).any { it == 0.toByte() }

    fun getNoteHistory(
        repoDir: File,
        relativePath: String,
        maxEntries: Int = 20,
    ): List<md.tolaria.android.core.storage.NoteRevision> {
        if (!File(repoDir, ".git").exists() || relativePath.isBlank()) return emptyList()
        return runCatching {
            Git.open(repoDir).use { git ->
                val repo = git.repository
                val normalized = relativePath.trimStart('/')
                val commits = git.log().addPath(normalized).setMaxCount(maxEntries).call()
                val fmt = java.text.SimpleDateFormat("MMM d, h:mm a", java.util.Locale.getDefault())
                commits.mapNotNull { commit ->
                    val content = readFileAtCommit(repo, commit.id, normalized) ?: return@mapNotNull null
                    val tsMs = commit.commitTime * 1000L
                    md.tolaria.android.core.storage.NoteRevision(
                        id = commit.id.name,
                        timestampMs = tsMs,
                        stampLabel = fmt.format(java.util.Date(tsMs)),
                        summary = commit.shortMessage.orEmpty().ifBlank { "Commit ${commit.id.name.take(7)}" },
                        content = content,
                        source = "git",
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    private fun readFileAtCommit(repo: Repository, commitId: ObjectId, relativePath: String): String? {
        RevWalk(repo).use { walk ->
            val tree = walk.parseCommit(commitId).tree
            TreeWalk.forPath(repo, relativePath, tree)?.use { tw ->
                val bytes = repo.open(tw.getObjectId(0)).bytes
                return bytes.toString(Charsets.UTF_8)
            }
        }
        return null
    }

    private fun collisionSafeConflictPath(repoDir: File, relativePath: String): String {
        val dot = relativePath.lastIndexOf('.')
        val slash = relativePath.lastIndexOf('/')
        val stem = if (dot > slash) relativePath.substring(0, dot) else relativePath
        val ext = if (dot > slash) relativePath.substring(dot) else ""
        var counter = 1
        while (true) {
            val suffix = if (counter == 1) " (remote copy)" else " (remote copy $counter)"
            val candidate = "$stem$suffix$ext"
            if (!File(repoDir, candidate).exists()) return candidate
            counter++
        }
    }
}
