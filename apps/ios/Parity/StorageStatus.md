# Storage and sync implementation

[Requirements and React Native sources](Storage.md) · [Swift app](../App/) · [Vault code](../Sources/TolariaCore/) · [Git package](../Packages/TolariaGit/) · [Shared Files code](../../mobile/modules/tolaria-workspace-access/ios/)

This is a source comparison against mobile revision `b258dfdb1a`. Each row describes code paths and known limits. Signed upgrades, real file providers, GitHub accounts, privacy controls and delivery require separate verification.

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| V01 | `project.yml`, `VaultCatalog`, `VaultListStore`, `GitHubKeychain` | The development identity isolates app data. Roots are relative to the current container. A signed upgrade must prove prior settings, bookmarks, sessions and active selection survive. |
| V02 | `VaultStarter`, `VaultStore` | A bundled manifest and file digests protect the writable offline starter and keep later launches from replacing user edits. |
| V03 | `VaultStarter`, `VaultStore.load` | Marker and staging recovery distinguish an empty catalog from a fresh install. Ambiguous or unregistered data still leads to a generic recovery message. |
| V04 | `VaultCatalogFile`, `Workspace.start` | Validates primary, pending and backup catalogs, identities and active pointers. A failed active root can return to vault selection. |
| V05 | `StartupPreview`, `StartupScreen`, `Workspace.read` | Queues a note or creation until the live index is ready. The preview covers up to 10,000 notes in Inbox, All Notes and Archive. |
| V06 | `VaultSwitch`, `VaultOpening`, `WorkspaceGit.activate` | Validates a target before switching. The current draft is flushed before the switch, and failed preparation retains the current selection. |
| V07 | `ManagedVaults.alias`, `VaultLinks` | Uses the mobile slug rules and a six-character suffix derived from the stable vault ID when names collide. Aliases preserve vault identity. |
| V08 | `CheckoutRemoval`, `CheckoutCleanup`, `SyncHistory` | Separates removing a listing from erasing a managed Git download. Shows local risk, rechecks pending writes and recovers interruptions during cleanup of files, history and cached paths. |
| V09 | `VaultManager`, `VaultStore.linkFolder`, `LinkedWorkspaceStore` | Picker, security scope, bookmark and working copy are present. Picker failures and cancellation have the same visible result. Recovery for a revoked bookmark needs provider testing. |
| V10 | `LinkedWorkspacePlan`, `LinkedWorkspaceSession` | Uses the existing coordinated three-way comparison, exclusions, collision checks and baseline publication. |
| V11 | `VaultOpening`, `VaultDisk`, `VaultOperations`, `SyncReplay` | Replays shared text and entry journals and native operation plans. Recovered paths feed the pending history. |
| V12 | `ListRequests`, `ListAdmission`, `WorkspaceOperations` | Queues flag, deletion and bulk gestures per vault. Rechecks every affected note before writing. A change to another note leaves the request valid. Disk publication is serialized and the list updates after a successful write. |
| V13 | `FolderSync.reload`, `TransferDraft` | Coordinates both copies under the workspace lock. Typing continues with private draft recovery during the transfer. Reopening an unchanged note retains its live session. |
| V14 | `GitHubPanel`, `GitHubDeviceFlow`, `GitHubAccount`, `GitHubKeychain` | Supports device codes, separate copy and browser actions, cancellation, refresh, classic-session reconnect and sign-out. Verify an expired App session and migration under the production signing identity. |
| V15 | `GitHubRepositories`, `GitHubPanel` | Installation browsing, pagination, visibility, installation settings and public HTTPS input. Search filters loaded pages. Empty access offers another load action. |
| V16 | `GitClient.clone`, `GitCloneSource`, `GitTransport` | One branch, depth one over HTTPS, no tags, staged publication, cancellation and progress. Existing copies match an exact URL. A completed but unregistered checkout needs a recovery path. |
| V17 | `GitSyncControls`, `WorkspaceGit.checkpoint` | Manual default, nonempty commit message, local commit ID, Commit and sync, and dirty-work checks before network access. |
| V18 | `GitClient`, `GitHistory`, `EditorSession` | Validates the worktree and branch at integration. Keeps the current editor responsive and stores new typing outside the checkout during sync. Unchanged bytes retain the session. |
| V19 | `GitHistory`, `GitShallowHistory`, `GitMergeMetadata` | Tracks the branch, deepens history, fast-forwards or merges, validates synthesized metadata and limits competing push attempts to three. Local fixtures cannot exercise the entire HTTPS path. |
| V20 | `GitCheckoutJournal`, `GitCheckoutCheck`, `WorkspaceGit` | Recovers checkout metadata before launch and selection. Exercise an interrupted prior-app checkout with real container relocation. |
| V21 | `SyncButton`, `SyncPanel`, `EditorPullToSync` | Presents destination, progress, failure, local-only files and timestamps. Manual sync is available from the sync panel or by pulling down in the list, reader or unfocused editor. |
| V22 | `SyncRecord`, `SyncHistory`, `VaultUploadProtection`, `GitUploadReview` | Reconciles pending revisions and replayed actions. Checks hidden files and ignored folders. Previously private paths and their moved copies require blob-specific approval when new content would be committed. |
| V23 | `GitPreview`, `GitConflict`, `LinkedReviewForm`, `GitSyncControls` | Offers text, binary and deleted previews and three resolution choices. Divergence survives relaunch, but review choices are in memory. A new review requires another sync. |
| V24 | `LinkedConflictPublication` | Shared publication journals protect both sides and retain recent completed backups. Verify interrupted publication against a real provider. |
| V25 | `SyncSchedule`, `Workspace.automaticSync` | Git waits 30 seconds after edits and polls every 120 seconds. Files uses 5 and 60 seconds. Foreground, text focus, active work, outstanding reviews and stored divergence gate scheduling. |
| V26 | `SyncReconnect`, `AutomaticSyncPolicy`, `GitIssue` | Retries transport errors with a 30–300 second delay. Reconnection advances network retries. Local, authentication and conflict failures wait for intervention. |
| V27 | `BackgroundSave`, `WorkspaceBackgroundLease` | Requests a bounded UIKit lease as the scene leaves active use. Joins captured work and cancels on expiry. Supports pending paths, unpublished commits and retryable transport failures in automatic mode. |
| V28 | `SettingsPanel`, `MobilePreferences`, `MarkdownTypography` | Persists appearance, privacy and automation outside vaults. Uses the fixed 1.2 editor baseline with Dynamic Type and exposes load or save recovery. |
| V29 | `MobileTelemetry`, `PostHogConnection`, `TelemetryEvent` | Independent consent and restricted payloads cover vault, search, note and sync actions. Event coverage remains incomplete for sign-in, clone outcomes and gestures. |
| V30 | `reporting.yml`, `NativeTelemetry`, `NativeCrashPrivacy` | Crash reporting needs the optional reporting build. Release checks include revocation, cache cleanup, sanitized events and symbolication with matching dSYMs. |
| V31 | `SettingsPanel`, `MobileSettings` | Stable is the default preference. Installed build identity is separate. Changing the picker does not deliver a binary. Update discovery, runtime diagnostics and signed delivery remain open. |
| V32 | `EditorSession.flush`, `BackgroundSave` | Normal saves and background work have barriers. There is no update-specific handoff that drains writes and returns to a failed draft. Rehearse a signed offline upgrade. |
| V33 | `NoteLink`, `VaultLinks`, `VaultSwitch` | Checks encoded note and asset paths before switching. Rejects ambiguous names and missing targets. Defers links during document dialogs and draft editing panels. |
| V34 | `NativeFileActions`, `AssetReader`, `AttachmentStore`, `NoteExportPreview` | Imports a file, browses a folder, opens or shares prepared copies and exports PDF. A provider can override the requested starting folder. |
| V35 | `Info.plist`, `Icons.xcassets`, `WorkspaceRoot`, `MarkdownTextInput` | Scene, icon and keyboard support includes pane and editor shortcuts. Verify Escape across sheets and Up/Down in the unfocused list on hardware. |
