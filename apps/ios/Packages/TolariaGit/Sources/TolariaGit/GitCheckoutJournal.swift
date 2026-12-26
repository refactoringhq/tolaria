import CLibgit2
import Foundation

/// Shared with the React Native client so an upgrade can finish an interrupted fast-forward.
private struct GitCheckoutJournal: Codable {
    let version: Int
    let branch: String
    let before: String
    let target: String

    init(branch: String, before: git_oid, target: git_oid) {
        version = 1
        self.branch = branch
        self.before = gitID(before)
        self.target = gitID(target)
    }

    static func read(from file: URL) throws -> Self? {
        guard let kind = try GitPaths.itemKind(file) else { return nil }
        guard kind == .typeRegular,
              let data = try? Data(contentsOf: file),
              let intent = try? JSONDecoder().decode(Self.self, from: data),
              intent.version == 1 else { throw GitFailure.unsafeRepository }
        return intent
    }

    func verify(repo: GitRepository) throws -> (before: git_oid, target: git_oid) {
        guard try repo.currentBranch() == branch else { throw GitFailure.unsafeRepository }
        let type = git_repository_oid_type(repo.raw)
        var old = try parse(before, type: type)
        var new = try parse(target, type: type)
        guard git_graph_descendant_of(repo.raw, &new, &old) == 1 else { throw GitFailure.unsafeRepository }
        return (old, new)
    }

    private func parse(_ text: String, type: git_oid_t) throws -> git_oid {
        var result = git_oid()
        guard git_oid_from_string(&result, text, type) == 0, gitID(result) == text else {
            throw GitFailure.unsafeRepository
        }
        return result
    }
}

extension GitRepository {
    private var checkoutFile: URL { root.appending(path: ".git/tolaria-checkout.json") }

    func recoverCheckout() throws {
        guard let journal = try GitCheckoutJournal.read(from: checkoutFile) else { return }
        let tips = try journal.verify(repo: self)
        let head = gitID(try reference("HEAD"))
        if head == journal.target {
            try FileManager.default.removeItem(at: checkoutFile)
            return
        }
        guard head == journal.before else { throw GitFailure.unsafeRepository }
        try publish(branch: journal.branch, before: tips.before, target: tips.target, recovering: true)
    }

    func advance(_ history: GitHistory, to target: git_oid) throws {
        try ensureClean()
        try publish(branch: history.branch, before: history.local, target: target, recovering: false)
    }

    private func publish(branch: String, before: git_oid, target: git_oid, recovering: Bool) throws {
        let handle = try Self.open(root, forCheckout: true)
        defer { git_repository_free(handle) }
        var destination = target
        var object: OpaquePointer?
        try checkGit(git_commit_lookup(&object, handle, &destination))
        defer { git_commit_free(object) }
        var original: OpaquePointer?
        try checkGit(git_repository_head(&original, raw))
        defer { git_reference_free(original) }
        try verifyHead(before, branch: branch)
        let checks = try GitCheckoutCheck(repo: self, before: before, after: destination)
        try checks.verify(recovering: recovering)
        let additions = try recovering ? GitRecoveredAdditions(checks: checks, before: before, target: target) : nil
        try checkout(object, preview: true, additions: additions)
        if !recovering {
            let journal = GitCheckoutJournal(branch: branch, before: before, target: destination)
            try JSONEncoder().encode(journal).write(to: checkoutFile, options: .atomic)
        }
        try checkout(object, preview: false, additions: additions)
        try additions?.publish(in: handle)
        try reloadIndex()
        var updated: OpaquePointer?
        try checkGit(git_reference_set_target(&updated, original, &destination, "Sync"))
        git_reference_free(updated)
        try FileManager.default.removeItem(at: checkoutFile)
    }

    private func reloadIndex() throws {
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        try checkGit(git_index_read(index, 1))
    }

    private func checkout(_ object: OpaquePointer?, preview: Bool, additions: GitRecoveredAdditions?) throws {
        var options = git_checkout_options()
        try checkGit(git_checkout_options_init(&options, UInt32(GIT_CHECKOUT_OPTIONS_VERSION)))
        options.checkout_strategy = GIT_CHECKOUT_SAFE.rawValue | GIT_CHECKOUT_DONT_OVERWRITE_IGNORED.rawValue
        options.baseline_index = additions?.baseline
        if preview || additions != nil { options.checkout_strategy |= GIT_CHECKOUT_DONT_WRITE_INDEX.rawValue }
        if preview { options.checkout_strategy |= GIT_CHECKOUT_DRY_RUN.rawValue }
        try checkGit(git_checkout_tree(nil, object, &options))
    }
}
