import type { ReactElement } from "react";
import { type RefreshControlProps, ScrollView } from "react-native";
import { MobileFilePreview } from "../components/workspace/MobileFilePreview";
import { MobileLayoutProbeReadout } from "../qa/MobileLayoutProbeReadout";
import { useMobileLayoutProbe } from "../qa/mobileLayoutProbe";
import { MobilePanel } from "../ui/MobilePanel";
import { useMobileStyles } from "../ui/theme/useMobileTheme";
import { useMobileAttachmentImporter } from "../workspace/mobileAttachmentImport";
import { useMobileAttachmentLinkOpener } from "../workspace/mobileAttachmentOpen";
import type { MobileNoteReadState } from "../workspace/mobileNoteRead";
import { mobileSpreadsheetNeedsFallback } from "../workspace/mobileSpreadsheetFormat";
import type { MobileNote } from "../workspace/mobileWorkspaceModel";
import { useMobilePullToSync } from "../workspace/useMobilePullToSync";
import { useMobileWikilinkNavigation } from "../workspace/useMobileWikilinkNavigation";
import { MobileEditorToolbar } from "./MobileEditorToolbar";
import type {
	EditorFileMode,
	EditorPanelBodyProps,
	EditorToolbarProps,
	TabletEditorPanelProps,
} from "./TabletEditorPanel.types";
import {
	EditorModeFailure,
	EmptyEditorPanel,
	MobileFilePreviewFallback,
	MobileNoteReadFallback,
	MobileSpreadsheetFallback,
	TabletEditorContent,
} from "./TabletEditorPanelChrome";
import { createEditorContentProps } from "./TabletEditorPanelPropsBuilder";
import { createEditorPanelStyles } from "./TabletEditorPanelStyles";
import {
	editorFileMode,
	useEditorPanelSourceMode,
} from "./useEditorPanelSourceMode";
import { useStableMobileEditorCallback } from "./useStableMobileEditorCallback";
import { useTableOfContentsScroll } from "./useTableOfContentsScroll";

export type { EditorEditingMode } from "./TabletEditorPanel.types";

type EditorPanelBodyViewProps = EditorPanelBodyProps & {
	refreshControl?: ReactElement<RefreshControlProps>;
};

type EditorPanelBodyRendererProps = EditorPanelBodyViewProps & {
	panelStyles: ReturnType<typeof createEditorPanelStyles>["panelStyles"];
	themeStyles: ReturnType<typeof createEditorPanelStyles>;
};

type EditorPanelBodyRenderer = (
	props: EditorPanelBodyRendererProps,
) => ReactElement | null;

export const TabletEditorPanel = (props: TabletEditorPanelProps) => {
	const services = useEditorPanelServices(props);
	if (!props.note) return <EmptyEditorPanel />;
	return (
		<NoteEditorPanel note={props.note} props={props} services={services} />
	);
};

type EditorPanelServices = ReturnType<typeof useEditorPanelServices>;

type NoteEditorPanelProps = {
	note: MobileNote;
	props: TabletEditorPanelProps;
	services: EditorPanelServices;
};

type EditorPanelView = ReturnType<typeof createEditorPanelView>;

function useEditorPanelServices(props: TabletEditorPanelProps) {
	const vaultRootUri = props.vaultRootUri ?? null;
	return {
		importAttachment: useMobileAttachmentImporter(vaultRootUri),
		layoutProbe: useMobileLayoutProbe(props.layoutProbe ?? false),
		openLink: useMobileAttachmentLinkOpener(vaultRootUri),
		refreshControl: useMobilePullToSync(),
		sourceMode: useEditorPanelSourceMode({
			initialEditingMode: props.initialEditingMode ?? "wysiwyg",
			note: props.note,
			onRawEditorActiveChange: props.phoneHeader?.onRawEditorActiveChange,
			onRegisterEditorCommands: props.onRegisterEditorCommands,
		}),
		tableOfContents: useTableOfContentsScroll(
			props.tableOfContentsTarget ?? null,
			props.onTableOfContentsScrollProof,
		),
		updateContent: useStableMobileEditorCallback(props.onUpdateContent),
		wikilinks: useMobileWikilinkNavigation(
			props.notes,
			props.onNavigateWikilink,
		),
	};
}

function NoteEditorPanel({ note, props, services }: NoteEditorPanelProps) {
	const { panelStyles } = useMobileStyles(createEditorPanelStyles);
	const view = createEditorPanelView(note, props, services);
	return (
		<MobilePanel
			{...services.layoutProbe.probe("editor.panel")}
			style={panelStyles.panel}
			testID="editor-panel"
		>
			<MobileEditorToolbar {...createEditorToolbarProps(note, props, view)} />
			<EditorModeFailure failed={services.sourceMode.failed} />
			<EditorPanelBody
				compact={props.compact}
				contentProps={view.contentProps}
				fileMode={view.fileMode}
				note={note}
				noteRead={props.noteRead}
				onScroll={services.tableOfContents.onScroll}
				onScrollViewRef={services.tableOfContents.setScrollViewNode}
				refreshControl={services.refreshControl}
			/>
			{services.wikilinks.notice}
			{props.layoutProbe ? (
				<MobileLayoutProbeReadout
					metrics={services.layoutProbe.metrics}
					testID="editor-layout-metrics"
				/>
			) : null}
		</MobilePanel>
	);
}

function createEditorPanelView(
	note: MobileNote,
	props: TabletEditorPanelProps,
	services: EditorPanelServices,
) {
	const fileMode = editorFileMode(note);
	const plainText = fileMode === "text";
	const editing = canEditCurrentNote(
		fileMode,
		props.initialEditing ?? true,
		props.noteRead,
	);
	const editingMode = plainText ? "source" : services.sourceMode.editingMode;
	const contentProps = createEditorContentProps(
		{
			...props,
			note,
			onNavigateWikilink: services.wikilinks.navigateWikilink,
			onUpdateContent: services.updateContent,
		},
		note,
		{
			editing,
			editingMode,
			layoutProbe: services.layoutProbe.probe,
			onImportAttachment: services.importAttachment,
			onOpenLink: services.openLink,
			onTableOfContentsTargetLayout: services.tableOfContents.onTargetLayout,
			plainText,
		},
	);
	return {
		contentProps,
		editing,
		editingMode,
		fileMode,
		toggleSourceMode: services.sourceMode.toggle,
	};
}

function createEditorToolbarProps(
	note: MobileNote,
	props: TabletEditorPanelProps,
	view: EditorPanelView,
): EditorToolbarProps {
	return {
		editing: view.editing,
		editingMode: view.editingMode,
		fileMode: view.fileMode,
		leading: props.leading,
		note,
		onOpenMoreActions: props.onOpenMoreActions,
		onOpenTableOfContents: props.onOpenTableOfContents,
		onToggleFavorite: props.onToggleFavorite,
		onToggleSourceMode: view.toggleSourceMode,
		phoneHeader: props.phoneHeader,
		renameFilename: props.renameFilename,
		trailing: props.trailing,
		typeDefinitions: props.typeDefinitions,
	};
}

function EditorPanelBody(props: EditorPanelBodyViewProps) {
	const themeStyles = useMobileStyles(createEditorPanelStyles);
	return selectEditorPanelBodyRenderer(props)({
		...props,
		panelStyles: themeStyles.panelStyles,
		themeStyles,
	});
}

function selectEditorPanelBodyRenderer(
	props: EditorPanelBodyViewProps,
): EditorPanelBodyRenderer {
	if (noteReadFallbackState(props.noteRead)) return renderNoteReadBody;
	if (props.fileMode === "binary") return renderBinaryFileBody;
	if (
		mobileSpreadsheetNeedsFallback(props.note, props.contentProps.editingMode)
	)
		return renderSpreadsheetFallbackBody;
	return props.contentProps.editing
		? renderEditableNoteBody
		: renderReadOnlyNoteBody;
}

function renderNoteReadBody({
	compact,
	noteRead,
}: EditorPanelBodyRendererProps) {
	const state = noteReadFallbackState(noteRead);
	return state ? (
		<MobileNoteReadFallback compact={compact} state={state} />
	) : null;
}

function renderBinaryFileBody({
	note,
	contentProps,
	panelStyles,
}: EditorPanelBodyRendererProps) {
	return (
		<MobileFilePreview
			note={note}
			vaultRootUri={contentProps.vaultRootUri}
			fallback={
				<ScrollView
					contentContainerStyle={panelStyles.filePreviewContent}
					scrollsToTop={false}
					testID="editor-scroll"
				>
					<MobileFilePreviewFallback
						note={note}
						typeDefinitions={contentProps.typeDefinitions}
					/>
				</ScrollView>
			}
		/>
	);
}

function renderSpreadsheetFallbackBody() {
	return <MobileSpreadsheetFallback />;
}

function renderEditableNoteBody({
	contentProps,
	panelStyles,
	refreshControl,
}: EditorPanelBodyRendererProps) {
	return (
		<ScrollView
			contentContainerStyle={{ flexGrow: 1 }}
			nestedScrollEnabled
			refreshControl={refreshControl}
			scrollsToTop={false}
			style={panelStyles.editorHost}
			testID="editor-scroll"
		>
			<TabletEditorContent {...contentProps} />
		</ScrollView>
	);
}

function renderReadOnlyNoteBody({
	compact,
	contentProps,
	note,
	onScroll,
	onScrollViewRef,
	panelStyles,
	refreshControl,
	themeStyles,
}: EditorPanelBodyRendererProps) {
	return (
		<ScrollView
			contentContainerStyle={readModeContentStyle(themeStyles, note, compact)}
			// Android: without it the editor WebView keeps the swipe and a read-only note never scrolls.
			nestedScrollEnabled
			onScroll={onScroll}
			ref={onScrollViewRef}
			refreshControl={refreshControl}
			scrollsToTop={false}
			scrollEventThrottle={16}
			style={panelStyles.editorHost}
			testID="editor-scroll"
		>
			<TabletEditorContent {...contentProps} />
		</ScrollView>
	);
}

function canEditCurrentNote(
	fileMode: EditorFileMode,
	editing: boolean,
	noteRead?: MobileNoteReadState,
) {
	return fileMode !== "binary" && editing && noteRead?.status !== "loading";
}

function noteReadFallbackState(noteRead: MobileNoteReadState | undefined) {
	if (!noteRead || noteRead.status === "ready") return null;
	return noteRead;
}

function readModeContentStyle(
	themeStyles: ReturnType<typeof createEditorPanelStyles>,
	note: MobileNote,
	compact: boolean,
) {
	const { panelStyles } = themeStyles;
	return [
		panelStyles.content,
		note.noteWidth === "wide" ? panelStyles.contentWide : null,
		compact ? panelStyles.contentCompact : null,
	];
}
