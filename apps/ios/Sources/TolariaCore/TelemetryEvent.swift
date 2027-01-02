/// A private initializer keeps filenames, queries, arbitrary event names and URLs out of this API.
struct TelemetryEvent: Sendable {
    let name: String
    let values: [String: String]

    private init(_ name: String, _ values: [String: String] = [:]) {
        self.name = name
        self.values = values
    }

    static let noteAutoNamed = Self("mobile_note_auto_named")
    static let selectionFavorites = Self("mobile_selection_favorites_changed")
    static let selectionMoved = Self("mobile_selection_moved")
    static let trashRestored = Self("mobile_trash_restored")
    static let trashPurged = Self("mobile_trash_purged")
    static let markdownImported = Self("mobile_markdown_imported")
    static let noteCreated = Self("note_created")
    static let noteDeleted = Self("note_deleted")
    static let fileDeleted = Self("mobile_file_deleted")
    static let csvColumnAdded = Self("mobile_csv_column_added")
    static let csvFormatted = Self("mobile_csv_formatted")
    static let pdfPaperChanged = Self("mobile_pdf_paper_changed")
    static let draftExported = Self("mobile_draft_export_previewed")
    static let historyViewed = Self("mobile_edit_history_viewed")
    static let csvEdited = Self("mobile_csv_edited")
    static let preferencesRecovered = Self("mobile_vault_preferences_recovered")
    static let vaultOpened = Self("vault_opened")
    static let vaultSwitched = Self("vault_switched")
    static let searchUsed = Self("search_used")
    static let accountBrowserOpened = Self("mobile_account_browser_opened")
    static let sharedBrowserOpened = Self("mobile_shared_browser_opened")
    static let basesToggled = Self("mobile_bases_toggled")
    static let vaultReplaced = Self("mobile_vault_replaced")
    static let commitMade = Self("commit_made")
    static let startupPreview = Self("mobile_startup_preview_used")
    static let cancelClone = Self("mobile_git_clone_cancel_requested")
    static let installationsOpened = Self("mobile_github_installations_opened")

    enum Preview: String { case image, pdf }
    enum Swipe: String { case favorite, archive, organize, delete }
    enum Tool: String {
        case find, replace, slash, filename, relationship, copyMarkdown
        case versions, restoreCopy, restoreVersion, compareNotes, retargetLink
    }
    enum Link: String { case external, wikilink }
    enum Git: String { case commit, sync, autoSync, resolveConflicts, pulse, restoreVersion }
    enum Folder: String { case sync, resolveConflicts, reconnect }
    enum Stage: String { case picker, importFolder = "import", catalog, prepare }
    enum VaultKind: String { case local, git, folder }
    enum Catalog: String { case add, switchVault = "switch", forget }
    enum Storage: String { case local, git }
    enum Provider: String { case oauth, gitHubApp = "github-app" }
    enum Setting: String {
        case theme, uiScale, autoGit, autoRename, vaultSlug
        case organizeExplicitly, advanceAfterFiling, exportFolder, fileExclusions
    }
    enum Recovery: String { case contentProcessTerminated, renderProcessGone, initialContentSyncFailed }
    enum Update: String { case idle, checking, downloading, ready, current, unavailable, failed, restarting }
    enum Outcome: String {
        case opened
        case unknownVault = "unknown_vault"
        case ambiguousVault = "ambiguous_vault"
        case missingFile = "missing_file"
        case unavailableVault = "unavailable_vault"
    }

    static func preview(_ kind: Preview, opened: Bool) -> Self {
        Self(opened ? "file_preview_opened" : "file_preview_failed", ["preview_kind": kind.rawValue])
    }

    static func swipe(_ action: Swipe) -> Self {
        Self("mobile_note_swipe_used", ["action": action.rawValue])
    }

    static func editor(_ tool: Tool) -> Self {
        Self("mobile_editor_tool_opened", ["tool": tool.rawValue])
    }

    static func timestamp(_ kind: MarkdownTimestamp) -> Self {
        Self("mobile_editor_timestamp_inserted", ["kind": kind.rawValue])
    }

    static func link(_ kind: Link) -> Self {
        Self("mobile_note_link_activated", ["kind": kind.rawValue])
    }

    static func noteWidth(_ choice: NoteWidth?) -> Self {
        Self("mobile_note_width_changed", ["width": choice?.rawValue ?? "default"])
    }

    static func task(checked: Bool) -> Self {
        Self("mobile_note_task_toggled", ["state": checked ? "checked" : "unchecked"])
    }

    static func deepLink(_ outcome: Outcome) -> Self {
        Self("mobile_deep_link_opened", ["outcome": outcome.rawValue])
    }

    static func git(_ operation: Git) -> Self {
        Self("mobile_git_operation_requested", ["operation": operation.rawValue])
    }

    static func folder(_ operation: Folder) -> Self {
        Self("mobile_folder_sync_requested", ["operation": operation.rawValue])
    }

    static func folderFailed(_ stage: Stage) -> Self {
        Self("mobile_folder_open_failed", ["stage": stage.rawValue])
    }

    static let vaultRetry = Self("mobile_vault_startup_retried")
    static let startupKeepBoth = Self("mobile_vault_startup_keep_both_requested")
    enum NoticeAction: String { case review, dismiss }

    static func conflictNotice(_ action: NoticeAction) -> Self {
        Self("mobile_sync_conflict_notice_used", ["action": action.rawValue])
    }

    static func vaultCreated(_ kind: VaultKind) -> Self {
        Self("mobile_vault_created", ["kind": kind.rawValue])
    }

    static func catalog(_ action: Catalog, kind: Storage) -> Self {
        Self("mobile_vault_catalog_used", ["action": action.rawValue, "kind": kind.rawValue])
    }

    static func authorized(_ provider: Provider) -> Self {
        Self("mobile_github_auth_completed", ["provider": provider.rawValue])
    }

    static func recovery(_ reason: Recovery) -> Self {
        Self("mobile_editor_recovery_requested", ["reason": reason.rawValue])
    }

    static func update(_ channel: MobileSettings.Channel, outcome: Update) -> Self {
        Self("mobile_update_channel_selected", ["channel": channel.rawValue, "outcome": outcome.rawValue])
    }

    static func releaseInstallation(_ status: ReleaseCatalog.Installation) -> Self {
        Self("mobile_release_installation", ["outcome": status.rawValue])
    }

    static func releaseCheck(_ channel: MobileSettings.Channel, phase: ReleaseChecks.Phase) -> Self {
        Self("mobile_release_check", ["channel": channel.rawValue, "outcome": phase.rawValue])
    }

    static func setting(_ setting: Setting) -> Self {
        Self("mobile_setting_changed", ["setting": setting.rawValue])
    }

    static func changes(from current: MobileSettings, to next: MobileSettings) -> [Self] {
        var result = [Self]()
        if current.theme != next.theme {
            result.append(Self("theme_mode_changed", ["mode": next.theme.rawValue]))
            result.append(.setting(.theme))
        }
        if current.uiScale != next.uiScale { result.append(.setting(.uiScale)) }
        if current.autoRename != next.autoRename { result.append(.setting(.autoRename)) }
        if current.autoGit != next.autoGit { result.append(.setting(.autoGit)) }
        if current.updateChannel != next.updateChannel {
            let outcome: Update = ReleaseCatalog.installed == nil ? .unavailable : .idle
            result.append(.update(next.updateChannel, outcome: outcome))
        }
        return result
    }
}

extension TelemetryEvent {
    enum Failure: String {
        case network, denied, timeout, unknown

        init(account error: Error) {
            switch error as? GitHubError {
            case .denied, .expired: self = .denied
            case .network: self = .network
            case .timeout: self = .timeout
            default: self = .unknown
            }
        }
    }
    enum SignIn { case success, cancelled, failed(Failure) }
    enum Clone { case success, cancelled, failed(Failure, Phase) }
    enum Phase: String {
        case repository
        case packDownload = "pack-download"
        case packIndex = "pack-index"
        case checkout = "checkout-write"

        var code: String {
            switch self {
            case .repository: "cloneRepositoryFailed"
            case .packDownload: "clonePackDownloadFailed"
            case .packIndex: "clonePackIndexFailed"
            case .checkout: "cloneCheckoutWriteFailed"
            }
        }
    }

    enum Duration: String {
        case under10s = "<10s"
        case seconds10To30 = "10-30s"
        case seconds30To120 = "30-120s"
        case minutes2To10 = "2-10m"
        case over10m = ">10m"

        init(seconds: Double) {
            switch seconds {
            case ..<10: self = .under10s
            case ..<30: self = .seconds10To30
            case ..<120: self = .seconds30To120
            case ..<600: self = .minutes2To10
            default: self = .over10m
            }
        }
    }

    static func signIn(_ result: SignIn) -> Self {
        let name = "mobile_github_sign_in_completed"
        switch result {
        case .success: return Self(name, ["outcome": "success"])
        case .cancelled: return Self(name, ["outcome": "cancelled"])
        case .failed(let reason): return Self(name, ["outcome": "failed", "failure_kind": reason.rawValue])
        }
    }

    static func clone(_ result: Clone, duration: Duration) -> Self {
        var values = ["duration_bucket": duration.rawValue]
        switch result {
        case .success: values["outcome"] = "success"
        case .cancelled: values["outcome"] = "cancelled"
        case .failed(let reason, let phase):
            values["outcome"] = "failed"
            values["failure_kind"] = reason.rawValue
            values["failure_phase"] = phase.rawValue
            values["error_code"] = phase.code
        }
        return Self("mobile_git_clone_completed", values)
    }
}
