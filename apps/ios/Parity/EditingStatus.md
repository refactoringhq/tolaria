# Editor implementation

[Requirements and React Native sources](Editing.md) · [Swift views](../App/) · [Document and storage code](../Sources/TolariaCore/) · [Swift fixtures](../Tests/TolariaCoreTests/)

The comparison uses mobile revision `860b4a1f1`. These are source paths and differences. Device behavior, accessibility, byte-for-byte readback and interruption testing need independent evidence.

## Documents and input

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| E01 | `NoteScreen`, `NoteTextView`, `MarkdownAppearance`, `EditorSections` | One live TextKit editor shows styled Markdown or full source for both `.md` and `.markdown` notes. Reading keeps the same TextKit session offscreen and removes its controls from the accessible hierarchy. Returning to the styled view restores the same input and its typing history. A leading separator before the title stays in the source without an extra line of visual spacing. Rich editing keeps formatting and link destinations hidden on the active line. Visible list markers use the original Markdown ranges. On scroll, the metadata stays put and the navigation bar shows the first H1. In narrow editors, a visible heading or accessibility text size moves Undo and Redo to More to leave room for Done. Rich block previews use the reader or block tools. In the styled view a Phosphor caret folds a nonempty level-two section through its subheadings, stopping at the next level-one or level-two heading. Editing temporarily reveals the entire note. Done restores the folds when the section titles still match. Find and outline navigation reveal their target. |
| E02 | `AssetReader`, `LocalPicture`, `SpreadsheetFallback` | UTF-8 text, local images, PDFs, unsupported binaries and spreadsheet fallback have separate routes. MDX uses the literal text editor and stays outside automatic note edits. Double-tap zoom centers on the tapped point. Reduce Motion removes the animation both when enlarging the picture and when returning to fit. [File preview checks](Verification.md#file-previews-and-literal-editing) cover retaining zoom through rotation, PDF paging, unavailable files, both sheet metadata keys, text save and MDX discard on both devices. |
| E03 | `NoteFactory`, `Workspace.create`, `NoteTextView` | Type defaults, template, title and first-heading caret placement are tied to the creation session. When a note is still opening, New Note takes precedence. The pending request checks its original vault and collection before creation. Synchronous binding updates cannot overwrite the first keystroke. A UI test checks contiguous heading and body text before saving and after relaunch. |
| E04 | `EditorSession.pristine`, `Workspace.discardPristine` | Checks exact blank creation bytes before a journaled discard. Any accepted change ends eligibility. |
| E05 | `NoteScreen`, `AutomaticNaming`, `AutomaticFilename`, `NoteFilename`, `Note` | The navigation bar omits the filename. Use Filename in Properties or the File menu to rename. The one-tap suggestion follows the first heading. The app separates literal filename, title field and heading. By default a generated untitled note takes its filename once from the first nonempty body line when that line is an H1. Settings can disable this. The heading must stay stable for 2.5 seconds after save. For possible link rewrites, naming waits until editing ends. W09 covers title-property changes. Rename to Title takes the filename and expected bytes from the same draft. If another operation is running, the action waits and checks the original vault and revision before moving the note. |
| E06 | `MarkdownAccessory`, `MarkdownAction.active` | Bold, Italic and Link are one tap away. Headings, Lists, Insert and More use native menus with Phosphor icons on phone and tablet. Insert includes wikilinks and attachments. More includes Paste as Plain Text. The opaque keyboard accessory follows system appearance. When the heading needs the space, the editor moves text undo and redo into More. Verify selection, external keyboard and enlarged text when the keyboard changes size. |
| E07 | `WorkspaceRoot`, `NoteListArrows`, `MarkdownTextInput`, `CommandPalette` | Shared shortcuts and input commands route by context. ⌘F returns input to the query while keeping both field values. List arrows follow rendered row order on iPad. Check external keyboard and modal behavior on device. |
| E08 | `TabletWorkspace`, `NoteScreen`, `EditorViewport`, `ReaderViewport` | Holds the session through pane changes. An unfocused editor keeps a visible character in place during reflow. Read mode follows a nearby row by source line. A completed phone departure can retire the session. See [navigation limits](LibraryStatus.md). |
| E09 | `MarkdownReader`, `ReadingDocument`, `ReadingSections` | The reader has independent section controls. It keeps original line numbers for tasks and links below a collapsed heading. The reader and editor share a Phosphor check with a 44-point target and a selected accessibility state. Each row keeps its horizontal inset when SwiftUI restores its reading position. Reading controls validate source and mutate only the checkbox marker. The screen gates writes on suspension without a separate repository write capability. |
| E10 | `NoteTextSearch`, `NoteEditorTools`, `FenceSearchSurface`, `LinkSearchSurface` | Maps rendered and source ranges, supports regex and captures, highlights, wraps and replaces. Replace and All move below their field when the text size and available width leave too little room for an inline row. Rich search works within rendered lines and across inline styles. Undo Rename keeps the current match and replacement field when the saved bytes and folder match. Naming a blank note during Find keeps the file after leaving the editor. It protects list prefixes, quoted tasks, headings, dividers, embedded pictures and recognized table separators. Rich Find searches literal code bodies and skips language labels, options, fence markers, equations, Mermaid and whiteboard payloads. Editing an unaliased wikilink label creates an alias and preserves the target. An ordinary Markdown label escapes inserted brackets and backslashes. Rich replacement rejects line breaks and backticks in a link label or a closing bracket in a wiki label. Replace and Replace All lengthen delimiters if the resulting code contains a closing line. A mode change recalculates the matches even if the buffer is identical. Adjacent deletions remove a fully consumed style or link together with its markers. A replacement that would split a composed character is rejected. Source search can span lines and edit literal Markdown. Rich Find treats physical code lines separately. Rich replacements shift exposed spaces outside nested markers. Removing every word of a styled phrase keeps intervening spaces. Check malformed tables and arbitrary overlapping formatting separately. |
| E11 | `NoteOutline`, `NoteEditorTools` | Roots the outline at the title, omits a duplicate H1 and validates heading offsets against the live input. |
| E12 | `MarkdownCompletion`, `MarkdownCatalog`, `Library`, `NoteScreen`, `SuggestionSnapshot` | Both editors offer wiki, Person and emoji completion. Suggestions refresh when titles, aliases, tags, Types or active paths change. Title saves preserve the file menu while new note suggestions load. The attachment picker checks the selection, note contents and exact path bytes before inserting an existing asset. Wiki matching ranks active notes, offers up to ten qualified choices and inserts paths. Retains the full extension for a stem ending in `.md`. |
| E13 | `MarkdownCatalog`, `MarkdownPicker`, `MarkdownEmoji` | Person notes insert a link with conditional spacing. For an unchanged query, the highlight follows its target through a refresh. The shared emoji catalog returns up to 80 choices. |
| E14 | `MarkdownLinkSession`, `MarkdownLinkForm`, `NoteTextView` | Range-checked edit, retarget, remove, copy, open and share. A tap places the caret even before editing starts. Command-click or Control-click opens the destination. Long-press offers link actions. Reading mode uses a single tap to follow a link. The reader and editor distinguish vault wikilinks from relative file links. Bare `attachments/` links prefer the vault root. Explicit `./` and `../` links stay relative. |
| E15 | `NeighborhoodLinks`, `NoteLink` | Resolves internal identities and incoming paths. Explicit relative wikilinks and backlinks use the referring folder and never fall back to another note by title. Cross-vault slug and failure handling are covered in [V33](StorageStatus.md). |
| E16 | `AttachmentStore`, `AttachmentInsertion` | Uses the original label, MIME or extension detection and a unique timestamped name. A delayed insertion checks the vault, editor, source, mode and original selection before copying. The app records the copied file for sync before saving the note. If the note conflicts, the attachment remains available for recovery. |
| E17 | `EditorPictures`, `EditorPictureRow`, `MarkdownPictures`, `ReadingImage`, `PreparedFile` | The editor, reader and rich Find share image ranges, including linked pictures and text in the same link. A destination can include balanced parentheses, escaped delimiters or an angle-wrapped path. An HTTPS image, including a wiki embed, requires an explicit download. Opening a note does not request the image. The editor shows bounded local previews with accessible captions. Tapping the image opens the matching local file. Focusing its line reveals the reference, and source mode preserves all of the original Markdown. |
| E18 | `NoteScreen`, `NoteFileMenus`, `AssetReader`, `NoteExportPreview`, `PaletteEditor` | File groups Save, rename, move, path copying and folder browsing. Share groups the note link, Open In, Markdown and PDF export. The file sheet has its own palette, including move and delete with snapshot checks and undo. The text editor offers Find, Replace and Save. The note menu offers workspace Undo and Redo under Edit when history is available. |
| E19 | `MarkdownTyping`, `MarkdownAppearance`, `EditorFormulas` | Applies arrow substitutions and escapes after accepted input outside literal regions. Rich editing hides highlight markers and typesets valid equations offline. Selecting an equation reveals its LaTeX. |

## Formatting

`MarkdownAction` and `MarkdownSelection` perform source edits. `NoteTextView` dispatches input commands. Source mode selects a localized placeholder for an empty inline style or link. Typing replaces the placeholder. The wording follows the localized command names and link label, so it can differ from React Native's fixed English examples. With a selection, inline formatting leaves the caret after the closing delimiter. A link selects its URL. See [source command tests](../Tests/TolariaCoreTests/SourceCommandTests.swift).

| ID | Command | Implementation or difference |
| --- | --- | --- |
| F01 | Bold | Selecting one word inside a bold phrase and tapping Bold removes bold from that word and leaves the surrounding words bold. Selecting a whole run with its markers applies the change to its contents. For F01–F05, tapping the active style at the beginning or end of its parsed content moves the caret outside the delimiters without changing bytes. |
| F02 | Italic | Bold and italic work independently before typing and across selected runs. Italicizing one word inside a bold phrase preserves bold throughout. The editor, reader and PDF support triple asterisks and one nested emphasis level. Ambiguous changes that fail to preserve the intended visible text and styles leave the selection untouched. Strike and Highlight can each combine with these traits. Check more deeply nested emphasis, crossing delimiters and interoperability with other Markdown renderers separately. |
| F03 | Strike | Select a word inside a struck phrase and toggle Strikethrough to leave its neighbors struck. The toolbar reflects the traits shared across the selection. Reading and PDF retain the line through nested bold and italic text. |
| F04 | Inline code | `InlineCode` chooses wider delimiters and reversible padding for styled single-line selections. Ambiguous boundaries leave the selection unchanged. Source mode uses literal markers. |
| F05 | Highlight | Add or remove highlighting across selected words with paired equals signs. A highlighted word retains its bold, italic and strike traits. Reading and PDF paint the background behind the text. |
| F06 | Link | Escaped label and editable URL or the rich link sheet. |
| F07 | Wikilink | Paired brackets in styled editing. With no selection in source mode, insert the opening pair and offer completion. Existing closing brackets are consumed. |
| F08 | Heading 1 | `MarkdownParagraphs` applies one hash. |
| F09 | Heading 2 | Two hashes. |
| F10 | Heading 3 | Three hashes. |
| F11 | Heading 4 | Four hashes and headline style. |
| F12 | Heading 5 | Five hashes and subheadline style. |
| F13 | Heading 6 | Six hashes and footnote style. |
| F14 | Bullet list | Converts selected lines to hyphen-prefixed rows. In rich text, Return continues the same bullet. Return on an empty row lifts one level or ends the list. The editor and reader share the mobile bullet sequence •, ◦, ▪, •. Tabs and two spaces each count as one level. Wrapped text starts under the words. |
| F15 | Ordered list | Rich editing numbers grouped rows and continues the number, separator and zero padding on Return. Source mode renumbers all selected rows, including empty lines. Styled wrapping measures the marker and leading whitespace. The hanging indent is limited to 120 points to preserve writing space. |
| F16 | Task list | Preserves checked items in mixed selections. Toggling changes only the checkbox marker. [TaskAppearanceTests](../UITests/TaskAppearanceTests.swift) checks a change in the editor and its reversal in reading view across relaunches. Return creates an unchecked sibling. Splitting before a completed task keeps its label checked. |
| F17 | Indent | Rich editing moves the parent, descendants and continuations together. Source mode changes only selected lines. |
| F18 | Outdent | Reverses the indentation of the selected list subtree. Source mode removes one literal level. |
| F19 | Quote | Toggles a leading quote marker. A wrapped quotation keeps the vertical bar beside all its lines in the editor and reader. |
| F20 | Plain paste | Reads the clipboard string into the selected range. |
| F21 | Attachment | Uses the captured position and import path from E16. |
| F22 | Divider | Inserts a separated horizontal rule. |
| F23 | Code block | Inserts a text-language fence and lengthens it around backticks. |
| F24 | Math block | Wraps selected LaTeX or inserts an editable example. |
| F25 | Mermaid | Inserts a Mermaid fence with selected source or a sample graph. |
| F26 | Whiteboard | Inserts a tldraw fence with a new ID, height and empty object. |
| F27 | Table | Inserts two columns and selects the first header. |
| F28 | Add column | `MarkdownTableGrid` and `MarkdownTable` insert after the focused column. |
| F29 | Add row | Inserts a matching row below the selected cell. |
| F30 | Delete column | Removes the matching column across rows. |
| F31 | Delete row | Removes the selected body row from the keyboard’s More menu or the table editor. |

## Slash commands

`MarkdownAction.slashOptions`, `MarkdownCompletion` and `MarkdownPicker` share the accessory and hardware-key flow. They filter localized labels and aliases, preserve surrounding content and reject stale ranges or composing input. The query limit uses 48 UTF-16 units. In an empty heading, block commands replace the marker and timestamps preserve it. Wiki links and media references keep their slashes. Commands are suppressed inside code, display math and recognized HTML blocks.

| ID | Action | Inserted result |
| --- | --- | --- |
| S01 | Paragraph | Removes the query and any empty heading marker. |
| S02 | Heading 1 | H1 marker. |
| S03 | Heading 2 | H2 marker. |
| S04 | Heading 3 | H3 marker. |
| S05 | Heading 4 | H4 marker. |
| S06 | Heading 5 | H5 marker. |
| S07 | Heading 6 | H6 marker. |
| S08 | Bullet | Hyphen marker. |
| S09 | Ordered | First numbered item. |
| S10 | Task | Unchecked task. |
| S11 | Quote | Quote marker. |
| S12 | Code | Text-language fence. |
| S13 | Divider | Inserts `***` so a divider on the first line cannot begin a YAML header. |
| S14 | Table | Two-column table. |
| S15 | Math | Editable square-root equation. |
| S16 | Date | `MarkdownTimestamp.date` inserts the local date. |
| S17 | Time | `MarkdownTimestamp.time` inserts hours and minutes. |
| S18 | Date and time | `MarkdownTimestamp.datetime` inserts a date and time separated by a space. |

[Core tests](../Tests/TolariaCoreTests/MarkdownTimestampTests.swift) check local formatting across midnight, multilingual search, range preservation and event privacy. [UI tests](../UITests/TimestampSuggestionTests.swift) exercise touch, Return, Undo, Redo and a saved Markdown file after reopening.

## Blocks and Properties

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| B01 | `MarkdownBlocks`, `MarkdownSourceBlock`, `MarkdownBlockSession`, `CodePreview` | Choose a source range, preserve adjacent blocks and reject a stale replacement. In the styled editor, tap a code, table, Mermaid or whiteboard preview to reveal the source. A code preview uses TextKit to put the caret at the tapped character, accounting for wrapped lines, blank lines, Unicode and repeated blocks. Leaving the block restores its preview. Find also reveals the current matching block. Raw mode shows literal text throughout. |
| B02 | `ReadingRichText`, `ReadingSource`, `EditorFormulaParagraph` | The reader and editor share offline rendering for inline and display math. Tap an equation to select its source. Unrenderable equations stay editable as literal Markdown. |
| B03 | `MarkdownTableGrid`, `MarkdownTableRow`, `EditorPreview`, `PreviewRows`, `ReadingTable`, `TableCellText` | The editor displays a grid with aligned cells and horizontally scrolling wide tables. The editor and reader share formatted cell text and accessible labels, including wiki aliases, link labels and highlights. In the reader, tapping a cell opens its original value in the table sheet. In the editor, tapping a cell reveals the Markdown with the caret at the end of that cell, including after scrolling or under wrapped rows. Dismissing the keyboard keeps the edited column visible. More offers row and column actions at the caret. The table sheet provides cell editing and alignment. Empty outside cells receive a pipe when needed to preserve column count. Rich replacement works cell by cell, escaping new pipes and preserving alignment. It rejects edits that would consume or move a separator. |
| B04 | `PreviewRenderer`, `PreviewScript` | Isolated Mermaid rendering with a bounded lifetime, inert image output and literal fallback. |
| B05 | `WhiteboardPanel`, `WhiteboardSnapshot`, `WhiteboardAttributes` | Edit dimensions, JSON and text shapes, including associated binding cleanup. Full drawing tools are outside this baseline. |
| P01 | `NoteInspector`, `PropertyPresentation`, `TabletWorkspace` | The iPhone sheet supports dragging and a resize button. The iPad inspector attaches to the editor. Both use the current session. The iPad edge gesture applies only to the overview, keeping an open form out of its path. A mutation that reloads changed bytes can replace the session. Properties keeps the chosen sheet height across that replacement. Closing Properties resets the height for the next presentation. |
| P02 | `InspectorSchema`, `NoteInspector`, `InspectorOverview` | Type, Status, Folder and Filename share one group. Only one picker expands at a time. Type uses vault badges, Status offers quick choices and Edit, and Folder shows the current location and conflicts. The File menu uses the same destination checks in its sheet. Info includes the title, path, icon, workspace, creation and modification dates. Offers initialization, source repair and missing Type creation. |
| P03 | `InspectorPropertyForm`, `InspectorKind`, `InspectorList` | Eight field kinds, typed validation, display overrides, list completion, deletion and cancellation. A suggestion can finish a quoted item without splitting or swallowing earlier values. The saved view editor uses the same completion rules. |
| P04 | `NoteHeader`, `NoteValue`, `InspectorSnapshot`, `InspectorSchema` | Preserves field types and validates changes. After the overview, populated relationships precede generic suggestions. A split iPad inspector keeps suggestions from the note’s Type above those relationships. Type-specific suggestions appear first with a trailing Add property action. Date and URL slots open the matching editor. The existing icon row handles both icon spellings. Status keeps the current spelling, then shows up to eight distinct choices from the Type and recent notes. An empty Status slot without suggestions opens the full editor. List suggestions use vault-wide sorting. |
| P05 | `InspectorRelationships`, `RelationshipEditor`, `Neighborhood` | Suggest missing relationships from the Type and then the standard keys. Follow, add, create, replace or remove one target and inspect inverse links. Tap × to unlink one item. The context menu and accessibility actions offer Edit, which opens the same searchable picker on both devices. Properties omits the body link and backlink lists. Find backlinks in Neighborhood. Changing the note preserves the relationship's position, alias and scalar or list representation. An old section reference applies only to the original note. A resolved target offers its Neighborhood in the context menu and accessibility actions. The Neighborhood list and the inspector use `NeighborhoodReader` to load relationship groups off the main thread. Explicit relative wikilinks in note bodies resolve from the referring document in both directions. |

## Workspace mutations

[Type definition tests](../UITests/TypeDefinitionTests.swift) cover creation, duplicate names, sidebar order, rename, delete, restart and Undo for W26 and W28–W31. [Template tests](../UITests/TypeTemplateTests.swift) cover W27 with a property default and an existing relationship. See the [fixture and checks](Verification.md#type-definitions-and-templates) for both screen sizes.

| ID | Mobile edit | Native path and differences |
| --- | --- | --- |
| W01 | `hydrateNoteContent` | `Workspace.read` reads exact bytes and retains the indexed date. |
| W02 | `hydrateTextFileContent` | `AssetSnapshot` decodes eligible text into a literal draft. |
| W03 | `updateNoteContent` | `EditorSession.flush` saves accepted bytes. `Note.revised` can retain the prior header while raw YAML is invalid in-session. |
| W04 | `updateTextFileContent` | `AssetTextEditor` and `VaultDisk` check the original bytes on save. A conflict keeps the draft open. Discard reloads the file for preview and the next edit. Binary files have no text draft. |
| W05 | `createNote` | `NoteFactory` and `VaultOperations.create` prepare the note and missing Note definition together. |
| W06 | `deleteNote` | `PreparedDeletion` checks the confirmed versions, actual path spelling and transfer fingerprints before archiving the selection. It shares the ordered journal with other edits. Filter positions are derived by sorting. |
| W07 | `restoreNote` | `VaultPlanExecutor` reverses the transfer. Undo reopens a single restored note from the list when there is no intervening navigation, open editor or sheet. The active sort determines its row. |
| W08 | `changeNoteType` | `updatePrimaryType` replaces the first Type and preserves secondary list entries. |
| W09 | `updateProperty` | `InspectorPropertyForm` validates the captured source. `updateTitle` groups a valid filename move and link rewrites with the title edit. |
| W10 | `deleteProperty` | `NotePropertyEdit` removes a validated key and verifies unrelated fields. |
| W11 | `updatePropertyDisplayMode` | `PropertyDisplayEdit` and `VaultListStore` persist or clear the override. |
| W12 | `addRelationship` | `RelationshipEditor` checks duplicates and resolves the chosen wikilink target. |
| W13 | `createRelationshipTarget` | `WorkspaceRelationships` groups the source edit with a schema-aware target creation. |
| W14 | `removeRelationship` | `removeRelationship` verifies the original slot, removes the final empty key and participates in operation history. |
| W15 | `renameNoteFile` | `NoteFilename` and `VaultLinkRewrite` validate destinations and rebase references. Renaming without typing an extension keeps the existing one. Relocation edits the path while retaining titles, fragments, angle brackets and query parameters. |
| W16 | `moveNoteToFolder` | `MoveDestinations` marks the current location and excludes known filename conflicts. `VaultOperationPlan.move` checks parent, collisions and destination before transfer. [InspectorFolderTests](../UITests/InspectorFolderTests.swift) checks a linked note, restart, cancellation and Retry. |
| W17 | `toggleFavorite` | `FavoriteMutation` appends at one above the highest positive numeric index, including archived favorites. `PreparedFlag` reads the target before publishing. The queue reserves favorite order for additions, removals and deletion of a starred note. A failed readback invalidates the order until the matching change is read or the library is rebuilt. Active favorites move using dense zero-based positions. Moving past an edge leaves history unchanged. |
| W18 | `moveFavorite` | `FavoriteMove` verifies the original vault, visible order and exact bytes. `PreparedFlag` reads the non-archived favorites, including those outside the sidebar limit, and publishes changed indexes together. Duplicate titles show their paths. One Undo restores the previous order. |
| W19 | `setArchived` | `Workspace.flag` and `VaultBulkAction` update archive state. |
| W20 | `setOrganized` | `Workspace.flag` updates Inbox membership. |
| W21 | `bulkEdit` | `FlagBatch` prepares Organize, Archive and Unarchive in list order with one history entry. Permanent deletion still uses the full catalog. |
| W22 | `createFolder` | `FileActionPanel` validates the path and stages an empty directory. |
| W23 | `renameFolder` | `VaultOperationCatalog.subtree` bounds the move to descendants and rewrites references. |
| W24 | `deleteFolder` | `FolderDeletion` confirms the vault and path in the sidebar or Command Palette. `VaultOperationPlan` archives the subtree and removes affected destinations. |
| W25 | `restoreFolder` | `VaultPlanExecutor` checks the destination and reverses the directory transfer. [FolderDeletionTests](../UITests/FolderDeletionTests.swift) covers restart, Undo and an occupied destination. |
| W26 | `createTypeDefinition` | `TypeDefinition` and `TypeMutation` validate name and path. |
| W27 | `updateTypeDefinition` | `TypeEditor` and `TypeFieldEditor` edit metadata, defaults, relationships, template and presentation. |
| W28 | `renameTypeDefinition` | `TypeMutation` rewrites primary Type values, scalar relationship hints and wikilinks. |
| W29 | `TypeMutation.move`, `TypeManager` | Compare the visible Type sections from the menu with the current sidebar after the editor settles. Recheck the underlying definitions and implicit types before writing. A stale move leaves the prior order and history intact. A move can create definitions for both implicit neighbors. Undo removes both new files. |
| W30 | `TypeDeletion`, `VaultOperationPlan` | Confirm the original vault, exact definition path and bytes. Check the file fingerprint again before archiving. A replacement at that path is preserved. Instances can still generate an implicit sidebar section and a missing-Type warning. |
| W31 | `VaultPlanExecutor`, `SidebarTypeSafetyTests` | Undo restores the original definition bytes and rebuilds the schema. An occupied path keeps the replacement intact. Move it aside and retry Undo after reopening. |
| W32 | `createView` | `ViewEdit.save` allocates a unique path and order. |
| W33 | `updateView` | The sidebar presents `SavedViewEditor` from the list. [ViewDefinitionTests](../UITests/ViewDefinitionTests.swift) checks Cancel, field changes, sort, visible notes, restart and Undo. |
| W34 | `moveView` | Duplicate names show their paths. `ViewEdit.move` checks the original definitions, including unchanged neighbors, before applying dense order. [SavedViewOrderTests](../Tests/TolariaCoreTests/SavedViewOrderTests.swift) covers conflicting changes. |
| W35 | `deleteView` | [ViewSidebarTests](../UITests/ViewSidebarTests.swift) checks the selected row, confirmation with its path, cancellation and fallback to All Notes. |
| W36 | `restoreView` | Undo restores the recorded bytes, path and order across restart. `SavedViewSelection` can reselect a restored view in the same session and ignores a fresh creation at the same path. An occupied path prevents restoration. |
| W37 | `updatePrimaryNoteListProperties` | `PrimaryListSettings` and `VaultOperations.customize` persist independent scopes and reset choices. |
| W38 | `setDefaultNoteWidth` | Settings controls the vault default. The editor honors existing note overrides and keeps the width commands in the keyboard palette. The note Appearance menu offers icon changes only. [NoteWidthTests](../UITests/NoteWidthTests.swift) covers relaunch, Undo and notes that follow or override the vault. [NoteAppearanceTests](../Tests/TolariaCoreTests/NoteAppearanceTests.swift) checks layout and safe editing. |

## Saving and recovery

| ID | Native path | Scope and remaining work |
| --- | --- | --- |
| R01 | `StartupScreen`, `WorkspaceReading`, `NoteReadRequest`, `ReadRetry`, `VaultDisk.readSelection` | Cached rows are read-only. Cancel, Back and a new destination retire slow reads. Progress appears after 300 ms. A ten-second timeout offers Retry scoped to the vault, note and original history action. A retired provider call may finish later. |
| R02 | `DraftBuffer`, `EditorSession` | Separates accepted edits from hydration and retains the original envelope on body edits. |
| R03 | `EditorSession` | Uses a 250 ms idle save and serializes writes. Mode toggles finish composition and request an immediate save. A text view reload clears its local undo entries. Saved versions retain vault undo. |
| R04 | `VaultOperations`, `VaultDisk`, `EditorSession` | Checks exact revisions before publication. Transfers retain the live editor and save new input to a private per-session draft until the checkout is available. |
| R05 | `VaultOperations`, `ListEdit`, `ListWrite`, `DraftFailureBar` | Drafts and list edits support Retry. Single flags, batches, confirmed deletion and note moves check the original vault and notes. A stale list row cannot rename a newer linked-folder preview at the same path. Once published, an action can only recover or refresh its own record. A stale selection or changed destination cannot authorize a new write. ListProjection displays organization, archive, favorite and confirmed deletion changes immediately. ListWriteQueue drops failed projections and uses exact local revisions to preserve later flag changes. FlagReads prepares Organize, Archive, Unarchive, favorite toggles and confirmed note removals concurrently on disjoint paths. Deletion never adopts newer versions. Its readback, Retry, Undo and Redo refresh the affected notes, with an inventory reload for structural changes. Overlaps wait in submission order, including paths reserved by a waiting batch. Only a verified local receipt can advance a queued flag or batch to a newer revision. Final journal writes remain serialized. Favorite toggles and manual reordering share an ordering key. Reordering also reserves the favorite paths. Shared configuration, moves and folder operations can still hold up other work. |
| R06 | `VaultOperationHistory`, `TransferDraft`, `DraftRescue` | Stages the preimage before replacement. Unacknowledged edits recover separately from external bytes. A newer deferred draft supersedes the older staged version on recovery. Local iPhone and iPad simulator checks cover Keep both, continued editing and restart with an unresolved external replacement. Live provider races still need device tests. |
| R07 | `UITextView`, `VaultOperationHistory` | The keyboard accessory undoes text in the current document. A separate 100-entry vault history covers saved drafts, views, preferences, files, Types and bulk edits. The list, note menu and command palette can use that history. |
| R08 | `BackgroundSave`, `AssetReader`, `LiteralFileWriter`, `EditorSession` | A finite lease joins active work and flushes Markdown. Background saving keeps the plain-text editor and caret in place. A second background request during a write saves the latest requested text against the last successful version. Failure keeps the draft open. Completion still depends on time granted by iOS. |
