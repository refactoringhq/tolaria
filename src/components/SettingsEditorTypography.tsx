import { EDITOR_TAB_INDENT_WIDTH_OPTIONS } from "../lib/editorTabIndentWidth";
import {
	EDITOR_FONT_CHOICES,
	EDITOR_FONT_SIZE_OPTIONS,
	type EditorFontChoice,
} from "../lib/editorTypography";
import type { TranslationKey } from "../lib/i18n";
import { isTauri } from "../mock-tauri";
import { SelectControl, SettingsRow } from "./SettingsControls";
import type { SettingsBodyProps, Translate } from "./settingsPanelModel";
import { Input } from "./ui/input";

type EditorTypographySettingsProps = Pick<
	SettingsBodyProps,
	| "t"
	| "editorFontChoice"
	| "setEditorFontChoice"
	| "editorCustomFont"
	| "setEditorCustomFont"
	| "editorFontSize"
	| "setEditorFontSize"
	| "editorTabIndentWidth"
	| "setEditorTabIndentWidth"
	| "codeBlockFontChoice"
	| "setCodeBlockFontChoice"
	| "codeBlockCustomFont"
	| "setCodeBlockCustomFont"
	| "codeBlockFontSize"
	| "setCodeBlockFontSize"
>;

function fontChoiceLabelKey(choice: EditorFontChoice): TranslationKey {
	switch (choice) {
		case "default":
			return "settings.editorFont.default";
		case "system":
			return "settings.editorFont.system";
		case "serif":
			return "settings.editorFont.serif";
		case "mono":
			return "settings.editorFont.mono";
		case "custom":
			return "settings.editorFont.custom";
	}
}

function codeBlockFontChoiceLabelKey(choice: EditorFontChoice): TranslationKey {
	return choice === "default"
		? "settings.codeBlockFont.default"
		: fontChoiceLabelKey(choice);
}

function fontSizeOptions(t: Translate, currentSize: number) {
	const sizes = new Set<number>([...EDITOR_FONT_SIZE_OPTIONS, currentSize]);
	return [...sizes]
		.sort((left, right) => left - right)
		.map((size) => ({
			value: `${size}`,
			label: t("settings.editorFontSize.option", { size }),
		}));
}

function CustomFontInput({
	t,
	editorCustomFont,
	setEditorCustomFont,
}: Pick<
	EditorTypographySettingsProps,
	"t" | "editorCustomFont" | "setEditorCustomFont"
>) {
	return (
		<Input
			value={editorCustomFont}
			placeholder={t("settings.editorFont.customPlaceholder")}
			aria-label={t("settings.editorFont.customLabel")}
			onChange={(event) => setEditorCustomFont(event.target.value)}
			data-testid="settings-editor-custom-font"
			className="mt-2 w-full bg-transparent"
		/>
	);
}

interface EditorFontSettingsProps {
	t: Translate;
	fontChoice: EditorFontChoice;
	setFontChoice: (choice: EditorFontChoice) => void;
	customFont: string;
	setCustomFont: (font: string) => void;
}

function EditorFontSettings({
	t,
	fontChoice,
	setFontChoice,
	customFont,
	setCustomFont,
}: EditorFontSettingsProps) {
	return (
		<SettingsRow
			label={t("settings.editorFont.label")}
			description={t("settings.editorFont.description")}
		>
			<SelectControl
				ariaLabel={t("settings.editorFont.label")}
				value={fontChoice}
				onValueChange={(value) => setFontChoice(value as EditorFontChoice)}
				options={EDITOR_FONT_CHOICES.map((choice) => ({
					value: choice,
					label: t(fontChoiceLabelKey(choice)),
				}))}
				testId="settings-editor-font"
			/>
			{fontChoice === "custom" && (
				<CustomFontInput
					t={t}
					editorCustomFont={customFont}
					setEditorCustomFont={setCustomFont}
				/>
			)}
		</SettingsRow>
	);
}

interface CodeBlockTypographySettingsProps {
	t: Translate;
	fontChoice: EditorFontChoice;
	setFontChoice: (choice: EditorFontChoice) => void;
	customFont: string;
	setCustomFont: (font: string) => void;
	fontSize: number;
	setFontSize: (size: number) => void;
}

function CodeBlockTypographySettings({
	t,
	fontChoice,
	setFontChoice,
	customFont,
	setCustomFont,
	fontSize,
	setFontSize,
}: CodeBlockTypographySettingsProps) {
	return (
		<>
			<SettingsRow
				label={t("settings.codeBlockFont.label")}
				description={t("settings.codeBlockFont.description")}
			>
				<SelectControl
					ariaLabel={t("settings.codeBlockFont.label")}
					value={fontChoice}
					onValueChange={(value) => setFontChoice(value as EditorFontChoice)}
					options={EDITOR_FONT_CHOICES.map((choice) => ({
						value: choice,
						label: t(codeBlockFontChoiceLabelKey(choice)),
					}))}
					testId="settings-code-block-font"
				/>
				{fontChoice === "custom" && (
					<Input
						value={customFont}
						placeholder={t("settings.editorFont.customPlaceholder")}
						aria-label={t("settings.codeBlockFont.customLabel")}
						onChange={(event) => setCustomFont(event.target.value)}
						data-testid="settings-code-block-custom-font"
						className="mt-2 w-full bg-transparent"
					/>
				)}
			</SettingsRow>
			<SettingsRow
				label={t("settings.codeBlockFontSize.label")}
				description={t("settings.codeBlockFontSize.description")}
			>
				<SelectControl
					ariaLabel={t("settings.codeBlockFontSize.label")}
					value={`${fontSize}`}
					onValueChange={(value) => setFontSize(Number(value))}
					options={fontSizeOptions(t, fontSize)}
					testId="settings-code-block-font-size"
				/>
			</SettingsRow>
		</>
	);
}


interface EditorLayoutSettingsProps {
	t: Translate;
	fontSize: number;
	setFontSize: (size: number) => void;
	tabIndentWidth: number;
	setTabIndentWidth: (width: number) => void;
}

function EditorLayoutSettings({
	t,
	fontSize,
	setFontSize,
	tabIndentWidth,
	setTabIndentWidth,
}: EditorLayoutSettingsProps) {
	return (
		<>
			<SettingsRow
				label={t("settings.editorTabIndentWidth.label")}
				description={t("settings.editorTabIndentWidth.description")}
			>
				<SelectControl
					ariaLabel={t("settings.editorTabIndentWidth.label")}
					value={`${tabIndentWidth}`}
					onValueChange={(value) => setTabIndentWidth(Number(value))}
					options={EDITOR_TAB_INDENT_WIDTH_OPTIONS.map((width) => ({
						value: `${width}`,
						label: t("settings.editorTabIndentWidth.option", { width }),
					}))}
					testId="settings-editor-tab-indent-width"
				/>
			</SettingsRow>
			<SettingsRow
				label={t("settings.editorFontSize.label")}
				description={t("settings.editorFontSize.description")}
			>
				<SelectControl
					ariaLabel={t("settings.editorFontSize.label")}
					value={`${fontSize}`}
					onValueChange={(value) => setFontSize(Number(value))}
					options={fontSizeOptions(t, fontSize)}
					testId="settings-editor-font-size"
				/>
			</SettingsRow>
		</>
	);
}

export function EditorTypographySettings({
	t,
	editorFontChoice,
	setEditorFontChoice,
	editorCustomFont,
	setEditorCustomFont,
	editorFontSize,
	setEditorFontSize,
	editorTabIndentWidth,
	setEditorTabIndentWidth,
	codeBlockFontChoice,
	setCodeBlockFontChoice,
	codeBlockCustomFont,
	setCodeBlockCustomFont,
	codeBlockFontSize,
	setCodeBlockFontSize,
}: EditorTypographySettingsProps) {
	return (
		<>
			<EditorFontSettings
				t={t}
				fontChoice={editorFontChoice}
				setFontChoice={setEditorFontChoice}
				customFont={editorCustomFont}
				setCustomFont={setEditorCustomFont}
			/>
			{isTauri() && (
				<CodeBlockTypographySettings
					t={t}
					fontChoice={codeBlockFontChoice}
					setFontChoice={setCodeBlockFontChoice}
					customFont={codeBlockCustomFont}
					setCustomFont={setCodeBlockCustomFont}
					fontSize={codeBlockFontSize}
					setFontSize={setCodeBlockFontSize}
				/>
			)}
			<EditorLayoutSettings
				t={t}
				fontSize={editorFontSize}
				setFontSize={setEditorFontSize}
				tabIndentWidth={editorTabIndentWidth}
				setTabIndentWidth={setEditorTabIndentWidth}
			/>
		</>
	);
}
