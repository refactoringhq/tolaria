# Editing, properties and recovery on iPhone and iPad

Use the mobile app at `origin/main` revision `860b4a1f1` as the behavioral baseline. The SwiftUI, UIKit and storage choices below are proposed mappings. Each row defines a testable requirement. Use its ID in fixtures, native tests and evidence. Apply rows to both devices unless a row specifies a device.

## How to read the matrix

- **E** covers the editor session, **F** formatting, **S** slash commands, **B** special blocks, **P** properties, **W** workspace edits and **R** recovery.
- Source prefixes resolve from this document to [W/ workspace](../../mobile/src/workspace/), [C/ components](../../mobile/src/components/workspace/), [S/ screens](../../mobile/src/screens/), [Q/ native probes](../../mobile/src/qa/), [X/ XCUITest](../../mobile/native-ui-tests/), [A/ verification scripts](../../mobile/scripts/), [N/ Swift workspace files](../../mobile/modules/tolaria-workspace-access/ios/) and [ADRs](../../../docs/adr/). References to `src/utils/` start at the repository root.
- A SwiftUI scene should own selection and navigation. Keep an editor session keyed by vault, file identity and revision. Host a stable `UITextView` using TextKit through `UIViewRepresentable`. Keep source ranges and original Markdown alongside attributed runs and block attachments. Capture selection, marked text, scroll and undo state before presenting tools. Apply a mutation only to the matching live session.
- Use one Swift command model for menus, keyboard shortcuts, the input accessory, slash results and the command palette. Separate text undo from workspace history. Derive controls and permissions from the active document, file kind and write capability.
- Compare on-disk files after closing and reopening a disposable vault. For a no-op, require the original bytes and zero writes. For an edit, compare against the matching mobile fixture, including unaffected frontmatter, attachment destinations and fenced source. Keep a before/after pair for every serializer regression.

## Editor session and navigation

| ID | Swift mapping | Acceptance | Source anchors |
| --- | --- | --- | --- |
| E01 | Route by file kind and mode. Use a single live TextKit editor for the active note. | Open Markdown in rich mode by default. Allow read and raw modes. Existing notes open without keyboard theft. Raw includes YAML and uses syntax styling that tracks native scrolling, blank lines, rotation and the full document. | `S/mobileEditorMode.ts`, `C/MobileMarkdownSourceSyntax.test.ts`, `X/TabletSourceScrollTests.swift` |
| E02 | Keep text, binary and sheet routes distinct. Use native image/PDF presentation and a system share or open action. | Save plain text literally, including leading dashes and Markdown-like characters. Never send binary data through text writes. Route `_display: sheet` and legacy `_format` to an explanatory fallback with raw CSV and frontmatter intact. Show a usable fallback for missing or unsupported previews. | `W/mobileNoteActionMode.ts`, `W/mobileSpreadsheetFormat.ts`, `C/MobileFilePreview.tsx`, `X/MobileFilePreviewTests.swift` |
| E03 | SwiftUI creation actions share folder and Type defaults. Issue one focus request tied to the created note. | Apply Type template and valued schema defaults. A titleless note starts with an empty H1 unless the template already begins with H1. Named creation uses title frontmatter and its template body. Focus after YAML and the initial H1 marker only once. Never steal focus after another selection, save or mode change. | `W/mobileWorkspaceNoteCreation.test.ts`, `W/mobileCreateNoteDefaults.ts`, `W/mobileEditorFocus.ts`, `X/MobileCreatedNoteFocusTests.swift` |
| E04 | Track the newly created file separately from selection. | On phone Back, discard only a still-pristine blank note created by this action. Use the normal deletion path. Preserve existing blank notes, content added since creation and nonempty templates. | `S/usePristineNewNoteNavigation.ts`, `S/pristineNewNoteDiscard.test.ts`, `X/PhoneNoteCreationTests.swift` |
| E05 | Distinguish the optional document H1, the title property and a filename toolbar action. | Show literal basename, extension and resolved Type icon. Return or Save confirms an inline Markdown rename. Escape, Cancel or another note clears the draft. Support rename-to-title. Validate collisions. Ordinary body editing never invents a title or silently renames the file. See W09 for explicit title-property edits. | `C/MobileEditorFileIdentity.tsx`, `W/mobileNotePaths.ts`, `X/MobileInlineFilenameTests.swift`, `C/MobileWysiwygDocumentSerialization.test.ts` |
| E06 | Use compact accessory menus on iPhone and a scrolling command strip on iPad. Bind active styles to the live selection. | Preserve selection and first responder across formatting and sheet dismissal. Keep 44-point non-overlapping targets. Verify software keyboard, external keyboard, landscape, large text, narrow iPad window and rotation. Respect keyboard and safe-area clearance once. | `C/mobileFormattingToolbarModel.ts`, `X/MobileFormattingKeyboardTests.swift`, `X/TabletFormattingToolbarTests.swift`, ADRs 0202 and 0211 |
| E07 | Bind `UIKeyCommand` and SwiftUI commands to the active editor or list. | Cmd+K opens commands, Cmd+F find, Cmd+O/P search, Cmd+N create and Cmd+backslash raw. Cmd+1/2/3 select editor, editor with list or all panels. Cmd+Shift+I toggles inspector. Give text input, open palette and visible list priority in that order for arrows. Test Return and Escape via resulting UI. | `W/mobileWorkspaceKeyboardShortcuts.ts`, `X/TabletHardwareKeyboardTests.swift`, `A/assert-ios-keyboard-navigation.mjs` |
| E08 | Preserve one editor across iPad split-view changes and iPhone edge navigation. | Retain note, selection and scroll when showing or hiding adjacent panes. Respect interior selection and vertical scrolling, handle canceled gestures and restore the source note on Back. Test keyboard visibility through autosave, sync and window resizing. | `X/PhonePanelContinuityTests.swift`, `X/TabletEditorNavigationTests.swift`, `X/MobileEditorFocusTests.swift`, `X/TabletRotationTests.swift` |
| E09 | Use a read-mode renderer with accessible task controls and source-line references. | Render paragraphs, headings, marks, lists, quotes, code, tables, links and rules. Toggling a task in read mode changes only its checkbox marker. Preserve CRLF, YAML offsets and unrelated bytes. Reject stale or non-task lines and respect read-only repository permissions. | `C/MobileEditorBlocks.interaction.test.ts`, `W/mobileTaskCheckbox.test.ts` |
| E10 | Use a find accessory with source and rendered-text range mapping. | Highlight across rich marks and in raw text, count and wrap next/previous matches, support case-sensitive and safe regex search with captures, replace one or all. Invalid, unsafe and unmatched queries leave content intact. Apply replacements as undoable edits. | `W/mobileEditorFind.test.ts`, `C/MobileWysiwygFind.test.ts`, `X/TabletEditorFindSlashTests.swift`, `X/TabletSourceFindTests.swift` |
| E11 | Present outline entries and scroll to validated source anchors. | Map the outline root to the title, skip a duplicate title H1, nest H2/H3, jump to the intended repeated heading and reject stale positions. Preserve document content across jumps. | `W/mobileTableOfContents.test.ts`, `C/MobileWysiwygOutlineBridge.test.ts`, `A/assert-ios-table-of-contents.mjs` |
| E12 | Bind inline completion to text ranges and a searchable native picker. | For an open single-line `[[` query, require two characters. Rank exact names and aliases, fold diacritics, search filename, path, tags and Type, exclude archived notes, deduplicate paths, qualify duplicate titles and cap results at ten. Replace only the query with the canonical path stem and preserve trailing text. | `W/mobileWikilinkAutocomplete.test.ts`, `src/utils/wikilinkSuggestions.ts`, `C/MobileWysiwygWikilinkRoundTrip.test.ts` |
| E13 | Resolve mention and emoji completions after wikilink matching. | At valid boundaries, a nonempty `@` query offers Person notes and inserts a wikilink with space unless whitespace already follows. A nonempty `:` shortcode uses the shared emoji catalog, ranked up to 80, with no extra space. Reject closed or invalid queries. Verify emoji and combined characters adjacent to selection. | `C/mobileNativeInlineAutocomplete.ts`, `W/mobileWikilinkAutocomplete.ts`, `C/MobileWysiwygWikilinkPickerModel.ts`, `A/assert-ios-wysiwyg-autocomplete.mjs` |
| E14 | Attach native link actions to a captured range. Use anchored iPad presentations. | Rich taps place the caret. Long-press offers link-specific open, edit or retarget, copy and share. Modified iPad click opens directly. Validate URLs, update label and destination or remove the link without affecting surrounding text. Cancel restores the selection. | `C/MobileWysiwygLinkBridge.web.test.ts`, `C/MobileWysiwygExternalLinkBridgeModel.test.ts`, `X/LinkInteractionTests.swift` |
| E15 | Resolve internal and incoming links via the vault and note identity index. | Preserve labels, aliases, legacy path suffixes, optional `.md`, workspace aliases and fragment-bearing links. A fragment opens the target note. Missing references show a short accessible notice. Round-trip safe `tolaria://` links and reject unsafe decoded paths. Treat exact heading reveal and heading-rename rewriting as separate desktop behaviors. | `W/mobileWikilinks.test.ts`, `W/mobileWikilinkNavigation.ts`, `W/mobileDeepLinks.ts`, `W/useIncomingDeepLinkNavigation.ts` |
| E16 | Present a document picker and native share sheet. Insert at the saved selection. | Copy one picked file into active-vault `attachments/` under a sanitized, unique timestamped name. Detect images by MIME or extension. Write Markdown images with preserved titles or ordinary file links. Cancel, no root and copy failure leave the draft unchanged. Share or open existing attachments safely. | `W/mobileAttachmentImport.test.ts`, `W/mobileAttachments.test.ts`, `W/mobileAttachmentOpen.native.ts`, ADR 0257 |
| E17 | Separate preview resolution from serialized destinations. | Accept angle-wrapped destinations. Restrict local reads to validated active-vault paths. Reject traversal. Display offline images and leave missing references editable. Never serialize cache URLs or base64 into Markdown. Clean disposable previews after pending work finishes. | `W/mobileAttachmentUris.test.ts`, `C/mobileEditorFileSourceLifecycle.test.ts`, `X/MobileOfflineImageTests.swift`, ADR 0232 |
| E18 | Share file and note actions across toolbar, contextual menus and command palette. | Gate actions by Markdown, text or binary kind and permissions. Include explicit save, raw toggle, PDF export and share, copy deep link or file path, reveal, open externally, icon set/remove, neighborhood, width, favorite, organize, archive, type, move, rename, delete, undo and redo. Export the current document and allow share cancellation without editing the note. | `C/MobileNoteMoreActions.tsx`, `W/mobileCommandPaletteSelectedNote.ts`, `W/mobilePdfExport.ts`, `X/TabletNoteActionGroupTests.swift` |
| E19 | Apply typing rules only to eligible content around a collapsed caret. | Convert completed highlight syntax and inline math after whitespace. Convert arrow sequences to ←, → and ↔, respecting backslash escapes. Preserve code spans, ordinary currency text, selected text and active composition. Verify undo restores what was typed. | `W/mobileWysiwygInputTransforms.test.ts`, `A/assert-ios-wysiwyg-input-transforms.mjs` |

## Formatting commands

Match all 31 IDs in [mobileMarkdownFormatting.ts](../../mobile/src/workspace/mobileMarkdownFormatting.ts) and [MobileWysiwygFormatCommands.ts](../../mobile/src/components/workspace/MobileWysiwygFormatCommands.ts). Apply the command at the captured selection. Test empty and nonempty selections, undo, reopen and unaffected surrounding text. For source wrapping, use the placeholder and next editable range from `W/mobileMarkdownFormatting.test.ts`. Reserve table mutations for a selection inside a table.

| ID | Format action | Swift command and observable result |
| --- | --- | --- |
| F01 | `bold` | Toggle strong emphasis with paired double asterisks. |
| F02 | `italic` | Toggle emphasis with paired single asterisks. |
| F03 | `strike` | Toggle strikethrough with paired double tildes. |
| F04 | `code` | Toggle inline code. Keep the span literal. |
| F05 | `highlight` | Toggle a highlighted run with paired double equals. |
| F06 | `link` | Escape the label and expose the URL or next editable segment. See E14. |
| F07 | `wikilink` | Wrap the selected target or start completion at the caret. See E12. |
| F08 | `heading1` | Toggle H1 with one hash. Keep the title in the text. |
| F09 | `heading2` | Toggle H2 with two hashes. |
| F10 | `heading3` | Toggle H3 with three hashes. |
| F11 | `heading4` | Toggle H4 with four hashes and its own spacing. |
| F12 | `heading5` | Toggle H5 with five hashes. |
| F13 | `heading6` | Toggle H6 with six hashes. |
| F14 | `bulletList` | Convert selected lines to unordered items. |
| F15 | `orderedList` | Number selected lines in order. |
| F16 | `taskList` | Create checklist items and retain checked state during surrounding edits. |
| F17 | `indent` | Increase nesting. Prefer task-specific nesting inside a checklist. |
| F18 | `outdent` | Lift the current item without dropping text or invalidating adjacent items. |
| F19 | `quote` | Toggle quote markers on the affected paragraphs. |
| F20 | `pastePlainText` | Replace only the selected range with clipboard text stripped of rich formatting. |
| F21 | `attachment` | Import using E16 and insert portable Markdown. |
| F22 | `divider` | Insert a separated horizontal rule. |
| F23 | `codeBlock` | Insert a fenced block with default language `text`. |
| F24 | `mathBlock` | Insert display math between double-dollar lines. |
| F25 | `mermaid` | Insert a fenced Mermaid source block. |
| F26 | `whiteboard` | Insert a tldraw fence without wrapping selected text as snapshot JSON. |
| F27 | `table` | Insert a separated Markdown table. Select the first editable header in source. |
| F28 | `tableAddColumnAfter` | Insert a column after the current one and retain existing alignment. |
| F29 | `tableAddRowAfter` | Insert a row after the current one with matching width. |
| F30 | `tableDeleteColumn` | Remove the selected column consistently across rows. |
| F31 | `tableDeleteRow` | Remove the selected row while preserving unaffected cells. |

## Rich slash commands

See the [command list](https://github.com/refactoringhq/tolaria/blob/860b4a1f1a0e2e6b21b604a8c1b28a9e138638ce/apps/mobile/src/components/workspace/MobileWysiwygSlashCommands.ts), [extension](https://github.com/refactoringhq/tolaria/blob/860b4a1f1a0e2e6b21b604a8c1b28a9e138638ce/apps/mobile/src/components/workspace/MobileWysiwygSlashExtension.ts) and [timestamp formatting](https://github.com/refactoringhq/tolaria/blob/860b4a1f1a0e2e6b21b604a8c1b28a9e138638ce/apps/mobile/src/components/workspace/MobileWysiwygSlashTimestamps.ts). Present a native list when a text block starts with a slash followed by up to 48 letters, digits, spaces, underscores or hyphens. Filter by localized label and aliases. Ignore URLs, code, selected ranges and composing input. Arrow keys wrap, Return executes and Escape dismisses. Tapping or pressing Return must replace only the active query in one undoable edit. Revalidate the range and action before applying a delayed choice.

| ID | Slash action | Native result |
| --- | --- | --- |
| S01 | `paragraph` | Set a normal paragraph. |
| S02 | `heading1` | Set H1. |
| S03 | `heading2` | Set H2. |
| S04 | `heading3` | Set H3. |
| S05 | `heading4` | Set H4. |
| S06 | `heading5` | Set H5. |
| S07 | `heading6` | Set H6. |
| S08 | `bulletList` | Start a bulleted list. |
| S09 | `orderedList` | Start a numbered list. |
| S10 | `taskList` | Start a checklist. |
| S11 | `quote` | Apply a block quote. |
| S12 | `codeBlock` | Start a text-language code fence. |
| S13 | `divider` | Insert a horizontal rule. |
| S14 | `table` | Insert two columns with header and body rows. |
| S15 | `mathBlock` | Insert the editable sample square-root equation. |
| S16 | `date` | Insert today's local Gregorian date as `yyyy-MM-dd`. Match `today`. |
| S17 | `time` | Insert local 24-hour time as `HH:mm`. Match `clock`. |
| S18 | `datetime` | Insert both values from one instant as `yyyy-MM-dd HH:mm`. Match `timestamp`. |

For S16–S18 calculate the time when the command is accepted. Keep the heading marker, following text, and original line endings. Undo returns to the slash query. Record only the chosen kind in `mobile_editor_timestamp_inserted`.

## Block editors and inspector

| ID | Swift mapping and acceptance | Source anchors |
| --- | --- | --- |
| B01 | Edit a particular code, display math or Mermaid block through a source-range sheet. Preserve adjacent blocks, indentation and attributes. Lengthen fences if necessary. Refuse missing targets and code-indented examples. Keep unsupported HTML details, comments and unfinished fences available as literal source. | `W/mobileMarkdownSourceBlocksEditing.test.ts`, `W/mobileDocumentContent.test.ts`, `C/MobileSourceBlockMoreActions.tsx` |
| B02 | Render inline and display math offline. Reopen the selected equation as editable LaTeX. Preserve kind, surrounding content and literal source when rendering fails. | `C/MobileWysiwygMathEditBridgeModel.test.ts`, `C/MobileWysiwygMathHtml.test.ts`, ADRs 0259 and 0260 |
| B03 | Use a horizontal table scroller and focused cell controls. Provide a multi-table picker for editing headers, cells, alignment and dimensions. Preserve escaped pipes, explicit alignments and table-only line breaks. Save or cancel without touching other tables. | `W/mobileMarkdownTables.test.ts`, `C/MobileTableMoreActions.tsx`, `C/MobileWysiwygDocumentSerialization.test.ts`, ADR 0189 |
| B04 | Keep exact Mermaid fence source authoritative. Render visible diagrams lazily, offline, using a bounded isolated renderer. Display inert output. Fall back to the source on failure or timeout. Opening a diagram must leave selection and saved text unchanged. | `W/mobileDiagramMarkdown.test.ts`, `C/mobileDiagramProtocol.test.ts`, `X/MobileDiagramPreviewTests.swift`, ADR 0233 |
| B05 | Allow selection of a tldraw board, width, height, snapshot JSON and text shape creation, editing and removal. Preserve unrelated records, geometry and extra fence attributes. Remove affected bindings. Retain incompatible snapshots verbatim. Full drawing tools are outside this baseline. | `C/MobileWhiteboardMoreActions.tsx`, `W/mobileTldrawWhiteboards.test.ts` |
| P01 | Use a native inspector with compact sheet presentation and an adaptive iPad column. Identify the selected file. Retain editor instance, selection and scroll through resizing, rotation, Save and Cancel. Test keyboard clearance and enlarged text. | `C/MobilePropertiesPanel.tsx`, `X/MobileInspectorContextTests.swift`, `X/MobilePropertyTextScalingTests.swift` |
| P02 | Show Type, status, timestamps, workspace, all tags, link count, icon and arbitrary fields. Offer creation for a missing Type. Use separate actions to initialize absent frontmatter or repair malformed source while retaining references. Keep underscore metadata hidden from ordinary property controls. | `W/mobileFrontmatterState.test.ts`, `W/mobileMissingType.ts`, `C/MobileFrontmatterStateNotice.tsx` |
| P03 | Offer text, number, date, boolean, status, URL, list and color in this order. Support add, prefilled edit, delete, submit validation and cancel. Normalize boolean switches and complete the active comma segment for lists. Honor persisted display modes before key or value heuristics. | `C/mobilePropertyValueKindOptions.ts`, `W/mobilePropertyValues.test.ts`, `S/tabletWorkspacePropertyActions.test.ts` |
| P04 | Respect existing spelling and casing. Canonicalize aliases, prevent duplicate slots and preserve quoted numbers, commas, escape sequences and special keys. Offer schema-derived values before generic status, date, URL and icon placeholders. Keep populated relationships ahead of suggestions on iPhone. | `W/localVaultFrontmatter.test.ts`, `W/mobileFrontmatterWrites.test.ts`, `W/mobileInspectorSchema.test.ts`, `X/MobilePropertyPlaceholderTests.swift` |
| P05 | Detect arbitrary relationship keys by wikilink values. Suggest Type-derived keys then `belongs_to`, `related_to`, `has`. Allow multiple targets, creation from a missing target, removal and navigation. Show typed icons and inverse links, Type instances and backlinks. Filter neighborhood groups including direct relationships. Cancel stale calculations when selection changes. | `W/mobileNeighborhood.ts`, `W/mobileWorkspaceRelationships.test.ts`, `S/useMobileInspectorReferenceGroups.test.ts`, `X/MobileNeighborhoodNavigationTests.swift` |

## Workspace operations

Mirror the 38 discriminants from [mobileWorkspaceEditing.types.ts](../../mobile/src/workspace/mobileWorkspaceEditing.types.ts) and [mobileEditingParityInventory.ts](../../mobile/src/workspace/mobileEditingParityInventory.ts) in the Swift command layer. Compare resulting note selection, metadata, ordering and file operations using [mobileWorkspaceEditing.ts](../../mobile/src/workspace/mobileWorkspaceEditing.ts). Evaluate each operation in a disposable vault, then reopen from disk. The last column names files under [W/](../../mobile/src/workspace/).

| ID | Workspace edit | Swift mapping and acceptance | Source |
| --- | --- | --- | --- |
| W01 | `hydrateNoteContent` | Read exact Markdown into the session. Derive fields, body and references, retaining file timestamps. No write or history entry. | `mobileWorkspaceHydration.ts` |
| W02 | `hydrateTextFileContent` | Load text literally. No metadata synthesis, write or history entry. | `mobileTextFileEditing.ts` |
| W03 | `updateNoteContent` | Save an accepted Markdown edit. Derive current metadata and preview while retaining the last good metadata through temporarily invalid YAML. | `mobileWorkspaceNoteContent.ts` |
| W04 | `updateTextFileContent` | Save a text file without frontmatter conversion. Reject a binary target. | `mobileTextFileEditing.test.ts` |
| W05 | `createNote` | Use E03. Validate filename uniqueness, add missing root Note Type only on successful writable creation and preserve existing or legacy definitions. | `mobileWorkspaceNoteCreation.ts`, `mobileDefaultNoteType.ts` |
| W06 | `deleteNote` | Capture original content and list positions before removing the file. Reconcile selection. | `mobileWorkspaceEditing.ts` |
| W07 | `restoreNote` | Recreate or restore exact bytes and bounded positions in both filtered and complete lists without duplication. | `mobileWorkspaceRestoration.ts` |
| W08 | `changeNoteType` | Update the Type reference, icon, tone and inspector slots. Retain the existing body. | `mobileWorkspaceNoteMutations.ts` |
| W09 | `updateProperty` | Write one typed key with P03–P04 semantics. For an explicit nonempty title-property change, also plan a filename rename when valid. If the destination collides, retain the property edit without moving the file. | `mobileWorkspaceEditing.ts`, `mobileFrontmatterWrites.ts` |
| W10 | `deleteProperty` | Remove the specified key and refresh derived fields without changing unrelated values. | `mobileFrontmatterWrites.test.ts` |
| W11 | `updatePropertyDisplayMode` | Save or clear a per-key display override in vault configuration. Verify reloaded rendering and preserve unrelated configuration. | `mobilePropertyDisplayModeEditing.ts` |
| W12 | `addRelationship` | Resolve the target and append the correct quoted wikilink reference to the original relationship key. Avoid duplicate targets. | `mobileWorkspaceRelationships.test.ts` |
| W13 | `createRelationshipTarget` | Create and link the target. Derive Type from the source schema, inherit source folder unless overridden, and apply target defaults. One default relationship serializes as a scalar, several as a list. | `mobileCreateNoteDefaults.ts`, `mobileCreateNoteFrontmatterDefaults.test.ts` |
| W14 | `removeRelationship` | Remove the specified target. Drop the key when its last reference is removed. Refresh inverse references. | `mobileWorkspaceNoteMutations.ts` |
| W15 | `renameNoteFile` | Rename a validated stem and rewrite inbound references including affected Type documents. Keep paths and selection consistent. | `mobileWorkspaceNoteMoves.ts`, `mobileTypeDefinitionPathRewrites.ts` |
| W16 | `moveNoteToFolder` | Validate a vault-relative destination, move the file and update affected references. Reject invalid or colliding paths. | `mobileWorkspacePathRewrites.test.ts` |
| W17 | `toggleFavorite` | Toggle favorite metadata and maintain the favorite index. Refresh sidebar and list. | `mobileWorkspaceNoteMutations.ts` |
| W18 | `moveFavorite` | Move up or down within the ordered favorites and persist changed indexes. Verify bounds. | `mobileWorkspaceFavoriteOrdering.ts` |
| W19 | `setArchived` | Set or clear `_archived` and update archive membership. | `mobileWorkspaceNoteMutations.ts` |
| W20 | `setOrganized` | Set or clear `_organized` and update Inbox membership. | `mobileWorkspaceNoteMutations.ts` |
| W21 | `bulkEdit` | Prepare every affected note before applying ordered child edits for archive, organize or delete. A failed prerequisite read produces zero writes. Retain the combined undo operation. | `mobilePreparedEdits.test.ts`, `mobileWorkspaceEditing.ts` |
| W22 | `createFolder` | Create a portable name at root or below the selected parent. Preserve empty folders. | `mobileWorkspaceFolderEditing.ts` |
| W23 | `renameFolder` | Rename a subtree and rewrite affected paths, wikilinks and Type references. Exclude similarly prefixed siblings. | `mobileWorkspaceFolderEditing.ts`, `mobileWorkspacePathRewrites.ts` |
| W24 | `deleteFolder` | Remove the intended subtree and reconcile selection and navigation. Retain restoration data. | `mobileWorkspaceFolderEditing.ts` |
| W25 | `restoreFolder` | Restore the folder path during undo, then restore affected entries in the planned order. | `mobileWorkspaceRestoration.ts` |
| W26 | `createTypeDefinition` | Create a Type document with normalized name and sidebar identity, rejecting equivalent names and existing path collisions. | `mobileWorkspaceTypeEditing.ts` |
| W27 | `updateTypeDefinition` | Edit schema defaults, relationships, multiline template, icon, color, label, display properties, sort and visibility. Create an instance to verify the defaults. | `mobileTypeDefinitionSchema.ts`, `mobileTypeDefinitions.ts` |
| W28 | `renameTypeDefinition` | Rename the Type file and update instance and schema references while preserving custom labels. | `mobileWorkspaceTypeRename.ts` |
| W29 | `moveTypeSection` | Reorder Type sections and persist ordering metadata. Moving past a boundary leaves order intact. | `mobileWorkspaceTypeEditing.ts` |
| W30 | `deleteTypeDefinition` | Remove the definition and its sidebar section. Check affected instances and the missing-Type affordance. | `mobileWorkspaceTypeEditing.ts` |
| W31 | `restoreTypeDefinition` | Restore the original document and schema, using the original raw content when available. | `mobileWorkspaceRestoration.ts` |
| W32 | `createView` | Allocate a unique saved-view filename and persist definition and ordering. | `mobileSavedViews.ts` |
| W33 | `updateView` | Save filters, list properties, icon, color and sort without losing identity. Compare parsed results and visible membership. | `mobileWorkspaceViewEdits.ts` |
| W34 | `moveView` | Change sidebar order, persist dense ordering and preserve each view's filters. | `mobileSavedViews.ts` |
| W35 | `deleteView` | Delete only the selected definition and reconcile sidebar and selection. | `mobileWorkspaceViewEdits.ts` |
| W36 | `restoreView` | Restore the view definition, filename and previous position without duplicate rows. | `mobileWorkspaceRestoration.ts` |
| W37 | `updatePrimaryNoteListProperties` | Preserve independent Inbox and All Notes display choices, including All Notes file visibility and reset. | `mobilePrimaryNoteListPropertiesEditing.test.ts` |
| W38 | `setDefaultNoteWidth` | Save the vault default width independently of note-specific `_width`. Avoid a write for an unchanged default. | `mobileNoteWidth.test.ts`, `mobileWorkspaceViewEdits.ts` |

## Save, sync and recovery

| ID | Swift responsibility and acceptance | Source anchors |
| --- | --- | --- |
| R01 | Hold cached previews read-only until exact disk content arrives. Distinguish unread, empty and failed reads. Provide loading, retry and cancellation. Ignore retired vault generations and preserve dirty drafts. Reconcile index scans that overlap writes. | `W/mobileNoteRead.ts`, `W/workspaceReloadReconciliation.ts`, ADRs 0285 and 0295 |
| R02 | Keep user changes distinct from hydration, initial empty serialization, no-op normalization and appearance changes. Save only accepted edits. Preserve raw YAML on body edits, exact supported markup, unknown source and attachment paths. | `C/MobileWysiwygDocumentSerialization.test.ts`, `C/MobileWysiwygEditorLifecycle.native.test.ts`, `W/mobileDocumentContent.test.ts` |
| R03 | Track dirty state, content revision and file identity. Match the 250 ms source idle-save delay. Flush on explicit save, leaving the document or switching modes. Verify late acknowledgements cannot overwrite newer text, steal focus or clear an unsaved draft. | `W/mobileEditorDraft.ts`, `C/useMobileSourceEditorDraft.test.ts`, `W/editorSaveGate.test.ts` |
| R04 | Defer foreground autosync while input is focused. For manual or background replacement, vault switches and restart, freeze editing, invalidate stale saves, obtain final content and drain writes. A failed read or write blocks replacement and resumes the intact draft. After checkout, discard obsolete callbacks and read fresh disk content. | `W/workspaceSyncEditors.ts`, `W/editorSaveGate.test.ts`, ADRs 0196 and 0235 |
| R05 | Coordinate filesystem work by real root. Lock affected paths in sorted order and isolate configuration writes. Prepare unread originals before mutation. On failure roll back only the matching optimistic projection, preserve newer changes and expose Retry. Never replay a completed move or delete. | `W/mobilePreparedEditConcurrency.test.ts`, `W/git/workspaceWriteQueue.test.ts`, ADR 0300 |
| R06 | Journal complete intended bytes and prior digest outside the vault before atomic replacement. Key by stable home-relative root. Recover before reads, indexing or mutation. Replay only against matching previous bytes, accept already-completed replacements, retain both versions on mismatch and reject symlinks. Test interruptions before and after each write boundary. | `N/WorkspaceTextRecovery.swift`, `N/ManagedWorkspaceText.swift`, `N/WorkspaceEntryRecovery.swift`, ADR 0203 |
| R07 | Keep text undo local to the document. Bound workspace history at 100 entries with independent undo and redo. Exclude hydration and restoration from new entries. Exercise rename, deletion, relationship creation and multi-file edits with exact disk readback. | `S/tabletWorkspaceHistory.ts`, `S/tabletWorkspaceHistory.test.ts`, `S/tabletWorkspaceHistoryMetadata.test.ts` |
| R08 | Preserve a recoverable draft through backgrounding and resume. Bound asynchronous document reads and cancel stale work on retirement. Preserve an issued final save. Defer recovery during replacement. If a bridge remains during migration, test its ten-second timeout and 32-request cap. | `C/nativeEditorRecovery.test.ts`, `C/MobileWysiwygDocumentReadLifetime.native.test.ts`, `X/MobileEditorResumeTests.swift`, ADR 0235 |

## Native reuse and proof

Use the Swift sources listed by [TolariaWorkspaceFiles](../../mobile/modules/tolaria-workspace-access/Package.swift) for file safety, coordination, bookmarks, index, import, text and entry recovery, linked-folder sessions and conflict handling. Expose the necessary operations through a Swift package product and façade or compile the underlying sources into a shared target. Keep the Expo bridge separate. Port [UIKit key routing](../../mobile/modules/tolaria-key-commands/ios/TolariaKeyCommandsModule.swift) to the native scene's responder chain.

For each row, record the fixture, device, build, interaction, expected visible result and actual disk diff. Capture the phone and tablet separately. Include small and large vaults, offline images, malformed content, stale selections, read-only access, aborts, failure injection, relaunch and retry. Use [native platform tests](../../mobile/native-ui-tests/) and [mobile verification scripts](../../mobile/scripts/) as behavioral references. In particular, reproduce the assertions in `A/assert-ios-workspace-persistence.mjs`, `A/assert-ios-write-recovery.mjs`, `A/assert-ios-source-selection.mjs`, `A/assert-ios-editing-qa.mjs` and the `assert-ios-wysiwyg-*` scripts using Swift fixtures and native UI assertions. Attach before/after Markdown and a regression test for serialization changes, plus screenshots or short interaction clips and build-labeled transition measurements for affected UI flows.
