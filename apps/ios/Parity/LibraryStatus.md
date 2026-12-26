# Library and navigation implementation

[Requirements and React Native sources](Library.md) · [Swift views](../App/) · [Models and persistence](../Sources/TolariaCore/) · [Swift fixtures](../Tests/TolariaCoreTests/)

The comparison uses mobile revision `b258dfdb1a`. Native controls own some behaviors that React Native implements manually. The rows identify these differences and open work. They do not establish device, motion or accessibility results.

## Getting around

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| L01 | `VaultStarter`, `Workspace.load` | Installs a writable offline Getting Started vault. Opens its Inbox or All Notes list. The guide is a selectable document. |
| L02 | `VaultStore`, `VaultCatalogFile`, `VaultStarter`, `StartupRecovery` | Handles existing, empty and legacy catalogs and interrupted publication. An unreadable list keeps Retry on screen and defers incoming links. A valid empty list opens vault management. Repairing damaged data can still require manual action. |
| L03 | `StartupScreen`, `StartupPreview` | Cached Inbox, All Notes and Archive support one queued open or creation. Fresh data determines the destination. |
| L04 | `WorkspaceRoot`, `NoteList`, `QuickOpen` | Separate empty, search, unselected and failed states. A slow note shows Cancel above the toolbar. Retry is tied to the vault, path and original navigation intent. After an indexing failure the matching cached list can be browsed with note opening and composition disabled. Retry retains its collection. |
| L05 | `VaultMenu`, `VaultManager`, `Workspace.reset` | Lists, adds and switches vaults, edits aliases, clears prior workspace state and distinguishes forgetting a listing from deleting a Git copy. The toolbar exposes one full accessible name and offers a large content viewer. The split list uses a smaller chevron. See [V06–V09](StorageStatus.md). |
| L06 | `SyncButton`, `SyncPanel`, `NoteList` | Local storage opens management. Connected lists can pull to sync. Status includes pending work, failures, timestamps and review actions. |
| L07 | `FolderSync`, `WorkspaceGit`, `ConflictNotice` | Reload preserves an unchanged editor and carries reading or source mode to a replacement. A live conflict offers Review conflicts and Dismiss without forcing a sheet. The sync status stays available after dismissal. A fresh review is needed after relaunch. |
| L08 | `WorkspaceRoot.phone` | Uses a full-screen navigation stack for sidebar, list and editor. System Back and edge gestures replace the partial-width drawer and its exposed-list tap target. |
| L09 | `WorkspaceRoot`, `EditorSession` | Navigation and cancellation use the system transition. Reversal, keyboard and focus behavior require device checks. |
| L10 | `InspectorSwipe`, `NoteList` | Reserves a 24-point trailing edge for Properties. Leading row swipes expose file actions. System navigation owns the leading screen edge. |
| L11 | `TabletLayout`, `TabletWorkspace`, `TabletColumns`, `TabletSlide` | Compact windows use phone navigation. In regular-width iPad windows the list takes 280–340 points. Below 1120 points the sidebar replaces the list. At 1120 points and above it occupies a separate 260-point column. Properties opens on demand with an ideal width of 390 points. The layout budgets space for the list at 1250 points and the full library at 1510 points while inspecting. |
| L12 | `TabletSlide`, `TabletColumns`, `TabletTravel`, `TabletWorkspace`, `NoteScreen` | The divider follows the drag and projects its speed to settle across one or two stages. Visibility changes after the slide. Reversals, rapid accessibility steps, inspector opening and rotation invalidate stale completions. The sidebar replaces the list in narrower windows. The system inspector adjusts the visible columns while keeping the preferred stage for dismissal. Properties opens and closes on swipe completion. Dismissal uses the leading 44 points of the inspector overview. Subforms retain their own controls. |
| L13 | `TabletWorkspace`, `NoteScreen` | Keeps portrait split columns in place under a modal inspector. On a wide iPad, the list yields space to the inspector and returns on dismissal. Verify scroll and focus across a compact-size-class transition. |
| L14 | `NavigationHistory`, `LocationChanges` | Keeps 100 prior destinations, archived state and selection. Reconciles paths, folders and Neighborhood. `CollectionNames` follows Type definitions and saved views by file, including name collisions in the Back and Forward stacks. |
| L15 | `NoteTrail`, `Workspace.travel` | Previous and next note controls are independent of returning to the list. Repeated destinations are deduplicated. |
| L16 | `NoteLink`, `VaultLinks`, `VaultSwitch` | Resolves stable disambiguated vault names and encoded note and asset paths. Rejects missing files before changing the current vault. |

## Collections and discovery

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| L17 | `Sidebar`, `SidebarCreationHeader`, `SavedViewSection`, `TypeSectionList` | Primary destinations, Favorites, Views, Types and nested folders expose counts, active state and actions. Views and Folders keep independent creation buttons in their headers when collapsed. The Folders header creates at the root and a folder row creates a child. Saving a folder or view reveals its row, scrolling the sidebar when needed. Customize Types is available even when the section is collapsed. |
| L18 | `Library.members`, `Note.inInbox`, `Note.inAllNotes` | Separates Inbox, active notes outside attachment folders and Archive. |
| L19 | `PrimaryListSettings`, `NoteList.visibleFiles` | Independent image, PDF and other-file switches in All Notes. Folder browsing remains independent. |
| L20 | `TypeCollection`, `ScopeCounts`, `NoteList` | Canonical Type matching and sorting, folder descendants and counted Open and Archived filters. |
| L21 | `FavoriteMutation`, `Sidebar`, `Workspace.showNeighborhood` | Shows up to eight ordered active favorites and persists moves. In regular-width iPad windows, choosing a favorite opens its exact file beside its Neighborhood in one history entry, even with duplicate titles. Compact navigation opens the list. |
| L22 | `NeighborhoodLinks`, `NeighborhoodSections`, `InspectorReferences` | Source-first relationship groups, instances, inverse links and backlinks. Opening Neighborhood from the iPad editor reveals the list without discarding the source. Long-pressing a resolved relationship in Properties also opens its target’s Neighborhood. On iPad the target opens alongside the list. If an untouched source is later discarded, the list returns to All Notes. The list and inspector use `NeighborhoodReader` for background lookup. Results are specific to the source path, vault alias and library revision. |
| L23 | `NoteRow`, `LibraryWindow`, `PendingIndicator` | Type fallback icon, snippet, selected and pending states. At accessibility sizes the title wraps, with the time and pending status below it. The first 48 Markdown rows expand in groups of 96 as the user scrolls. |
| L24 | `Workspace.displayedFields`, `ListPropertyChip` | Uses view and list overrides or Type defaults. Applies display modes, URL labels, arrays and relationship text. |
| L25 | `SearchEntry`, `Library.ranked`, `FileSearch` | Ranks note titles, aliases, context and visible file names and paths together. Caps the combined result at 16. Excludes archived notes, view definitions and layout metadata. Relationship pickers continue to search notes only. |
| L26 | `QuickOpen`, `SearchRecents` | Five recent queries and eight recent destinations, including files. The first matching result is selected. Down advances to the second result, changing the query resets selection and Return uses the latest matches. Supports highlighted terms and creation for no results. A snippet matching the displayed title is omitted. File selection dismisses search before presenting the reader and checks the active vault again. |
| L27 | `CollectionFilter`, `Neighborhood.filtered` | Matches title, snippet and the same formatted chips displayed by the list. Preserves the Neighborhood source. |
| L28 | `CommandPalette`, `PaletteEntry` | Localized names, groups, keywords and bounded result navigation. The visible selection and the Return action share the same starting row. `FilePalette` serves the file preview and text editor. It runs the selected command after dismissing its sheet. |
| L29 | `PaletteCatalog`, `PaletteEditor`, `PaletteColumns` | Scope, history, layout, creation, customization, editor and file commands. Customize columns follows the current Inbox, All Notes, Type or saved view. The palette omits it for Archive, folders, Neighborhood and missing targets. Search accepts the localized generic command, Type label and mobile aliases. Text undo takes precedence, with vault undo as a fallback. |
| L30 | `WorkspaceRoot`, `NoteListArrows`, `SearchFieldCommands`, `MarkdownTextInput` | System shortcuts cover navigation and editing. List arrows support extending a selection and yield to text fields, editing, search, inspector and palette. Hiding the list dismisses its search and removes the list arrow shortcuts. Command–Period dismisses Quick Open. Plain Escape failed with the focused search field on 18.6. Check a physical keyboard. |

## Creating, organizing and restoring

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| L31 | `NoteList`, `Workspace.create`, `NoteTextView`, `TabletListSelection` | A bottom toolbar control, keyboard command or palette action creates a focused draft without a title dialog. In split view the list keeps a matching collection or switches to one containing the new note. Relationship targets follow the same rule. When the new row is beyond the loaded list, the list extends to its position and reveals it. Title sorting follows the row as the title changes. |
| L32 | `NoteFactory`, `TypeDefaults` | Uses current folder or Type, template, valued defaults and unique paths. Includes the initial Note definition if missing. |
| L33 | `EditorSession.pristine`, `Workspace.discardPristine` | Verifies the exact blank creation template before removing it. Existing, changed and nonempty notes remain. |
| L34 | `NoteList.row`, `Workspace.followOrganization` | Native trailing swipe offers organize, archive or restore, favorite and confirmed deletion. iOS controls the full-swipe threshold and animation. In split view, organizing the active Inbox note follows the first remaining filtered row after the write succeeds. An empty list clears the detail. Organizing a different row keeps the current editor. |
| L35 | `NoteList`, `MarkedNotes`, `ListEdit`, `VaultOperationPlan.bulk` | Long press enters selection. The binding preserves scrolling and the summary follows visible rows. Organize, Archive, Unarchive and confirmed deletion retain original notes in display order. A pre-write failure keeps selection for Retry. A successful batch uses one Undo entry. A missing or changed target invalidates the batch. Neighborhood excludes bulk selection. |
| L36 | `FilenameToolbar`, `NoteScreen`, `AssetReader` | Literal basename and file-kind controls. Narrow iPad editor columns place secondary commands in More. |
| L37 | `NoteAppearanceActions`, `NoteEditorTools`, `MarkdownBlockSheet` | Note state, icon, width, source, save, find, vault Undo and Redo, outline, tables, code, diagrams and whiteboard tools. |
| L38 | `NativeFileActions`, `AssetReader`, `NoteExportPreview` | Copy path or link, browse a folder, Open In, move, rotate the image preview, read PDF, export and share. App selection uses the system menu. |
| L39 | `NoteFilename`, `NoteMove`, `FileActionPanel`, `VaultLinkRewrite` | Inline and menu rename, title-derived names and folder moves use destination checks and reference rewrites. Retry checks the original content, protects both Markdown extensions and cannot repeat a published move. Folder operations and attachment moves use separate validation. |
| L40 | `Sidebar`, `VaultOperationPlan` | New folders and notes, path copy, folder browsing and reversible subtree rename or deletion. |
| L41 | `VaultOperationHistory`, `VaultDisk` | One bounded 100-entry journal covers draft saves, plain text, creation, moves, deletion, relationships, Types, views and preferences. List order is recomputed. |
| L42 | `VaultFeedback`, `UndoNotice`, `FlagEdit` | Rows and counts update after a successful write. Retry checks the original vault and note bytes for organize, archive and favorite changes. Interrupted writes can complete during recovery. Undo covers organize, archive, deletion and relationship removal. |

## Views, Types and app controls

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| L43 | `SavedView`, `ViewEdit`, `SavedViewState` | Current and legacy YAML, identity-preserving edits, dense order and journaled restoration. |
| L44 | `RuleGroupEditor`, `ViewRule` | Nested all/any groups, ten operators, field suggestions, validation and date preview. |
| L45 | `ViewRule`, `ViewDate`, `ViewSort` | Handles custom keys, lists, relationship labels, dates, numeric and legacy sort fields. Created uses the file date with modification fallback. An explicit `property:created` sort uses YAML. Filters compare clock times and UTC offsets, use local midnight for plain days and relative dates, and use local days for equality. Mixed sorts use UTC midnight for bare ISO dates to match the shared sorter. Compare additional custom date formats with desktop fixtures. |
| L46 | `SavedViewState.board`, `KanbanLayouts` | Prioritizes the active view. Validates encoded collection identity and reads layouts without editing them. |
| L47 | `KanbanBoard`, `KanbanLayout` | Lazy cards, configured groups, position controls and one or two visible columns depending on width and text size. |
| L48 | `TypeCollection`, `TypeSectionList`, `TypeVisibility` | Empty definitions, custom labels, icons, color, order, hide and restore actions. |
| L49 | `TypeEditor`, `TypeMutation` | Edits name, presentation, sort and template. Renames primary assignments, links and scalar schema hints. Deleting a definition can leave an inferred section for existing instances. |
| L50 | `TypeFieldEditor`, `TypeTarget`, `TypeDefaults` | Typed properties, multi-target relationships, template values and preserved placeholders. Shows target paths and excludes self. |
| L51 | `NoteInspector`, `InspectorSchema`, `InspectorRelationships` | The inspector uses device-specific ordering for existing relationships and suggested fields. Both sizes support prefilling missing fields, Type creation, initialization, repair and individual add and remove actions. See [P01–P05](EditingStatus.md). |
| L52 | `SettingsPanel`, `MarkdownTypography`, `MarkdownAppearance` | System, Light and Dark with the 1.2 baseline and Dynamic Type. Check active keyboard and source colors across appearance changes. |
| L53 | `SettingsPanel`, `MobileState`, `GitSyncControls` | Vault, GitHub, AutoGit, independent consents, release preference and installed identity. Signed update handling remains open in [V31–V32](StorageStatus.md). |
| L54 | `NoteKeyboardHandoff`, `FileActionPanel`, `NoteInspector`, `TypeEditor`, `SavedViewEditor` | A visible form finishes marked note text and releases the editor keyboard. Naming and property forms wait for a tap and require explicit confirmation. Next can move between fields. Inspect long forms, rotation, dismissal and physical keyboards separately. |
| L55 | `NoteRow`, `NoteInspector`, `UndoNotice` | Accessible actions, announcements, selected traits and adaptive text. Relationship links and Remove buttons have separate targets at least 44 points tall. Swipe, context menus and accessibility actions remain available. The picker marks existing links as selected and disables duplicates. |
| L56 | `StartupScreen`, `LibraryWindow`, `MotionProbe` | Supports controlled delay, cached startup and progressive rows. Initial accessibility, queued creation and large-vault timings require build-specific measurements. |
| L57 | `MotionProbe`, `MotionFrame`, `MotionLog` | Records geometry and timestamps. Native swipe actions have no separate full-width check stage. Report frame gaps, reversals and missing tracks per measured build. |
| L58 | [Workspace operation map](EditingStatus.md) | W01–W38 connect the mobile edit inventory to Swift sources. Every edit still needs both a successful cold readback and a failure or cancellation case before a parity claim. |
