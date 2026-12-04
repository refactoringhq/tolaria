import {
	hasRecoveredRenderErrorMark,
	markRecoveredRenderError,
} from "./RenderRecoveryBoundary";
import {
	type BlockNoteRenderRecoveryReason,
	classifyRichEditorRecoveryError,
} from "./richEditorRecoveryClassifier";

const BLOCKNOTE_RECOVERY_BOUNDARY_NAME = "BlockNoteRenderRecoveryBoundary";
const BLOCKNOTE_VIEW_COMPONENT_NAME = "BlockNoteView";
const BLOCKNOTE_RENDER_UPDATE_DEPTH_REASON: BlockNoteRenderRecoveryReason =
	"react_update_depth_exceeded";

export type { BlockNoteRenderRecoveryReason } from "./richEditorRecoveryClassifier";

export function isRecoverableBlockNoteRenderError(error: unknown): boolean {
	return blockNoteRenderRecoveryReason(error) !== null;
}

export function blockNoteRenderRecoveryReason(
	error: unknown,
): BlockNoteRenderRecoveryReason | null {
	return classifyRichEditorRecoveryError(error, "render");
}

export function markRecoveredBlockNoteRenderError(error: unknown): void {
	if (!isRecoverableBlockNoteRenderError(error)) return;
	markRecoveredRenderError(error);
}

export function isBlockNoteRenderUpdateDepthError(error: unknown): boolean {
	return (
		blockNoteRenderRecoveryReason(error) ===
		BLOCKNOTE_RENDER_UPDATE_DEPTH_REASON
	);
}

export function isRecoveredBlockNoteRenderError(
	error: unknown,
	componentStack: string,
): boolean {
	return (
		isRecoverableBlockNoteRenderError(error) &&
		(hasRecoveredRenderErrorMark(error) ||
			componentStack.includes(BLOCKNOTE_RECOVERY_BOUNDARY_NAME) ||
			(isBlockNoteRenderUpdateDepthError(error) &&
				componentStack.includes(BLOCKNOTE_VIEW_COMPONENT_NAME)))
	);
}
