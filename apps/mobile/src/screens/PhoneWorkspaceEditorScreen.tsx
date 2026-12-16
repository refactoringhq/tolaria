import { View } from "react-native";
import { probeProps } from "../qa/mobileLayoutProbe";
import { useMobileStyles } from "../ui/theme/useMobileTheme";
import type { RegisterMobileEditorCommands } from "../workspace/mobileEditorCommands";
import type { MobileNote } from "../workspace/mobileWorkspaceModel";
import { PhoneBackButton, PhoneTopBar } from "./PhoneWorkspaceChrome";
import type { PhoneWorkspaceEditorOptions } from "./phoneWorkspaceEditorOptions";
import type {
	PhoneTableOfContentsTargetRequest,
	PhoneWorkspaceController,
	PhoneWorkspaceStateViewProps,
} from "./phoneWorkspaceScreenSupport";
import { createThemeStyles } from "./phoneWorkspaceStyles";
import { TabletEditorPanel } from "./TabletEditorPanel";
import type { PhoneEditorHeader } from "./TabletEditorPanel.types";
import { phoneEditorBackAction } from "./usePhoneWikilinkHistory";

type PhoneEditorBodyProps = {
	controller: PhoneWorkspaceController;
	onEditorBodyReady?: () => void;
	notes: MobileNote[];
	onNavigateWikilink: (target: string) => void;
	onBack?: () => void;
	onRegisterEditorCommands?: RegisterMobileEditorCommands;
	options: PhoneWorkspaceEditorOptions;
	phoneHeader: PhoneEditorHeader;
	sourceModeRequest: number;
	tableOfContentsTarget: PhoneTableOfContentsTargetRequest | null;
};

function phoneEditorProbeOptions(options: PhoneWorkspaceEditorOptions) {
	return {
		layoutProbe: options.layoutProbe,
		sourceIdleSave: options.sourceIdleSave,
		sourceSelectionProbe: options.sourceSelectionProbe,
		wysiwygAutocompleteProbe: options.wysiwygAutocompleteProbe,
		wysiwygExternalLinkProbe: options.wysiwygExternalLinkProbe,
		wysiwygFormatCommandProbe: options.wysiwygFormatCommandProbe,
		wysiwygInputTransformProbe: options.wysiwygInputTransformProbe,
		wysiwygMarkdownBlockProbe: options.wysiwygMarkdownBlockProbe,
		wysiwygMathEditProbe: options.wysiwygMathEditProbe,
		wysiwygTableCommandMutationProbe: options.wysiwygTableCommandMutationProbe,
		wysiwygWikilinkInsertProbe: options.wysiwygWikilinkInsertProbe,
		wysiwygMutationProbe: options.wysiwygMutationProbe,
	};
}

function PhoneEditorBody(props: PhoneEditorBodyProps) {
	const { controller, notes, onBack, options, sourceModeRequest } = props;
	const sourceModeRequested = sourceModeRequest > 0;

	return (
		<TabletEditorPanel
			key={`phone-editor-${sourceModeRequest}`}
			{...phoneEditorProbeOptions(options)}
			blocks={controller.editorBlocks}
			bullets={controller.editorBullets}
			compact
			initialEditing={sourceModeRequested || options.initialEditorEditing}
			initialEditingMode={
				sourceModeRequested ? "source" : options.initialEditorEditingMode
			}
			leading={onBack ? <PhoneBackButton onBack={onBack} /> : undefined}
			note={controller.selectedNote}
			noteRead={controller.selectedNoteRead}
			onEditorBodyReady={props.onEditorBodyReady}
			notes={notes}
			onNavigateWikilink={props.onNavigateWikilink}
			onOpenMoreActions={controller.onOpenMoreActions}
			onRegisterEditorCommands={props.onRegisterEditorCommands}
			onToggleFavorite={controller.onToggleFavorite}
			onUpdateContent={controller.onUpdateNoteContent}
			phoneHeader={props.phoneHeader}
			renameFilename={{
				value: controller.readOnlyForm.filenameStem,
				notes,
				onChange: controller.onFilenameStemChange,
				onSubmit: controller.onRenameNoteFile,
			}}
			tableOfContentsTarget={props.tableOfContentsTarget}
			typeDefinitions={controller.snapshot.typeDefinitions}
			vaultRootUri={controller.vaultRootUri}
		/>
	);
}

export function PhoneEditorScreen(props: PhoneWorkspaceStateViewProps) {
	const {
		controller,
		editorBack,
		options,
		openList,
		onRegisterEditorCommands,
		openProperties,
		phoneLayoutProbe,
		sourceModeRequest,
		suggestionNotes,
		tableOfContentsTarget,
	} = props;
	const { styles } = useMobileStyles(createThemeStyles);
	return (
		<View
			{...probeProps(phoneLayoutProbe, "phone.editor.screen")}
			style={styles.screen}
			testID="phone-editor-screen"
		>
			{!controller.selectedNote && <PhoneTopBar title="" onBack={openList} />}
			<PhoneEditorBody
				controller={controller}
				onEditorBodyReady={props.onEditorBodyReady}
				notes={suggestionNotes}
				onNavigateWikilink={editorBack.navigate}
				onBack={phoneEditorBackAction(editorBack)}
				onRegisterEditorCommands={onRegisterEditorCommands}
				options={options}
				phoneHeader={{
					onOpenNoteList: openList,
					onOpenProperties: openProperties,
					onRawEditorActiveChange: props.onRawEditorActiveChange,
				}}
				sourceModeRequest={sourceModeRequest}
				tableOfContentsTarget={tableOfContentsTarget}
			/>
		</View>
	);
}
