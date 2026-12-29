import { clipboardRemoteImages } from "../../utils/remoteImagePaste";
import { trackEvent } from "../telemetry";
import { canChangeVault, getVaultAccess } from "./vaultAccess";

/**
 * Images and other files belong to the vault, and a guest was given a note of it (TOL-659). The
 * server takes files only from people who may edit the whole vault. Anyone else reads that when
 * they try, and nothing is inserted or sent.
 */

/** Why a file wasn't added, next to the other reasons an image import can fail for. */
export interface FilesRefused {
	kind: "files-refused";
}

type RefusalHandler = (reason: FilesRefused) => void;

interface FileAttempt {
	source: "drop" | "paste" | "picker";
	onRefused?: RefusalHandler;
}

/** Whether files can be added, as far as sharing is concerned. */
export function canAddFiles(): boolean {
	const access = getVaultAccess();
	return access.kind !== "shared" || canChangeVault(access);
}

/** True for those who can't add files, once they have been told. */
export function refusesFiles({ source, onRefused }: FileAttempt): boolean {
	if (canAddFiles()) return false;
	onRefused?.({ kind: "files-refused" });
	trackEvent("web_shared_note_file_refused", { source });
	return true;
}

/** A screenshot, or a picture copied from a page: there is no text to go in. */
function isFilesAlone(clipboard: DataTransfer): boolean {
	return clipboard.files.length > 0 && !clipboard.getData("text/plain");
}

/**
 * True when nothing of a paste goes in, because it is files alone. Text does, and pictures in it
 * keep their address on the web, which is worth the same word.
 */
export function isRefusedPaste(
	clipboard: DataTransfer | null,
	onRefused?: RefusalHandler,
): boolean {
	if (!clipboard || canAddFiles()) return false;
	const alone = isFilesAlone(clipboard);
	const hasImages = alone || clipboardRemoteImages(clipboard).length > 0;
	return hasImages && refusesFiles({ source: "paste", onRefused }) && alone;
}
