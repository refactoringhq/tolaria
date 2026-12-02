const cachedClipboardImageData = new WeakMap<
	Element,
	{ source: string; dataUrl: string }
>();
const requestedClipboardImageSource = new WeakMap<Element, string>();

export function clipboardImageDataUrl(image: HTMLImageElement): string | null {
	const source = image.getAttribute("src");
	if (!source) return null;
	if (source.startsWith("data:")) return source;
	const cached = cachedClipboardImageData.get(image);
	if (cached?.source === source) return cached.dataUrl;
	return canvasImageDataUrl(image, source);
}

function canvasImageDataUrl(
	image: HTMLImageElement,
	source: string,
): string | null {
	if (!image.complete || image.naturalWidth === 0) return null;
	try {
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) return null;
		context.drawImage(image, 0, 0);
		const mimeType = /\.jpe?g(?:$|[?#])/iu.test(source)
			? "image/jpeg"
			: "image/png";
		return canvas.toDataURL(mimeType);
	} catch {
		return null;
	}
}

export async function cacheClipboardImageForCopy(
	image: HTMLImageElement,
): Promise<void> {
	const source = image.getAttribute("src");
	if (!isCacheableImage(image, source) || imageIsCached(image, source)) return;
	if (requestedClipboardImageSource.get(image) === source) return;
	requestedClipboardImageSource.set(image, source);
	try {
		const dataUrl = await loadImageDataUrl(source);
		if (dataUrl && image.getAttribute("src") === source)
			cachedClipboardImageData.set(image, { source, dataUrl });
	} catch {
		requestedClipboardImageSource.delete(image);
	}
}

function isCacheableImage(
	image: HTMLImageElement,
	source: string | null,
): source is string {
	return Boolean(source?.startsWith("asset:") && image.closest(".bn-editor"));
}

function imageIsCached(image: HTMLImageElement, source: string): boolean {
	return cachedClipboardImageData.get(image)?.source === source;
}

async function loadImageDataUrl(source: string): Promise<string | null> {
	const response = await fetch(source, { mode: "cors" });
	if (!response.ok) return null;
	return imageBlobDataUrl(await response.blob());
}

function imageBlobDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") resolve(reader.result);
			else reject(new Error("Image data could not be read"));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

function primeClipboardImageNode(node: Node): void {
	if (node instanceof HTMLImageElement) {
		if (node.closest(".bn-editor")) void cacheClipboardImageForCopy(node);
		return;
	}
	if (!(node instanceof Element)) return;
	node.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		if (image.closest(".bn-editor")) void cacheClipboardImageForCopy(image);
	});
}

function installClipboardImageCache(): void {
	const body = document.body;
	if (!body) {
		document.addEventListener("DOMContentLoaded", installClipboardImageCache, {
			once: true,
		});
		return;
	}
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === "attributes") primeClipboardImageNode(record.target);
			for (const node of record.addedNodes) primeClipboardImageNode(node);
		}
	});
	observer.observe(body, {
		attributes: true,
		attributeFilter: ["src"],
		childList: true,
		subtree: true,
	});
	body.querySelectorAll<HTMLImageElement>(".bn-editor img").forEach((image) => {
		void cacheClipboardImageForCopy(image);
	});
}

if (typeof document !== "undefined") installClipboardImageCache();
