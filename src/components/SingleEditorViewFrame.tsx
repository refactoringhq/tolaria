import { components } from "@blocknote/mantine";
import {
	BlockNoteViewRaw,
	ComponentsContext,
	type useCreateBlockNote,
} from "@blocknote/react";
import { MantineContext, MantineProvider } from "@mantine/core";
import { type RefObject, useContext } from "react";
import type { AppLocale } from "../lib/i18n";
import { getRuntimeStyleNonce } from "../lib/runtimeStyleNonce";
import type { VaultEntry } from "../types";
import {
	type BlockNoteRenderRecoveryReason,
	blockNoteRenderRecoveryReason,
} from "./blockNoteRenderRecovery";
import { repairEditorDocumentForRenderRecovery } from "./blockNoteRenderRecoveryDocument";
import { CodeBlockCopyButton } from "./codeBlockCopyControls";
import { EditorInteractionControllers } from "./EditorInteractionControllers";
import { ImageLightbox } from "./ImageLightbox";
import { RenderRecoveryBoundary } from "./RenderRecoveryBoundary";
import type { SuggestionAction } from "./singleEditorSuggestionItems";
import { VaultExpressionProvider } from "./VaultExpressionContext";

const TOLARIA_OWNED_DEFAULT_UI = {
	emojiPicker: false,
	filePanel: false,
	formattingToolbar: false,
	linkToolbar: false,
	sideMenu: false,
	slashMenu: false,
	tableHandles: false,
} as const;

const TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR = [
	'[role="menu"]',
	'[role="dialog"]',
	"button[aria-haspopup]",
	"input",
	"textarea",
	'[contenteditable="true"]',
].join(", ");

function handleToolbarMouseDownCapture(
	event: Pick<React.MouseEvent<HTMLElement>, "target" | "preventDefault">,
) {
	const target = event.target;
	if (
		!(target instanceof HTMLElement) ||
		target.closest(TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR)
	)
		return;
	event.preventDefault();
}

function BlockNoteViewWithComponents(
	props: React.ComponentProps<typeof BlockNoteViewRaw>,
) {
	const { children, className, theme, ...rest } = props;
	return (
		<ComponentsContext.Provider value={components}>
			<BlockNoteViewRaw
				{...rest}
				className={["bn-mantine", className].filter(Boolean).join(" ")}
				data-mantine-color-scheme={theme === "dark" ? "dark" : "light"}
				theme={theme}
			>
				{children}
			</BlockNoteViewRaw>
		</ComponentsContext.Provider>
	);
}

function SharedContextBlockNoteView(
	props: React.ComponentProps<typeof BlockNoteViewRaw>,
) {
	if (useContext(MantineContext))
		return <BlockNoteViewWithComponents {...props} />;
	return (
		<MantineProvider
			withCssVariables={false}
			getStyleNonce={getRuntimeStyleNonce}
			getRootElement={() => undefined}
		>
			<BlockNoteViewWithComponents {...props} />
		</MantineProvider>
	);
}

export interface SingleEditorViewFrameProps {
	currentContent: string;
	cssVars: React.CSSProperties;
	containerRef: RefObject<HTMLDivElement | null>;
	copyTarget:
		| React.ComponentProps<typeof CodeBlockCopyButton>["copyTarget"]
		| null;
	clearCopyTarget: () => void;
	editor: ReturnType<typeof useCreateBlockNote>;
	entries: VaultEntry[];
	locale: AppLocale;
	editable: boolean;
	sourceEntry?: VaultEntry | null;
	vaultPath?: string;
	theme: "light" | "dark";
	isDragOver: boolean;
	handleCopyCapture: React.ClipboardEventHandler<HTMLDivElement>;
	handleFocusCapture: React.FocusEventHandler<HTMLDivElement>;
	handleMouseDownCapture: React.MouseEventHandler<HTMLDivElement>;
	handleMouseMove: React.MouseEventHandler<HTMLDivElement>;
	handlePasteCapture: React.ClipboardEventHandler<HTMLDivElement>;
	handleEditorChange: () => void;
	imageLightbox: Pick<
		React.ComponentProps<typeof ImageLightbox>,
		"image" | "locale" | "onClose"
	>;
	suggestionMenuItems: Omit<
		React.ComponentProps<typeof EditorInteractionControllers>,
		"editor" | "locale" | "onToolbarMouseDown" | "runEditorAction"
	>;
	runEditorAction: (action: SuggestionAction) => void;
	onRecoveryFallback?: (reason: BlockNoteRenderRecoveryReason) => void;
}

function EditorRecoveryContent(
	props: Pick<
		SingleEditorViewFrameProps,
		| "currentContent"
		| "editor"
		| "entries"
		| "locale"
		| "editable"
		| "sourceEntry"
		| "vaultPath"
		| "theme"
		| "suggestionMenuItems"
		| "runEditorAction"
		| "onRecoveryFallback"
		| "handleEditorChange"
	>,
) {
	return (
		<RenderRecoveryBoundary
			classifyError={blockNoteRenderRecoveryReason}
			maxRemounts={1}
			surface="editor"
			onFallback={props.onRecoveryFallback}
			onRecover={(_, reason) =>
				repairEditorDocumentForRenderRecovery(props.editor, reason)
			}
		>
			{(recoveryKey) => (
				<VaultExpressionProvider
					currentContent={props.currentContent}
					entries={props.entries}
					locale={props.locale}
					sourceEntry={props.sourceEntry ?? null}
					vaultPath={props.vaultPath ?? ""}
				>
					<SharedContextBlockNoteView
						key={recoveryKey}
						editor={props.editor}
						theme={props.theme}
						onChange={props.handleEditorChange}
						editable={props.editable}
						{...TOLARIA_OWNED_DEFAULT_UI}
					>
						<EditorInteractionControllers
							{...props.suggestionMenuItems}
							editor={props.editor}
							locale={props.locale}
							onToolbarMouseDown={handleToolbarMouseDownCapture}
							runEditorAction={props.runEditorAction}
							vaultPath={props.vaultPath}
						/>
					</SharedContextBlockNoteView>
				</VaultExpressionProvider>
			)}
		</RenderRecoveryBoundary>
	);
}

export function SingleEditorViewFrame(props: SingleEditorViewFrameProps) {
	const {
		containerRef,
		cssVars,
		handleCopyCapture,
		handleFocusCapture,
		handleMouseDownCapture,
		handleMouseMove,
		handlePasteCapture,
		clearCopyTarget,
		isDragOver,
		copyTarget,
		locale,
		imageLightbox,
	} = props;
	return (
		<div
			ref={containerRef}
			role="application"
			aria-label="Rich text editor"
			className={`editor__blocknote-container${isDragOver ? " editor__blocknote-container--drag-over" : ""}`}
			style={cssVars}
			onCopyCapture={handleCopyCapture}
			onFocusCapture={handleFocusCapture}
			onMouseLeave={clearCopyTarget}
			onMouseDownCapture={handleMouseDownCapture}
			onMouseMove={handleMouseMove}
			onPasteCapture={handlePasteCapture}
		>
			{isDragOver && (
				<div className="editor__drop-overlay">
					<div className="editor__drop-overlay-label">Drop image here</div>
				</div>
			)}
			<EditorRecoveryContent
				currentContent={props.currentContent}
				editor={props.editor}
				entries={props.entries}
				locale={locale}
				editable={props.editable}
				sourceEntry={props.sourceEntry}
				vaultPath={props.vaultPath}
				theme={props.theme}
				handleEditorChange={props.handleEditorChange}
				suggestionMenuItems={props.suggestionMenuItems}
				runEditorAction={props.runEditorAction}
				onRecoveryFallback={props.onRecoveryFallback}
			/>
			{copyTarget && (
				<CodeBlockCopyButton copyTarget={copyTarget} locale={locale} />
			)}
			<ImageLightbox {...imageLightbox} />
		</div>
	);
}
