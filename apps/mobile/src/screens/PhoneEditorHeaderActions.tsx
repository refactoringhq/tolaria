import { SidebarSimple } from "phosphor-react-native";
import { Platform } from "react-native";
import { mobileText } from "../i18n/mobileText";
import { MobileIconButton } from "../ui/MobileIconButton";
import { useMobileColors, useMobileMetrics } from "../ui/theme/useMobileTheme";
import { MobileEditorToolbarFileActions } from "./MobileEditorToolbarFileActions";
import type {
	EditorToolbarProps,
	PhoneEditorHeader,
} from "./TabletEditorPanel.types";

type SidebarButtonProps = {
	label: string;
	mirrored?: boolean;
	onPress: () => void;
	testID: string;
};

function PhoneEditorSidebarButton({
	label,
	mirrored = false,
	onPress,
	testID,
}: SidebarButtonProps) {
	const mobileColors = useMobileColors();
	const toolbarAction = useMobileMetrics().toolbarAction;
	return (
		<MobileIconButton
			accessibilityLabel={label}
			testID={testID}
			onPress={onPress}
		>
			<SidebarSimple
				color={mobileColors.textMuted}
				mirrored={mirrored}
				size={toolbarAction.iconSize}
			/>
		</MobileIconButton>
	);
}

export function PhoneEditorNoteListButton({
	header,
}: {
	header: PhoneEditorHeader;
}) {
	return (
		<PhoneEditorSidebarButton
			label={mobileText("phone.action.backToNotes")}
			onPress={header.onOpenNoteList}
			testID="editor-note-list-action"
		/>
	);
}

export function PhoneEditorHeaderActions({
	header,
	...props
}: EditorToolbarProps & { header: PhoneEditorHeader }) {
	const propertiesButton = (
		<PhoneEditorSidebarButton
			label={mobileText("editor.toolbar.openProperties")}
			mirrored
			onPress={header.onOpenProperties}
			testID="editor-properties-action"
		/>
	);
	const fileActions = <MobileEditorToolbarFileActions {...props} />;

	return Platform.OS === "ios" ? (
		<>
			{propertiesButton}
			{fileActions}
		</>
	) : (
		<>
			{fileActions}
			{propertiesButton}
		</>
	);
}
