import { invoke } from "@tauri-apps/api/core";
import type { Event as TauriEvent, UnlistenFn } from "@tauri-apps/api/event";
import type { DragDropEvent as TauriDragDropPayload } from "@tauri-apps/api/webview";
import {
	type MutableRefObject,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	canAddFiles,
	type FilesRefused,
	refusesFiles,
} from "../lib/sharing/addedFiles";
import { hasRemoteVault } from "../lib/vaultBackend";
import { isTauri } from "../mock-tauri";
import { createImageDropClaim } from "../utils/imageDropClaim";
import { encodeIpcHeaders } from "../utils/ipcByteHeaders";
import { cleanupTauriEventListeners } from "../utils/tauriEventCleanup";
import { attachmentAssetUrlFromPath } from "../utils/vaultAttachments";

const IMAGE_MIME_TYPES = [
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"image/heic",
	"image/heif",
];
const IMAGE_EXTENSIONS = [
	"jpg",
	"jpeg",
	"png",
	"gif",
	"webp",
	"svg",
	"bmp",
	"tiff",
];
const UNSUPPORTED_HEIC_EXTENSIONS = ["heic", "heif"];
const UNSUPPORTED_HEIC_MIME_TYPES = [
	"image/heic",
	"image/heif",
	"image/heic-sequence",
	"image/heif-sequence",
];

type ImageUrlHandler = (url: string) => void;
type UnsupportedImageImportError = {
	fileName: string;
	format: "HEIC";
	kind: "unsupported-heic";
};
export type ImageImportError =
	| FilesRefused
	| UnsupportedImageImportError
	| {
			failedCount: number;
			kind: "remote-download";
			totalCount: number;
	  };
type ImageImportErrorHandler = (error: ImageImportError) => void;
type TauriDropEvent = TauriEvent<TauriDragDropPayload>;
export type UploadImageFileResult =
	| string
	| { props: { name: string; url: string } };
type CopyImageToVaultRequest = {
	sourcePath: string;
	vaultPath: string;
};
type DroppedImagesRequest = {
	imagePaths: string[];
	onImageImportError: ImageImportErrorHandler | undefined;
	vaultPath: string | undefined;
	onImageUrl: ImageUrlHandler | undefined;
};
type HtmlDroppedImagesRequest = {
	files: File[];
	onImageImportError: ImageImportErrorHandler | undefined;
	onImageUrl: ImageUrlHandler;
	vaultPath: string | undefined;
};
type NativeDropEventRequest = {
	dropClaim: ReturnType<typeof createImageDropClaim>;
	event: TauriDropEvent;
	onImageImportError: ImageImportErrorHandler | undefined;
	onImageUrl: ImageUrlHandler | undefined;
	setIsDragOver: (isDragOver: boolean) => void;
	vaultPath: string | undefined;
};

export class UnsupportedImageFormatError
	extends Error
	implements UnsupportedImageImportError
{
	readonly fileName: string;
	readonly format = "HEIC";
	readonly kind = "unsupported-heic";

	constructor(fileName: string) {
		super(
			"HEIC and HEIF images are not supported by Tolaria image import yet.",
		);
		this.name = "UnsupportedImageFormatError";
		this.fileName = fileName;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isStringArray(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === "string")
	);
}

function filenameFromPath(path: string): string {
	return path.split(/[\\/]/u).pop() || path;
}

function extensionFromFilename(filename: string): string {
	return filename.split(".").pop()?.toLowerCase() ?? "";
}

function isUnsupportedHeicFilename(filename: string): boolean {
	return UNSUPPORTED_HEIC_EXTENSIONS.includes(extensionFromFilename(filename));
}

function unsupportedHeicImportError(fileName: string): ImageImportError {
	return {
		kind: "unsupported-heic",
		fileName,
		format: "HEIC",
	};
}

function isUnsupportedHeicFile(file: File): boolean {
	return (
		isUnsupportedHeicFilename(file.name) ||
		UNSUPPORTED_HEIC_MIME_TYPES.includes(file.type.toLowerCase())
	);
}

export function isUnsupportedImageFormatError(
	error: unknown,
): error is UnsupportedImageFormatError {
	return (
		error instanceof UnsupportedImageFormatError ||
		(isRecord(error) &&
			Reflect.get(error, "name") === "UnsupportedImageFormatError" &&
			Reflect.get(error, "kind") === "unsupported-heic" &&
			Reflect.get(error, "format") === "HEIC" &&
			typeof Reflect.get(error, "fileName") === "string")
	);
}

function isNativeDropPayload(
	payload: unknown,
): payload is TauriDragDropPayload {
	if (!isRecord(payload)) return false;
	const type = Reflect.get(payload, "type");
	if (typeof type !== "string") return false;
	if (type !== "drop") return true;
	return isStringArray(Reflect.get(payload, "paths"));
}

function hasImageFiles(dt: DataTransfer): boolean {
	for (let i = 0; i < dt.items.length; i++) {
		const item = Reflect.get(dt.items, i) as DataTransferItem | undefined;
		if (item?.kind === "file" && IMAGE_MIME_TYPES.includes(item.type))
			return true;
	}
	return Array.from(dt.files).some(isDroppedImageFile);
}

function isImagePath(path: string): boolean {
	return IMAGE_EXTENSIONS.includes(extensionFromFilename(path));
}

function isDroppedImageFile(file: File): boolean {
	return (
		IMAGE_MIME_TYPES.includes(file.type.toLowerCase()) ||
		isImagePath(file.name) ||
		isUnsupportedHeicFile(file)
	);
}

/** Images; and all files of those who can't add any, so that none reaches the editor. */
function droppedFilesToHandle({ files }: DataTransfer): File[] {
	const dropped = Array.from(files);
	return canAddFiles() ? dropped.filter(isDroppedImageFile) : dropped;
}

function isUnsupportedHeicPath(path: string): boolean {
	return isUnsupportedHeicFilename(filenameFromPath(path));
}

export function emptyImageUploadResult(file: File): UploadImageFileResult {
	return { props: { name: file.name, url: "" } };
}

function uploadErrorText(error: unknown): string {
	if (error instanceof Error)
		return [error.name, error.message].filter(Boolean).join(": ");
	if (typeof error === "string") return error;
	if (!isRecord(error)) return "";

	const name = Reflect.get(error, "name");
	const message = Reflect.get(error, "message");
	return [
		typeof name === "string" ? name : undefined,
		typeof message === "string" ? message : undefined,
	]
		.filter(Boolean)
		.join(": ");
}

function isUnreadableFileUploadError(error: unknown): boolean {
	const text = uploadErrorText(error);
	return (
		text.includes("NotReadableError") || text.includes("could not be read")
	);
}

function handleUploadFailure(
	file: File,
	error: unknown,
): UploadImageFileResult {
	if (!isUnreadableFileUploadError(error)) throw error;

	console.warn("[image-upload] Skipped unreadable file upload:", error);
	return emptyImageUploadResult(file);
}

function uploadedImageAssetUrl(
	file: File,
	path: string,
): UploadImageFileResult {
	try {
		return attachmentAssetUrlFromPath({ path });
	} catch (error) {
		console.warn(
			"[image-upload] Failed to prepare uploaded image asset URL:",
			error,
		);
		return emptyImageUploadResult(file);
	}
}

function readBrowserImageFile(file: File): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/** On a Tolaria remote the image becomes a file on the server; the note links its path (TOL-204). */
async function uploadRemoteImageFile(file: File): Promise<string> {
	const { uploadRemoteImage } = await import("../lib/remoteAttachments");
	return uploadRemoteImage(file);
}

// Raw bytes skip the per-byte string, base64 copy and JSON payload that ran a large paste out of memory (TOL-549).
async function saveImageWithTauri(
	file: File,
	vaultPath: string,
): Promise<UploadImageFileResult> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	const savedPath = await invoke<string>("save_image_bytes", bytes, {
		headers: encodeIpcHeaders({
			"x-tolaria-vault-path": vaultPath,
			"x-tolaria-image-filename": file.name,
		}),
	});
	return uploadedImageAssetUrl(file, savedPath);
}

function storeImageFile(
	file: File,
	vaultPath?: string,
): Promise<UploadImageFileResult> {
	if (hasRemoteVault()) return uploadRemoteImageFile(file);
	if (isTauri() && vaultPath) return saveImageWithTauri(file, vaultPath);
	return readBrowserImageFile(file);
}

/** Upload an image file — saves to vault/attachments in Tauri or on the remote, returns data URL in the mock browser */
export async function uploadImageFile(
	file: File,
	vaultPath?: string,
): Promise<UploadImageFileResult> {
	if (isUnsupportedHeicFile(file))
		throw new UnsupportedImageFormatError(file.name);

	try {
		return await storeImageFile(file, vaultPath);
	} catch (error) {
		return handleUploadFailure(file, error);
	}
}

/** Copy a dropped file (by OS path) into vault/attachments and return its asset URL. */
async function copyImageToVault(
	request: CopyImageToVaultRequest,
): Promise<string> {
	const savedPath = await invoke<string>("copy_image_to_vault", request);
	return attachmentAssetUrlFromPath({ path: savedPath });
}

function logDroppedImageCopyFailure(error: unknown): void {
	console.warn("[image-drop] Failed to copy dropped image into vault:", error);
}

function imageUrlFromUploadResult(result: UploadImageFileResult): string {
	return typeof result === "string" ? result : result.props.url;
}

function insertHtmlDroppedImages({
	files,
	onImageImportError,
	onImageUrl,
	vaultPath,
}: HtmlDroppedImagesRequest): void {
	if (refusesFiles({ source: "drop", onRefused: onImageImportError })) return;
	for (const file of files) {
		if (isUnsupportedHeicFile(file)) {
			onImageImportError?.(unsupportedHeicImportError(file.name));
			continue;
		}
		void uploadImageFile(file, vaultPath).then((result) => {
			const url = imageUrlFromUploadResult(result);
			if (url) onImageUrl(url);
		}, logDroppedImageCopyFailure);
	}
}

function reportUnsupportedDroppedImages(
	imagePaths: string[],
	onImageImportError: ImageImportErrorHandler | undefined,
): void {
	const unsupportedPath = imagePaths.find(isUnsupportedHeicPath);
	if (!unsupportedPath) return;

	onImageImportError?.(
		unsupportedHeicImportError(filenameFromPath(unsupportedPath)),
	);
}

function insertDroppedImages({
	imagePaths,
	onImageImportError,
	vaultPath,
	onImageUrl,
}: DroppedImagesRequest): void {
	if (imagePaths.length === 0) return;
	reportUnsupportedDroppedImages(imagePaths, onImageImportError);
	if (!vaultPath || !onImageUrl) return;

	for (const sourcePath of imagePaths.filter(isImagePath)) {
		void copyImageToVault({ sourcePath, vaultPath }).then(
			onImageUrl,
			logDroppedImageCopyFailure,
		);
	}
}

function handleNativeDropEvent({
	dropClaim,
	event,
	onImageImportError,
	onImageUrl,
	setIsDragOver,
	vaultPath,
}: NativeDropEventRequest): void {
	if (!isNativeDropPayload(event.payload)) {
		setIsDragOver(false);
		return;
	}
	const { payload } = event;
	if (payload.type === "drop") {
		setIsDragOver(false);
		const imagePaths = payload.paths.filter(
			(path) => isImagePath(path) || isUnsupportedHeicPath(path),
		);
		if (
			!dropClaim.claim({
				channel: "native",
				filenames: imagePaths.map(filenameFromPath),
			})
		)
			return;
		insertDroppedImages({
			imagePaths,
			onImageImportError,
			vaultPath,
			onImageUrl,
		});
		return;
	}
	if (payload.type === "enter") dropClaim.reset();
	setIsDragOver(false);
}

async function registerNativeDropListeners(
	handler: (event: TauriDropEvent) => void,
): Promise<UnlistenFn[]> {
	const { getCurrentWebview } = await import("@tauri-apps/api/webview");
	return [await getCurrentWebview().onDragDropEvent(handler)];
}

interface UseImageDropOptions {
	containerRef: RefObject<HTMLDivElement | null>;
	/** Called when an image-like file is recognized but not supported by Tolaria. */
	onImageImportError?: ImageImportErrorHandler;
	/** Called with an asset URL for each image dropped via Tauri native drag-drop. */
	onImageUrl?: (url: string) => void;
	vaultPath?: string;
}

type ImageDropRefs = {
	dropClaimRef: MutableRefObject<ReturnType<typeof createImageDropClaim>>;
	onImageImportErrorRef: MutableRefObject<ImageImportErrorHandler | undefined>;
	onImageUrlRef: MutableRefObject<ImageUrlHandler | undefined>;
	setIsDragOver: (isDragOver: boolean) => void;
	vaultPathRef: MutableRefObject<string | undefined>;
};

function isLeavingContainer(container: HTMLElement, event: DragEvent): boolean {
	return !container.contains(event.relatedTarget as Node);
}

function handleImageDragOver(refs: ImageDropRefs, event: DragEvent) {
	if (!event.dataTransfer || !hasImageFiles(event.dataTransfer)) return;
	event.preventDefault();
	event.dataTransfer.dropEffect = "copy";
	refs.setIsDragOver(canAddFiles());
}

// BlockNote can forward a margin drop during document capture. Both events
// share one transfer, while a second drag of the same files gets a new one.
const handledImageTransfers = new WeakSet<DataTransfer>();

function handleHtmlImageDrop(refs: ImageDropRefs, event: DragEvent) {
	refs.setIsDragOver(false);
	if (!event.dataTransfer) return;
	const files = droppedFilesToHandle(event.dataTransfer);
	const currentOnImageUrl = refs.onImageUrlRef.current;
	if (files.length === 0 || !currentOnImageUrl) return;

	event.preventDefault();
	event.stopImmediatePropagation();
	if (handledImageTransfers.has(event.dataTransfer)) return;
	handledImageTransfers.add(event.dataTransfer);
	if (
		!refs.dropClaimRef.current.claim({
			channel: "dom",
			filenames: files.map((file) => file.name),
		})
	)
		return;
	insertHtmlDroppedImages({
		files,
		onImageImportError: refs.onImageImportErrorRef.current,
		onImageUrl: currentOnImageUrl,
		vaultPath: refs.vaultPathRef.current,
	});
}

function bindHtmlImageDrop(
	container: HTMLElement,
	refs: ImageDropRefs,
): () => void {
	const handleDragEnter = (event: DragEvent) => {
		if (isLeavingContainer(container, event)) refs.dropClaimRef.current.reset();
	};
	const handleDragOver = (event: DragEvent) => handleImageDragOver(refs, event);
	const handleDragLeave = (event: DragEvent) => {
		if (isLeavingContainer(container, event)) {
			refs.setIsDragOver(false);
		}
	};
	const handleDrop = (event: DragEvent) => handleHtmlImageDrop(refs, event);

	container.addEventListener("dragenter", handleDragEnter);
	container.addEventListener("dragover", handleDragOver);
	container.addEventListener("dragleave", handleDragLeave);
	container.addEventListener("drop", handleDrop, true);

	return () => {
		container.removeEventListener("dragenter", handleDragEnter);
		container.removeEventListener("dragover", handleDragOver);
		container.removeEventListener("dragleave", handleDragLeave);
		container.removeEventListener("drop", handleDrop, true);
	};
}

function bindNativeImageDrop(refs: ImageDropRefs): () => void {
	let unlisteners: UnlistenFn[] = [];
	let mounted = true;

	void (async () => {
		try {
			const nextUnlisteners = await registerNativeDropListeners((event) => {
				if (!mounted) return;
				handleNativeDropEvent({
					dropClaim: refs.dropClaimRef.current,
					event,
					onImageImportError: refs.onImageImportErrorRef.current,
					onImageUrl: refs.onImageUrlRef.current,
					setIsDragOver: refs.setIsDragOver,
					vaultPath: refs.vaultPathRef.current,
				});
			});
			if (mounted) unlisteners = nextUnlisteners;
			else cleanupTauriEventListeners(nextUnlisteners);
		} catch {
			// Tauri webview API not available.
		}
	})();

	return () => {
		mounted = false;
		cleanupTauriEventListeners(unlisteners);
		unlisteners = [];
	};
}

function useLatestRef<T>(value: T): MutableRefObject<T> {
	const ref = useRef(value);
	useEffect(() => {
		ref.current = value;
	}, [value]);
	return ref;
}

export function useImageDrop({
	containerRef,
	onImageImportError,
	onImageUrl,
	vaultPath,
}: UseImageDropOptions) {
	const dropClaimRef = useRef(createImageDropClaim());
	const [isDragOver, setIsDragOver] = useState(false);
	const onImageImportErrorRef = useLatestRef(onImageImportError);
	const onImageUrlRef = useLatestRef(onImageUrl);
	const vaultPathRef = useLatestRef(vaultPath);

	// HTML5 DnD handles OS image files while allowing internal editor drags through.
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		return bindHtmlImageDrop(container, {
			dropClaimRef,
			onImageImportErrorRef,
			onImageUrlRef,
			setIsDragOver,
			vaultPathRef,
		});
	}, [containerRef, onImageImportErrorRef, onImageUrlRef, vaultPathRef]);

	// Tauri native file drop intercepts OS file drops that bypass HTML5 DnD.
	useEffect(() => {
		if (!isTauri()) return;

		return bindNativeImageDrop({
			dropClaimRef,
			onImageImportErrorRef,
			onImageUrlRef,
			setIsDragOver,
			vaultPathRef,
		});
	}, [onImageImportErrorRef, onImageUrlRef, vaultPathRef]);

	return { isDragOver };
}
