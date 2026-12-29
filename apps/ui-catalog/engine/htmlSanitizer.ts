import { JSDOM, type JsdomDocument, type JsdomElement } from "jsdom";
import type { CatalogTheme } from "../scenarios/schema.ts";

const REMOVED_TAGS = [
	"script",
	"noscript",
	"iframe",
	"object",
	"embed",
	"applet",
	"base",
].join(",");

const REMOVED_ATTRS = new Set(["srcdoc", "formaction", "ping"]);
const UNSAFE_URI_SCHEME = /^\s*(?:javascript|vbscript|data):/iu;
const SAFE_DATA_IMAGE = /^\s*data:image\/(?:png|jpeg|webp|gif|svg\+xml);/iu;

function removeDangerousNodes(doc: JsdomDocument): void {
	for (const node of Array.from(doc.querySelectorAll(REMOVED_TAGS))) {
		node.remove();
	}
	for (const meta of Array.from(doc.querySelectorAll("[http-equiv]"))) {
		meta.remove();
	}
	for (const el of Array.from(doc.querySelectorAll("*"))) {
		if (el.tagName.includes("<")) el.remove();
	}
}

function sanitizeAnchorElement(el: JsdomElement): void {
	const href = el.getAttribute("href");
	el.removeAttribute("target");
	if (href === null || href.startsWith("#")) return;
	if (!UNSAFE_URI_SCHEME.test(href)) {
		el.setAttribute("data-catalog-href", href);
	}
	el.setAttribute("href", "#catalog-preview");
}

function sanitizeFormElement(el: JsdomElement): void {
	const action = el.getAttribute("action");
	if (action !== null && !UNSAFE_URI_SCHEME.test(action)) {
		el.setAttribute("data-catalog-action", action);
	}
	el.setAttribute("action", "#catalog-preview");
	el.setAttribute("method", "get");
}

function sanitizeSrcAttribute(el: JsdomElement, tag: string): void {
	const src = el.getAttribute("src");
	if (!src || !UNSAFE_URI_SCHEME.test(src)) return;
	if (tag === "img" && SAFE_DATA_IMAGE.test(src)) return;
	el.removeAttribute("src");
}

function isSafeIconLink(el: JsdomElement, tag: string, href: string): boolean {
	if (tag !== "link") return false;
	const rel = (el.getAttribute("rel") ?? "").toLowerCase();
	return rel.includes("icon") && SAFE_DATA_IMAGE.test(href);
}

function sanitizeGenericHref(el: JsdomElement, tag: string): void {
	const href = el.getAttribute("href");
	if (!href || !UNSAFE_URI_SCHEME.test(href)) return;
	if (isSafeIconLink(el, tag, href)) return;
	el.removeAttribute("href");
}

function sanitizeUrlAttributes(el: JsdomElement): void {
	const tag = el.tagName.toLowerCase();
	if (tag === "a") {
		sanitizeAnchorElement(el);
		return;
	}
	if (tag === "form") {
		sanitizeFormElement(el);
		return;
	}
	sanitizeSrcAttribute(el, tag);
	sanitizeGenericHref(el, tag);
}

function stripDangerousAttributes(el: JsdomElement): void {
	for (const attr of Array.from(el.attributes)) {
		const name = attr.name.toLowerCase();
		if (name.startsWith("on") || REMOVED_ATTRS.has(name)) {
			el.removeAttribute(attr.name);
		}
	}
}

function stampDocumentTheme(doc: JsdomDocument, theme: CatalogTheme): void {
	const root = doc.documentElement;
	root.setAttribute("data-theme", theme);
	root.classList.toggle("dark", theme === "dark");
	root.style.colorScheme = theme;
}

/**
 * Parses a server-rendered Tolaria Cloud or transactional Email HTML document
 * using an HTML5 parser, removes all active content (scripts, meta refresh,
 * embeds, event handlers, unsafe URIs), neutralizes live form/link navigation,
 * and stamps Light or Dark theme statically for zero-script iframe rendering.
 */
export function sanitizeCloudHtml(
	rawHtml: string,
	theme: CatalogTheme,
): string {
	const dom = new JSDOM(rawHtml);
	const doc = dom.window.document;

	removeDangerousNodes(doc);
	for (const el of Array.from(doc.querySelectorAll("*"))) {
		stripDangerousAttributes(el);
		sanitizeUrlAttributes(el);
	}
	stampDocumentTheme(doc, theme);
	return dom.serialize();
}
