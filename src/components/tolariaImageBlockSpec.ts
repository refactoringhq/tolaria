import { createImageBlockSpec } from "@blocknote/core";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { MissingImage } from "./MissingImage";

/**
 * BlockNote's picture, with a calm panel in its place when it can't be shown (TOL-659): because it
 * is gone, because it isn't shared with the reader, or because nothing answers.
 */
export const tolariaImageBlock = createImageBlockSpec();

/** Shows the panel where the picture is, until the function it gives back is called. */
function replacePicture(
	picture: HTMLImageElement,
	description: string,
): () => void {
	// The lightbox opens whatever has an address.
	picture.removeAttribute("src");
	picture.hidden = true;
	const host = picture.ownerDocument.createElement("div");
	// As wide as its text, also where a small picture was.
	host.className = "min-w-60";
	picture.after(host);
	// There is nothing to make wider or narrower.
	picture.parentElement?.classList.add("[&_.bn-resize-handle]:hidden");
	const root = createRoot(host);
	root.render(createElement(MissingImage, { description }));
	return () => queueMicrotask(() => root.unmount());
}

const renderImage = tolariaImageBlock.implementation.render;
tolariaImageBlock.implementation.render = function (block, editor) {
	const view = renderImage.call(this, block, editor);
	const picture = view.dom.querySelector<HTMLImageElement>(
		"img.bn-visual-media",
	);
	if (this.renderType !== "nodeView" || !picture) return view;
	let putAway: (() => void) | undefined;
	const onError = () => {
		putAway = replacePicture(picture, block.props.name);
	};
	picture.addEventListener("error", onError, { once: true });
	return {
		...view,
		destroy() {
			picture.removeEventListener("error", onError);
			putAway?.();
			view.destroy?.();
		},
	};
};
